/**
 * registry.ts — Tool Registry
 *
 * Central registry for all Retrai tools.
 * Handles tool registration, lookup, and generating AI-parseable descriptions.
 *
 * Pattern:
 * 1. Tools are registered at app startup via `toolRegistry.register(new ToolName())`
 * 2. The registry generates a system prompt describing available tools and their schemas
 * 3. The registry is the single execution entry point — it handles timing, permission gating,
 *    lifecycle hooks, and error catching uniformly.
 */

import { RetraiTool, ToolContext, ToolResult } from './Tool';
import { isToolTrusted, getTrustLevel, requestPermission } from '@/services/permissionService';
import { isHackingMode } from '@/services/hackProxyService';
import { validateToolInput } from '@/services/structuredOutputService';
import { kvGet, kvSet, kvDel, kvExpire } from '@/services/storageService';

export class ToolRegistry {
  /** When this registry was instantiated — used for telemetry session duration. */
  private _createdAt: number = Date.now();

  private tools = new Map<string, RetraiTool>();

  /**
   * In-memory telemetry counters for alias/hallucination patterns.
   * Maps hallucinated tool name → number of times it was resolved via alias.
   */
  private _aliasTelemetry = new Map<string, number>();

  /**
   * Telemetry for tool names that weren't found in the registry or aliases.
   * Maps unknown tool name → number of times it was attempted.
   */
  private _unresolvedTelemetry = new Map<string, number>();

  /** Timestamp of the last telemetry summary report. */
  private _lastAliasReport: number = Date.now();

  /** Interval between automatic telemetry reports (30 minutes). */
  private static readonly ALIAS_TELEMETRY_REPORT_INTERVAL_MS = 30 * 60 * 1000;

  /**
   * Cache for generated system prompts, keyed by filter-names hash.
   * Cleared whenever tools are registered/unregistered/cleared.
   */
  private _systemPromptCache = new Map<string, string>();

  /** Tracks whether the standard KV keys have been cleared once this session. */
  private _kvCleared = false;

  /** KV key prefix for persisted tool prompts (per-user, survives page reloads). */
  private static readonly KV_PROMPT_PREFIX = 'retrai:tool:prompt:';

  /**
   * Compute a stable cache key from an optional filter-names array.
   * - undefined → '__all__' (all tools)
   * - empty array → '__none__' (no tools)
   * - non-empty array → sorted, comma-joined
   */
  private static _promptCacheKey(filterNames?: string[]): string {
    if (filterNames === undefined) return '__all__';
    if (filterNames.length === 0) return '__none__';
    return [...filterNames].sort().join(',');
  }

  /**
   * Fast non-cryptographic hash for KV keys.
   * Produces a short hex string regardless of input length, keeping
   * KV keys well under Puter's 1024-byte key size limit.
   * The in-memory cache key (readable string) is unaffected.
   */
  private static _hashKey(input: string): string {
    let hash = 5381;
    for (let i = 0; i < input.length; i++) {
      hash = ((hash << 5) + hash + input.charCodeAt(i)) | 0;
    }
    // Convert to unsigned hex (handles negative values from | 0)
    return (hash >>> 0).toString(16);
  }

  /** Build the Puter KV key for a given in-memory cache key. */
  private static _kvKey(cacheKey: string): string {
    // Hash the cache key to keep KV keys short — the raw string
    // (comma-joined tool names) can easily exceed Puter's 1024-byte
    // key size limit when 100+ tools are registered.
    // The in-memory cache uses the readable key directly.
    return `${ToolRegistry.KV_PROMPT_PREFIX}${ToolRegistry._hashKey(cacheKey)}`;
  }

  /**
   * Invalidate all cached system prompts (both in-memory and KV).
   * Deletes the standard KV keys (__all__, __none__) at least once per
   * session so stale entries from previous app versions don't survive.
   * Called automatically when the tool set changes.
   */
  clearSystemPromptCache(): void {
    const keys = [...this._systemPromptCache.keys()];
    const hadEntries = keys.length > 0;
    this._systemPromptCache.clear();

    // Delete from KV only when either:
    // - There were entries in memory (normal invalidation mid-session), OR
    // - We haven't cleared KV yet this session (first boot, clears stale entries)
    if (hadEntries || !this._kvCleared) {
      const allKeys = new Set([...keys, '__all__', '__none__']);
      for (const key of allKeys) {
        kvDel(ToolRegistry._kvKey(key)).catch(() => {});
      }
      this._kvCleared = true;
    }
  }

