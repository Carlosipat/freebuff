/**
 * mcpService.ts — MCP Server Connection Manager
 *
 * Manages the lifecycle of MCP server connections:
 * - Add/remove/list MCP server configurations
 * - Connect/disconnect to MCP servers
 * - Discover tools from connected servers
 * - Register/unregister MCP tools in the global tool registry
 * - Persist MCP server configs to Puter KV
 *
 * Architecture:
 *   mcpService manages McpClient instances (one per server).
 *   When a server connects, its tools are registered as McpToolAdapter
 *   instances in the toolRegistry. When a server disconnects, its tools
 *   are unregistered.
 */

import { toolRegistry } from '@/tools/registry';
import type { ToolRegistry } from '@/tools/registry';
import {
  McpClient,
  SseMcpTransport,
  type McpServerConfig,
  type McpServerStatus,
  type McpToolDefinition,
} from './mcp';
import { McpToolAdapter, buildMcpToolName, isMcpTool, parseMcpToolName } from '@/tools/builtin/mcpTools';
import { kvGet, kvSet } from './storageService';
import { getUid } from './authService';
import { Keys } from './keys';

// ─── State ───

interface ConnectedServer {
  config: McpServerConfig;
  client: McpClient;
  tools: McpToolDefinition[];
  serverInfo: { name: string; version: string } | null;
  connectedAt: number;
  error: string | null;
}

let servers = new Map<string, ConnectedServer>();
let _stateListeners = new Set<() => void>();

// ─── Configuration persistence key ───

function configKey(): string {
  const uid = getUid() || 'guest';
  return `mcp_servers_${uid}`;
}

// ─── Public API ───

/**
 * Initialize MCP service: load persisted server configs and connect enabled ones.
 */
export async function initMcpService(): Promise<void> {
  const configs = await loadConfigs();
  for (const config of configs) {
    if (config.enabled) {
      connectToServer(config).catch((err) => {
        console.warn(`[MCP] Failed to connect to "${config.name}":`, err.message);
      });
    }
  }
}

/**
 * Get all registered MCP server statuses.
 */
export function getAllServers(): McpServerStatus[] {
  const result: McpServerStatus[] = [];

  for (const [, connected] of servers) {
    const state = connected.error
      ? 'error'
      : connected.connectedAt === 0
        ? 'connecting'
        : 'connected';

    result.push({
      config: connected.config,
      state,
      tools: connected.tools,
      serverInfo: connected.serverInfo ?? undefined,
      error: connected.error ?? undefined,
    });
  }

  return result;
}

/**
 * Find a server status by config ID.
 */
export function getServer(id: string): McpServerStatus | undefined {
  const connected = servers.get(id);
  if (!connected) return undefined;
  return {
    config: connected.config,
    state: connected.error ? 'error' : connected.connectedAt === 0 ? 'connecting' : 'connected',
    tools: connected.tools,
    serverInfo: connected.serverInfo ?? undefined,
    error: connected.error ?? undefined,
  };
}

/**
 * Add a new MCP server configuration and optionally connect to it.
 */
export async function addServer(config: McpServerConfig, connect: boolean = true): Promise<void> {
  // Save the config
  const configs = await loadConfigs();
  const existing = configs.findIndex(c => c.id === config.id);
  if (existing >= 0) {
    configs[existing] = config;
  } else {
    configs.push(config);
  }
  await saveConfigs(configs);

  if (connect && config.enabled) {
    await connectToServer(config);
  }

  notifyListeners();
}

/**
 * Remove an MCP server configuration and disconnect if connected.
 */
export async function removeServer(id: string): Promise<void> {
  // Disconnect first
  await disconnectServer(id);

  // Remove from config
  const configs = await loadConfigs();
  const filtered = configs.filter(c => c.id !== id);
  await saveConfigs(filtered);

  notifyListeners();
}

/**
 * Update an existing server configuration and reconnect.
 */
export async function updateServer(config: McpServerConfig): Promise<void> {
  // Disconnect old connection if any
  await disconnectServer(config.id);

  // Update config
  const configs = await loadConfigs();
  const idx = configs.findIndex(c => c.id === config.id);
  if (idx >= 0) {
    configs[idx] = config;
  } else {
    configs.push(config);
  }
  await saveConfigs(configs);

  // Reconnect if enabled
  if (config.enabled) {
    await connectToServer(config);
  }

  notifyListeners();
}

/**
 * Connect to an MCP server by config.
 */
