/**
 * builtin/appInfoTools.ts — Puter App Info, Create & Users Tools
 *
 * AI-callable tools for Puter app management via puter.apps.get() and puter.apps.create().
 * Lets the AI inspect app details, create new apps, and list users.
 *
 * Tool:
 *   app_info — Get app details, create apps, and list users
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import * as appInfoService from '@/services/appInfoService';

// ════════════════════════════════════════════════════════════════════════════
//  AppInfoTool — puter.apps.get() + puter.apps.create() wrapper
// ════════════════════════════════════════════════════════════════════════════

const APP_INFO_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      description: [
        'Operation to perform:',
        '- "get" — get app metadata details (name, description, icon, filetype associations, etc.)',
        '- "create" — create a new Puter app (requires name + index_url)',
        '- "users" — list app users with pagination',
        '- "all_users" — get ALL users via async iteration',
      ].join(' '),
      enum: ['get', 'create', 'users', 'all_users'],
    },
    app_name: {
      type: 'string',
      description: [
        'The name/ID of the Puter app to inspect or create.',
        'For "get", "users", "all_users": the name of an existing app (e.g., "stampy", "retrai").',
        'For "create": the desired unique name for the new app.',
        'Required for all actions.',
      ].join(' '),
    },
    // ── Create-action parameters ──
    index_url: {
      type: 'string',
      description: [
        'The URL of the index page for the app.',
        'Must start with http:// or https://.',
        'Required for action="create".',
        'Example: "https://example.com/index.html"',
      ].join(' '),
    },
    title: {
      type: 'string',
      description: 'Human-readable title for the app. Optional for action="create". Defaults to app_name if not provided.',
    },
    description: {
      type: 'string',
      description: 'Description of the app. Optional for action="create".',
    },
    icon: {
      type: 'string',
      description: 'Data URL or icon URL for the app. Optional for action="create".',
    },
    maximize_on_start: {
      type: 'boolean',
      description: 'Whether to maximize the window on launch. Optional for action="create". Default: false.',
    },
    filetype_associations: {
      type: 'string',
      description: [
        'Comma-separated list of file types the app supports.',
        'Each entry should be a file extension like ".txt" or MIME type like "image/png".',
        'Use ".directory" for directory associations.',
        'Optional for action="create". Example: ".txt, image/png, .pdf"',
      ].join(' '),
    },
    background: {
      type: 'boolean',
      description: 'Whether the app runs in the background. Optional for action="create". Default: false.',
    },
    dedupe_name: {
      type: 'boolean',
      description: 'Whether to auto-deduplicate the name if a collision occurs. Optional for action="create". Default: false.',
    },
    metadata: {
      type: 'string',
      description: 'JSON string of custom key-value metadata to associate with the app. Optional for action="create". Example: "{\"key\": \"value\"}" — will be parsed as JSON before passing to the API.',
    },
    // ── Users-action parameters ──
    limit: {
      type: 'number',
      description: 'Maximum number of users to return (for "users" action). Default: 100. Max: 1000.',
    },
    offset: {
      type: 'number',
      description: 'User offset to start from (for "users" action). Default: 0.',
    },
  },
  required: ['action', 'app_name'],
};

export class AppInfoTool extends RetraiTool {
  readonly name = 'app_info';
  readonly description = [
    'Manage and inspect Puter apps. Supports four actions:',
    '- "get" — retrieve app metadata (name, description, icon, filetype associations, open count, user count, etc.)',
    '- "create" — create a new Puter app with a name and index URL',
    '- "users" — list users who have access to the app with pagination',
    '- "all_users" — fetch the complete list of all app users via async iteration',
    'Example: app_info with action="get", app_name="stampy" returns all metadata for the Puter app "stampy".',
    'Example: app_info with action="create", app_name="my-app", index_url="https://example.com" creates a new app.',
  ].join(' ');
  readonly schema = APP_INFO_SCHEMA;
  readonly category = 'apps';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    const action = String(input.action || '').trim();
    const appName = String(input.app_name || '').trim();

    if (!action) {
      return {
        success: false,
        output: '',
        error: 'action is required: "get", "create", "users", or "all_users".',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!appName) {
      return {
        success: false,
        output: '',
        error: 'app_name is required — specify the name of the Puter app.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      switch (action) {

        // ── GET: App metadata ──
        case 'get': {
          const info = await appInfoService.getAppInfo(appName);

          const lines: string[] = [
            `App details for "${info.name}" (UID: ${info.uid})`,
            '',
            info.title ? `  Title:         ${info.title}` : '',
            info.description ? `  Description:   ${info.description}` : '',
            info.icon ? `  Icon:          Data URL (${info.icon.length} chars)` : '',
            info.index_url ? `  Index URL:     ${info.index_url}` : '',
            info.created_at ? `  Created:       ${info.created_at}` : '',
            info.maximize_on_start !== undefined ? `  Maximize:      ${info.maximize_on_start}` : '',
            info.background !== undefined ? `  Background:    ${info.background}` : '',
            info.open_count !== undefined ? `  Open count:    ${info.open_count}` : '',
            info.user_count !== undefined ? `  User count:    ${info.user_count}` : '',
            '',
          ].filter(Boolean);

          if (info.filetype_associations && info.filetype_associations.length > 0) {
            lines.push(`  File types:    ${info.filetype_associations.join(', ')}`);
            lines.push('');
          }

          if (info.metadata && typeof info.metadata === 'object' && Object.keys(info.metadata).length > 0) {
            lines.push('  Metadata:');
            for (const [key, value] of Object.entries(info.metadata)) {
              lines.push(`    ${key}: ${JSON.stringify(value)}`);
            }
            lines.push('');
          }

          return {
            success: true,
            output: lines.join('\n').trim(),
            data: info,
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        // ── CREATE: New app ──
        case 'create': {
          const indexUrl = String(input.index_url || '').trim();
          if (!indexUrl) {
            return {
              success: false,
              output: '',
              error: 'index_url is required for action="create". Must start with http:// or https://.',
              durationMs: Math.round(performance.now() - startTime),
            };
          }

          if (!indexUrl.startsWith('http://') && !indexUrl.startsWith('https://')) {
            return {
              success: false,
              output: '',
              error: 'index_url must start with http:// or https://.',
              durationMs: Math.round(performance.now() - startTime),
            };
          }

          // Parse filetype_associations from comma-separated string
          let filetypeAssociations: string[] | undefined;
          const ftStr = String(input.filetype_associations || '').trim();
          if (ftStr) {
            filetypeAssociations = ftStr.split(',').map(s => s.trim()).filter(Boolean);
          }

          // Parse metadata from JSON string if provided
          let metadata: Record<string, any> | undefined;
          const metaStr = String(input.metadata || '').trim();
          if (metaStr) {
            try {
              metadata = JSON.parse(metaStr);
            } catch {
              return {
                success: false,
                output: '',
                error: 'metadata must be a valid JSON string (e.g., "{\"key\": \"value\"}").',
                durationMs: Math.round(performance.now() - startTime),
              };
            }
          }

          const created = await appInfoService.createApp({
            name: appName,
            indexURL: indexUrl,
            title: String(input.title || '').trim() || undefined,
            description: String(input.description || '').trim() || undefined,
            icon: String(input.icon || '').trim() || undefined,
            maximizeOnStart: input.maximize_on_start === true,
            filetypeAssociations,
            dedupeName: input.dedupe_name === true,
            background: input.background === true,
            metadata,
          });

          return {
            success: true,
            output: [
              `App "${created.name}" created successfully!`,
              '',
              `  UID:         ${created.uid}`,
              `  Name:        ${created.name}`,
              `  Title:       ${created.title}`,
              `  Index URL:   ${created.index_url}`,
              `  Subdomain:   ${created.subdomain}`,
              `  Owner:       ${created.owner.username} (${created.owner.uuid})`,
              '',
              `The app is available at its subdomain: https://${created.subdomain}.puter.site/`,
              `Use app_info with action="get", app_name="${created.name}" to view details.`,
            ].join('\n'),
            data: created,
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        // ── USERS: Paginated users ──
        case 'users': {
          const limit = Math.min(Math.max(Number(input.limit) || 100, 1), 1000);
          const offset = Math.max(Number(input.offset) || 0, 0);

          const users = await appInfoService.getAppUsers(appName, limit, offset);

          if (users.length === 0) {
            return {
              success: true,
              output: `No users found for app "${appName}" (offset: ${offset}, limit: ${limit}). The app may have no authorized users or the name may be incorrect.`,
              data: { appName, users: [], total: 0, offset, limit },
              durationMs: Math.round(performance.now() - startTime),
            };
          }

          const lines = users.map(
            (u, i) => `  ${offset + i + 1}. ${u.username} (UUID: ${u.user_uuid})`,
          );

          return {
            success: true,
            output: [
              `App "${appName}" — ${users.length} user(s) (offset: ${offset}, limit: ${limit}):`,
              '',
              ...lines,
              '',
              users.length === limit ? `  There may be more users. Use a higher limit or offset=${offset + limit} to fetch the next page.` : '',
            ].filter(Boolean).join('\n'),
            data: { appName, users, total: users.length, offset, limit },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        // ── ALL_USERS: Full user enumeration ──
        case 'all_users': {
          const allUsers = await appInfoService.getAllAppUsers(appName);

          if (allUsers.length === 0) {
            return {
              success: true,
              output: `No users found for app "${appName}". The app may have no authorized users.`,
              data: { appName, users: [], total: 0 },
              durationMs: Math.round(performance.now() - startTime),
            };
          }

          const lines = allUsers.map(
            (u, i) => `  ${i + 1}. ${u.username} (UUID: ${u.user_uuid})`,
          );

          return {
            success: true,
            output: [
              `App "${appName}" — ALL ${allUsers.length} user(s):`,
              '',
              ...lines,
            ].join('\n'),
            data: { appName, users: allUsers, total: allUsers.length },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        default:
          return {
            success: false,
            output: '',
            error: `Invalid action: "${action}". Must be "get", "create", "users", or "all_users".`,
            durationMs: Math.round(performance.now() - startTime),
          };
      }
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `App operation failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