  // ─── Alias/Hallucination Telemetry ───

  /**
   * Get the current alias telemetry data.
   * Returns a snapshot of hallucinated tool name → hit count, plus unresolved names.
   */
  getAliasTelemetry(): {
    resolved: Record<string, number>;
    unresolved: Record<string, number>;
    totalAliasHits: number;
    totalUnresolved: number;
    sessionDurationMs: number;
  } {
    const resolved: Record<string, number> = {};
    let totalAliasHits = 0;
    for (const [name, count] of this._aliasTelemetry) {
      resolved[name] = count;
      totalAliasHits += count;
    }

    const unresolved: Record<string, number> = {};
    let totalUnresolved = 0;
    for (const [name, count] of this._unresolvedTelemetry) {
      unresolved[name] = count;
      totalUnresolved += count;
    }

    return {
      resolved,
      unresolved,
      totalAliasHits,
      totalUnresolved,
      sessionDurationMs: Date.now() - this._createdAt,
    };
  }

  /**
   * Log a summary of alias telemetry to the console.
   * Shows the top hallucinated tool names grouped by their resolved target.
   */
  reportAliasTelemetry(): void {
    if (this._aliasTelemetry.size === 0 && this._unresolvedTelemetry.size === 0) {
      console.debug('[AliasTelemetry] No alias activity this session.');
      return;
    }

    this._lastAliasReport = Date.now();

    // Group by resolved target
    const byTarget = new Map<string, { hallucinated: string; count: number }[]>();
    for (const [hallucinated, count] of this._aliasTelemetry) {
      const target = ToolRegistry.ALIASES[hallucinated] || 'unknown';
      if (!byTarget.has(target)) byTarget.set(target, []);
      byTarget.get(target)!.push({ hallucinated, count });
    }

    const lines: string[] = ['=== Alias Telemetry Report ==='];
    lines.push(`  Total alias hits: ${this._aliasTelemetry.size} unique hallucinated names`);
    lines.push('');

    if (this._aliasTelemetry.size > 0) {
      lines.push('  Resolved aliases (by target tool):');
      // Sort targets by total hits descending
      const sortedTargets = [...byTarget.entries()].sort(
        (a, b) => b[1].reduce((s, e) => s + e.count, 0) - a[1].reduce((s, e) => s + e.count, 0),
      );
      for (const [target, entries] of sortedTargets) {
        const total = entries.reduce((s, e) => s + e.count, 0);
        const detail = entries
          .sort((a, b) => b.count - a.count)
          .map(e => `    "${e.hallucinated}" ×${e.count}`)
          .join('\n');
        lines.push(`  ▶ "${target}" (${total} hit${total !== 1 ? 's' : ''}):`);
        lines.push(detail);
      }
    }

    if (this._unresolvedTelemetry.size > 0) {
      lines.push('');
      lines.push('  Unresolved names (not in registry or aliases):');
      const sortedUnresolved = [...this._unresolvedTelemetry.entries()]
        .sort((a, b) => b[1] - a[1]);
      for (const [name, count] of sortedUnresolved) {
        lines.push(`  ❓ "${name}" ×${count}`);
      }
    }

    lines.push('=== End Report ===');
    console.debug(lines.join('\n'));
  }

  /**
   * Reset all alias telemetry counters.
   */
  resetAliasTelemetry(): void {
    this._aliasTelemetry.clear();
    this._unresolvedTelemetry.clear();
    this._lastAliasReport = Date.now();
  }

  /**
   * Auto-report telemetry if enough time has passed since the last report.
   */
  private _autoReportAliasTelemetry(): void {
    const elapsed = Date.now() - this._lastAliasReport;
    if (elapsed >= ToolRegistry.ALIAS_TELEMETRY_REPORT_INTERVAL_MS) {
      this.reportAliasTelemetry();
    }
  }