export async function connectToServer(config: McpServerConfig): Promise<void> {
  // Disconnect existing connection
  await disconnectServer(config.id);

  // Add a "connecting" placeholder so the UI shows a transition state
  servers.set(config.id, {
    config,
    client: null as unknown as McpClient,
    tools: [],
    serverInfo: null,
    connectedAt: 0,
    error: null,
  });
  notifyListeners();

  try {
    // Create transport
    let transport;
    if (config.transport === 'sse') {
      if (!config.url) {
        throw new Error('SSE transport requires a URL');
      }
      transport = new SseMcpTransport(config.url);
    } else {
      throw new Error(`Unknown transport type: ${config.transport}. Only 'sse' is supported.`);
    }

    // Create client
    const client = new McpClient(transport);

    // Initialize (handshake)
    const initResult = await client.initialize();

    // List tools
    const tools = await client.listTools();

    // Track the connection
    const connected: ConnectedServer = {
      config,
      client,
      tools,
      serverInfo: initResult.serverInfo,
      connectedAt: Date.now(),
      error: null,
    };

    servers.set(config.id, connected);

    // Register tools in the tool registry
    registerMcpTools(config.id, config.name, client, tools);

    console.debug(`[MCP] Connected to "${config.name}" with ${tools.length} tool(s)`);
    notifyListeners();
  } catch (err: any) {
    // Track the failed connection
    servers.set(config.id, {
      config,
      client: null as unknown as McpClient,
      tools: [],
      serverInfo: null,
      connectedAt: 0,
      error: err.message || String(err),
    });
    console.warn(`[MCP] Failed to connect to "${config.name}":`, err.message);
    notifyListeners();
    throw err;
  }
}

/**
 * Disconnect from an MCP server by config ID.
 */
export async function disconnectServer(id: string): Promise<void> {
  const connected = servers.get(id);
  if (!connected) return;

  // Unregister tools
  unregisterMcpTools(id);

  // Close the client
  if (connected.client && typeof connected.client.close === 'function') {
    try {
      await connected.client.close();
    } catch {
      // Ignore close errors
    }
  }

  servers.delete(id);
  notifyListeners();
}

/**
 * Disconnect all MCP servers.
 */
export async function disconnectAll(): Promise<void> {
  const ids = Array.from(servers.keys());
  await Promise.all(ids.map(id => disconnectServer(id)));
}

/**
 * Reconnect to a specific server.
 */
export async function reconnectServer(id: string): Promise<void> {
  const configs = await loadConfigs();
  const config = configs.find(c => c.id === id);
  if (!config) {
    throw new Error(`Server config not found: ${id}`);
  }
  await connectToServer(config);
}

/**
 * Load persisted MCP server configs.
 */
export async function loadConfigs(): Promise<McpServerConfig[]> {
  try {
    const data = await kvGet(configKey());
    if (Array.isArray(data)) return data as McpServerConfig[];
    return [];
  } catch {
    return [];
  }
}

/**
 * Save MCP server configs.
 */
export async function saveConfigs(configs: McpServerConfig[]): Promise<void> {
  try {
    await kvSet(configKey(), configs);
  } catch (err) {
    console.error('[MCP] Failed to save configs:', err);
  }
}

/**
 * Subscribe to state changes.
 * Returns unsubscribe function.
 */
export function onMcpChange(fn: () => void): () => void {
  _stateListeners.add(fn);
  return () => _stateListeners.delete(fn);
}

// ─── Tool Registry Integration ───

/**
 * Register all tools from an MCP server in the global tool registry.
 */
function registerMcpTools(
  serverId: string,
  serverName: string,
  client: McpClient,
  tools: McpToolDefinition[],
): void {
  for (const toolDef of tools) {
    const adapter = new McpToolAdapter({
      client,
      serverId,
      definition: toolDef,
      serverName,
    });
    toolRegistry.register(adapter);
  }

  console.debug(`[MCP] Registered ${tools.length} tool(s) from "${serverName}"`);
}

/**
 * Unregister all tools from a specific MCP server.
 */
function unregisterMcpTools(serverId: string): void {
  const allTools = toolRegistry.getAll();
  let unregistered = 0;

  for (const tool of allTools) {
    if (tool.name.startsWith(`mcp_${serverId}_`)) {
      toolRegistry.unregister(tool.name);
      unregistered++;
    }
  }

  if (unregistered > 0) {
    console.debug(`[MCP] Unregistered ${unregistered} tool(s) from server ${serverId}`);
  }
}

/**
 * Get count of currently registered MCP tools.
 */
export function getMcpToolCount(): number {
  return toolRegistry.getAll().filter(t => isMcpTool(t.name)).length;
}

/**
 * Get a summary of all connected MCP servers for display.
 */
export function getMcpSummary(): string {
  const connected = Array.from(servers.values()).filter(s => !s.error);
  const failed = Array.from(servers.values()).filter(s => s.error);

  const lines: string[] = [];

  if (connected.length > 0) {
    lines.push(`Connected MCP servers: ${connected.length}`);
    for (const s of connected) {
      const serverName = s.serverInfo?.name || s.config.name;
      lines.push(`  - ${serverName}: ${s.tools.length} tool(s)`);
    }
  }

  if (failed.length > 0) {
    lines.push(`Failed MCP servers: ${failed.length}`);
    for (const s of failed) {
      lines.push(`  - ${s.config.name}: ${s.error}`);
    }
  }

  if (lines.length === 0) {
    lines.push('No MCP servers configured. Add one in Settings > MCP Servers.');
  }

  return lines.join('\n');
}

// ─── Internal ───

function notifyListeners(): void {
  for (const fn of _stateListeners) {
    try { fn(); } catch { /* ignore */ }
  }
}