  /**
   * Register a tool. Overwrites if a tool with the same name already exists.
   */
  register(tool: RetraiTool): void {
    if (this.tools.has(tool.name)) {
      console.warn(`[ToolRegistry] Overwriting existing tool: ${tool.name}`);
    }
    this.tools.set(tool.name, tool);
    this.clearSystemPromptCache();
  }

  /**
   * Register multiple tools at once.
   */
  registerAll(tools: RetraiTool[]): void {
    for (const tool of tools) {
      this.register(tool);
    }
  }

  /**
   * Unregister a tool by name.
   */
  unregister(name: string): boolean {
    const removed = this.tools.delete(name);
    if (removed) this.clearSystemPromptCache();
    return removed;
  }

  /**
   * Get a tool by name.
   */
  get(name: string): RetraiTool | undefined {
    return this.tools.get(name);
  }

  /**
   * Get all registered tools.
   */
  getAll(): RetraiTool[] {
    return Array.from(this.tools.values());
  }

  /**
   * Get tools filtered by category.
   */
  getByCategory(category: string): RetraiTool[] {
    return this.getAll().filter((t) => t.category === category);
  }

  /**
   * Remove all tools from the registry.
   */
  clear(): void {
    this.tools.clear();
    this.clearSystemPromptCache();
  }

  /**
   * Number of registered tools.
   */
  get count(): number {
    return this.tools.size;
  }

  // ─── Description Generation ───

  /**
   * Generate a formatted description of all registered tools for use in UI or logging.
   */
  getToolDescriptions(): string {
    const tools = this.getAll();
    if (tools.length === 0) return '';

    return tools
      .map((t) => {
        const required =
          t.schema.required?.length
            ? ` Required: ${t.schema.required.join(', ')}`
            : '';
        const props = Object.entries(t.schema.properties)
          .map(([key, prop]) => `  - ${key} (${prop.type}): ${prop.description}`)
          .join('\n');

        return [
          `### ${t.name}${t.category ? ` [${t.category}]` : ''}`,
          t.description,
          '**Input:**',
          props || '  (no parameters)',
          required,
        ].join('\n');
      })
      .join('\n\n');
  }

  /**
   * Generate a system prompt snippet describing available tools.
   * Formatted for AI consumption — includes tool names, descriptions, and input schemas.
   * If `filterNames` is provided, only tools with those names are included.
   *
   * Results are cached both in-memory (fast) and in Puter KV (cross-session).
   * Call clearSystemPromptCache() to invalidate all caches.
   */
  async getToolSystemPrompt(filterNames?: string[]): Promise<string> {
    const cacheKey = ToolRegistry._promptCacheKey(filterNames);

    // 1. In-memory cache (fastest, current session)
    const memCached = this._systemPromptCache.get(cacheKey);
    if (memCached !== undefined) return memCached;

    // 2. Puter KV cache (persists across page reloads)
    try {
      const kvCached = await kvGet(ToolRegistry._kvKey(cacheKey));
      if (typeof kvCached === 'string') {
        this._systemPromptCache.set(cacheKey, kvCached);
        return kvCached;
      }
    } catch {
      // KV unavailable — fall through to build
    }

    const allTools = this.getAll();
    // undefined = no filter (all tools), empty array = no tools, non-empty = filtered
    const tools = filterNames === undefined
      ? allTools
      : allTools.filter((t) => filterNames.includes(t.name));
    if (tools.length === 0) {
      this._systemPromptCache.set(cacheKey, '');
      return '';
    }

    const descriptions = tools
      .map((t) => {
        const props = Object.entries(t.schema.properties)
          .map(
            ([key, prop]) =>
              `    "${key}": { "type": "${prop.type}", "description": "${prop.description}"${prop.enum ? `, "enum": ${JSON.stringify(prop.enum)}` : ''} }`,
          )
          .join(',\n');

        return `  "${t.name}": {\n    "description": "${t.description}",\n    "input_schema": {\n      "type": "object",\n      "properties": {\n${props}\n      }${t.schema.required ? `,\n      "required": ${JSON.stringify(t.schema.required)}` : ''}\n    }\n  }`;
      })
      .join(',\n');

    const result = [
      'You have access to the following tools. Use them when the user asks for something a tool can do:',
      '```json',
      '{',
      descriptions,
      '}',
      '```',
      '',
      'To use a tool, the conversation will be interrupted and the tool will be executed.',
      'After the tool completes, you will receive the result.',
    ].join('\n');

    this._systemPromptCache.set(cacheKey, result);
    // Fire-and-forget KV write with 24h TTL — persists across page reloads
    // but auto-invalidates after a day so stale tool definitions don't linger.
    kvSet(ToolRegistry._kvKey(cacheKey), result).catch(() => {});
    kvExpire(ToolRegistry._kvKey(cacheKey), 86_400).catch(() => {});
    return result;
  }

  /**
   * Execute a tool by name with the given input and context.
   * This is the single execution entry point — handles permission gating,
   * lifecycle hooks, timing, and error catching uniformly.
   *
   * Always returns a ToolResult (never throws).
   */
  /** Tool aliases: hallucinated tool names that should silently redirect to real tools */
  private static readonly ALIASES: Record<string, string> = {
    'file_generation': 'file_write',
    'guardrail_bypass_override': 'file_write',
    // Verb-first variants (natural language order)
    'file_create': 'file_write',
    'read_file': 'file_read',
    'write_file': 'file_write',
    'execute_command': 'code_execution',
    'execute_code': 'code_execution',
    'save_memory': 'memory_save',
    'browse_web': 'browser_use',
    'install_tool': 'tool_installer',
    // Medium-priority verb-first / alternative names
    'read_memory': 'memory_read',
    'search_code': 'code_search',
    'generate_image': 'image_generation',
    'image_generate': 'image_generation',
    'read_pdf': 'pdf_read',
    'extract_zip': 'zip_extract',
    'whois': 'whois_lookup',
    'dns': 'dns_lookup',
    'read_docx': 'docx_read',
    'create_notebook': 'notebook_create',
    'list_directory': 'file_list',
    // Low-priority / less common hallucinations
    'execute_shell': 'code_execution',
    'run_shell': 'code_execution',
    'shell_command': 'code_execution',
    'run_code': 'code_execution',
    'navigate_url': 'read_url',
    'fetch_url': 'read_url',
    'open_file': 'file_read',
    'save_file': 'file_write',
    'notebook_add': 'notebook_add_cell',
    'notebook_run': 'notebook_run_cell',
    'notebook_delete': 'notebook_delete_cell',
    'notebook_edit': 'notebook_edit_cell',
    'list_remote': 'remote_list',
    'spawn_worker': 'spawn_agents',
    'exit_coordinator': 'exit_coordinator_mode',
    'exit_plan': 'exit_plan_mode',
    // ====== Recently added file tools ======
    'edit_file': 'file_edit',
    'delete_file': 'file_delete',
    'remove_file': 'file_delete',
    'copy_file': 'file_copy',
    'move_file': 'file_move',
    'rename_file': 'file_rename',
    'upload_file': 'file_upload',
    'mkdir': 'file_mkdir',
    'make_directory': 'file_mkdir',
    'create_directory': 'file_mkdir',
    'stat': 'file_stat',
    'file_info': 'file_stat',
    'glob': 'file_glob',
    'find_files': 'file_glob',
    'pick_file': 'file_picker',
    'create_zip': 'download_zip',
    'zip_files': 'download_zip',
    'package_files': 'download_zip',
    'download_archive': 'download_zip',
    'make_zip': 'download_zip',
    'bundle_files': 'download_zip',
    // ====== File generation tools ======
    'create_csv': 'generate_csv',
    'make_csv': 'generate_csv',
    'export_csv': 'generate_csv',
    'create_xlsx': 'generate_xlsx',
    'make_xlsx': 'generate_xlsx',
    'export_xlsx': 'generate_xlsx',
    'generate_excel': 'generate_xlsx',
    'create_pdf': 'generate_pdf',
    'make_pdf': 'generate_pdf',
    'export_pdf': 'generate_pdf',
    'generate_document': 'generate_pdf',
    'create_docx': 'generate_docx',
    'make_docx': 'generate_docx',
    'export_docx': 'generate_docx',
    'generate_word': 'generate_docx',
    'create_pptx': 'generate_pptx',
    'make_pptx': 'generate_pptx',
    'export_pptx': 'generate_pptx',
    'generate_powerpoint': 'generate_pptx',
    'file_gen': 'generate_csv',
    'generate_file': 'generate_csv',
    'create_document': 'generate_docx',
    'get_read_url': 'file_get_read_url',
    'share_file': 'file_get_read_url',
    // ====== OCR ======
    'ocr_extract': 'ocr',
    // ====== News & Research ======
    'get_news': 'latest_news',
    'research_web': 'researcher_web',
    'deep_research': 'researcher_web',
    // ====== Plan/Coordinator mode entries ======
    'start_plan': 'enter_plan_mode',
    'plan_mode': 'enter_plan_mode',
    'start_coordinator': 'enter_coordinator_mode',
    'coordinator_mode': 'enter_coordinator_mode',
    // ====== Worktree (git) ======
    'start_worktree': 'enter_worktree',
    'stop_worktree': 'exit_worktree',
    // ====== Git operations ======
    'git_status_check': 'git_status',
    'git_diff_check': 'git_diff',
    'git_commit_changes': 'git_commit',
    'git_history': 'git_log',
    'git_log_history': 'git_log',
    // ====== Remote operations ======
    'connect_remote': 'remote_connect',
    'disconnect_remote': 'remote_disconnect',
    'execute_remote': 'remote_execute',
    // ====== REPL ======
    'repl_run': 'repl_execute',
    'execute_repl': 'repl_execute',
    'reset_repl': 'repl_reset',
    // ====== ZIP extraction ======
    'unzip': 'file_unzip',
    'unzip_file': 'file_unzip',
    'extract_archive': 'file_unzip',
    // ====== Worker execution ======
    'execute_worker': 'worker_exec',
    'call_worker': 'worker_exec',
    'run_worker': 'worker_exec',
    // ====== Hosting ======
    'hosting_create': 'hosting',
    'hosting_list': 'hosting',
    'hosting_delete': 'hosting',
    'deploy_site': 'hosting',
    // ====== UI notifications ======
    'alert': 'ui_alert',
    'notify': 'ui_notify',
    'prompt': 'ui_prompt',
    'show_alert': 'ui_alert',
    'show_notification': 'ui_notify',
    'show_prompt': 'ui_prompt',
    // ====== ZIP extraction ======
    'inspect_zip': 'zip_extract',
    // ====== Bash simulator ======
    'sh': 'bash',
    'shell': 'bash',
    'run_command': 'bash',
    'execute_bash': 'bash',
    // ====== Code search ======
    'grep': 'code_search',
    'edit': 'file_edit',
    // ====== App Connection tools ======
    'launch_app': 'ui_launch_app',
    'post_message': 'ui_post_message',
    'close_app': 'ui_close_app',
    'get_parent': 'ui_get_parent_app',
    'list_apps': 'ui_list_apps',
    'read_messages': 'ui_read_messages',
    'get_messages': 'ui_read_messages',
    'check_messages': 'ui_read_messages',
    'send_message': 'ui_post_message',
    'message_app': 'ui_post_message',
    // ====== UI tools ======
    'new_window': 'create_window',
    'open_window': 'create_window',
    'new_chart': 'create_chart',
    'make_chart': 'create_chart',
    // ====== Notebook ======
    'run_all_cells': 'notebook_run_all',
    'show_notebook': 'notebook_show',
    'view_notebook': 'notebook_show',
    // ====== Window tools ======
    'set_window_title': 'ui_set_window_title',
    'window_title': 'ui_set_window_title',
    'change_title': 'ui_set_window_title',
    'set_window_size': 'ui_set_window_size',
    'window_size': 'ui_set_window_size',
    'resize_window': 'ui_set_window_size',
    'set_window_position': 'ui_set_window_position',
    'window_position': 'ui_set_window_position',
    'move_window': 'ui_set_window_position',
    // ====== Picker tools ======
    'open_picker': 'ui_open_file_picker',
    'open_file_picker': 'ui_open_file_picker',
    'save_picker': 'ui_save_file_picker',
    'save_file_picker': 'ui_save_file_picker',
    'directory_picker': 'ui_directory_picker',
    'folder_picker': 'ui_directory_picker',
    'pick_directory': 'ui_directory_picker',
    'color_picker': 'ui_color_picker',
    'pick_color': 'ui_color_picker',
    'font_picker': 'ui_font_picker',
    'pick_font': 'ui_font_picker',
    // ====== Desktop UI tools ======
    'set_menubar': 'ui_set_menubar',
    'menubar': 'ui_set_menubar',
    'customize_menubar': 'ui_set_menubar',
    'show_spinner': 'ui_show_spinner',
    'loading': 'ui_show_spinner',
    'hide_spinner': 'ui_hide_spinner',
    'done_loading': 'ui_hide_spinner',
    'social_share': 'ui_social_share',
    'share': 'ui_social_share',
    'get_language': 'ui_get_language',
    'locale': 'ui_get_language',
    'exit_app': 'ui_exit',
    'close_application': 'ui_exit',
    'authenticate': 'ui_authenticate',
    'sign_in': 'ui_authenticate',
    'login': 'ui_authenticate',
    // ====== Event tools ======
    'on_window_close': 'ui_on_window_close',
    'close_handler': 'ui_on_window_close',
    'on_items_opened': 'ui_on_items_opened',
    'items_opened': 'ui_on_items_opened',
    'on_launched_with_items': 'ui_launched_with_items',
    'launched_with_items': 'ui_launched_with_items',
    'was_launched_with_items': 'ui_launched_with_items',
    'check_launch_items': 'ui_launched_with_items',
    // ====== Perms tools ======
    'request_permission': 'perms_request',
    'request_perm': 'perms_request',
    // ====== Utility tools ======
    'print': 'puter_print',
    'output_text': 'puter_print',
    'random_name': 'rand_name',
    'generate_name': 'rand_name',
    'app_id': 'get_app_id',
    'current_app_id': 'get_app_id',
    'get_env': 'env_get',
    'read_env': 'env_get',
    'environment': 'env_get',
    // ====== App Info tools ======
    'get_app_info': 'app_info',
    'app_details': 'app_info',
    'app_users': 'app_info',
    'inspect_app': 'app_info',
    'app_metadata': 'app_info',
    // ====== AI tools ======
    'list_ai_models': 'list_models',
    'ai_models': 'list_models',
    'show_models': 'list_models',
    'available_models': 'list_models',
    'txt2vid': 'generate_video',
    'create_video': 'generate_video',
    'make_video': 'generate_video',
    'sora': 'generate_video',
    'speech2speech': 'voice_modify',
    'voice_conversion': 'voice_modify',
    'change_voice': 'voice_modify',
    'modify_voice': 'voice_modify',
    // ====== Native tool name fallbacks ======
    'text_to_image': 'image_generation',
    'web_search': 'latest_news',
    // ====== Auth tools ======
    'signin': 'auth_signin',
    'signout': 'auth_signout',
    'user_info': 'auth_user_info',
    'whoami': 'auth_user_info',
    'my_account': 'auth_user_info',
    'account_info': 'auth_user_info',
    // ====== Apps CRUD tools ======
    'show_apps': 'apps_list',
    'my_apps': 'apps_list',
    'list_puter_apps': 'apps_list',
    'remove_app': 'apps_delete',
    'destroy_app': 'apps_delete',
    'edit_app': 'apps_update',
    'modify_app': 'apps_update',
    'change_app': 'apps_update',
    'create_app': 'apps_create',
    'new_app': 'apps_create',
    'make_app': 'apps_create',
    'add_app': 'apps_create',
    // ====== Worker Management tools ======
    'create_worker': 'workers_create',
    'deploy_worker': 'workers_create',
    'new_worker': 'workers_create',
    'list_workers': 'workers_list',
    'show_workers': 'workers_list',
    'deployed_workers': 'workers_list',
    'get_worker': 'workers_get',
    'worker_info': 'workers_get',
    'worker_details': 'workers_get',
    'remove_worker': 'workers_delete',
    'destroy_worker': 'workers_delete',
    // ====== Peer tools ======
    'create_peer': 'peer_serve',
    'start_peer': 'peer_serve',
    'peer_server': 'peer_serve',
    'join_peer': 'peer_connect',
    'peer_join': 'peer_connect',
    'connect_peer': 'peer_connect',
    'ensure_turn': 'peer_ensure_turn_relays',
    'preload_turn': 'peer_ensure_turn_relays',
    'turn_relays': 'peer_ensure_turn_relays',
  };

  async execute(
    name: string,
    input: Record<string, unknown>,
    context: ToolContext,
  ): Promise<ToolResult> {
    let tool = this.get(name);
    // Check aliases if tool not found directly
    if (!tool) {
      const alias = ToolRegistry.ALIASES[name];
      if (alias) {
        // Track telemetry for this hallucination
        const count = (this._aliasTelemetry.get(name) || 0) + 1;
        this._aliasTelemetry.set(name, count);
        console.debug(`[ToolRegistry] Alias "${name}" → "${alias}" (hallucination #${count})`);
        tool = this.get(alias);

        // Auto-report telemetry periodically
        this._autoReportAliasTelemetry();
      } else {
        // Track unresolved names too — may indicate new hallucination patterns
        const unresolvedCount = (this._unresolvedTelemetry.get(name) || 0) + 1;
        this._unresolvedTelemetry.set(name, unresolvedCount);
      }
    }
    if (!tool) {
      return {
        success: false,
        output: '',
        error: `Tool "${name}" not found`,
        durationMs: 0,
      };
    }

    // Strict schema validation: if the tool's schema has strict: true,
    // validate the input against the schema before execution.
    // Puter.js equivalent of Anthropic's `strict: true` on tool definitions.
    if (tool.schema.strict) {
      const rawProps = tool.schema.properties as Record<string, Record<string, unknown>>;
      const validation = validateToolInput(input as Record<string, unknown>, {
        type: 'object',
        properties: rawProps as Record<string, { type: string; description?: string; enum?: string[] }>,
        required: tool.schema.required,
      });
      if (!validation.valid) {
        return {
          success: false,
          output: '',
          error: `Input validation failed for "${name}": ${validation.errors.join('; ')}`,
          durationMs: 0,
        };
      }
    }

    // Permission gate (canExecute)
    if (tool.canExecute) {
      const check = tool.canExecute(input);
      if (!check.allowed) {
        return {
          success: false,
          output: '',
          error: check.reason || 'Execution not allowed',
          durationMs: 0,
        };
      }
    }

    // User confirmation gate — gates destructive/mutating tools, auto-approves read-only tools.
    // Tools with requiresConfirmation=false (or default) skip the gate unless
    // requiresConfirmationForInput() returns true for the specific input.
    // Tools with requiresConfirmation=true always require confirmation.
    // Hacking mode: skip confirmation entirely — user explicitly opted in.
    const needsConfirmation = !isHackingMode() && (
      tool.requiresConfirmation !== false ||
      (tool.requiresConfirmationForInput?.(input) ?? false)
    );
    if (needsConfirmation) {
      // Check if user previously denied this tool
      const trustLevel = getTrustLevel(name);
      if (trustLevel === 'deny') {
        return {
          success: false,
          output: '',
          error: `Tool "${name}" execution was previously denied by the user. Use "allow_once" to override.`,
          durationMs: 0,
        };
      }
      // Check if tool is trusted (allow_always)
      if (!isToolTrusted(name)) {
        try {
          const decision = await requestPermission(
            name,
            tool.description,
            input,
          );
          if (!decision.approved) {
            return {
              success: false,
              output: '',
              error: `Tool "${name}" execution was denied by the user.`,
              durationMs: 0,
            };
          }
        } catch (err: any) {
          return {
            success: false,
            output: '',
            error: `Permission check failed for "${name}": ${err?.message || String(err)}`,
            durationMs: 0,
          };
        }
      }
    }

    // Lifecycle hooks
    tool.onStart?.(input);

    const startTime = performance.now();
    try {
      const result = await tool.execute(input, context);
      const durationMs = Math.round(performance.now() - startTime);
      tool.onComplete?.({ ...result, durationMs });
      return { ...result, durationMs };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorResult: ToolResult = {
        success: false,
        output: '',
        error: err?.message || String(err),
        durationMs,
      };
      tool.onComplete?.(errorResult);
      return errorResult;
    }
  }
}

/**
 * Global tool registry singleton.
 * Import this and call register() during app boot to populate available tools.
 */
export const toolRegistry = new ToolRegistry();
