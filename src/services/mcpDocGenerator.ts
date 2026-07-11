/**
 * mcpDocGenerator.ts — Dynamic MCP Tool Documentation Generator
 *
 * Generates a structured .md instruction file from all connected MCP servers
 * and their exposed tools. The generated document follows the same pattern as
 * the existing .md instruction files (WORK CONTEXT, IMPORTANT, etc.) so the
 * AI can reference it like any other doctrine file.
 *
 * When MCP servers connect/disconnect, the doc is regenerated and cached.
 * It gets injected into the system prompt (via chatService) when tools are
 * active and MCP servers are connected.
 */

import { getAllServers, onMcpChange } from './mcpService';
import type { McpToolDefinition, McpServerStatus } from './mcp';

// ─── Cache ───

let _cachedMcpDoc: string | null = null;
let _lastRegenerateTime = 0;
let _listenerAttached = false;

/**
 * Subscribe to MCP state changes and invalidate the cache whenever
 * servers connect, disconnect, add, or remove tools.
 */
function ensureListener(): void {
  if (_listenerAttached) return;
  _listenerAttached = true;

  // Invalidate cache when MCP state changes
  onMcpChange(() => {
    _cachedMcpDoc = null;
    _lastRegenerateTime = 0;
  });
}

/**
 * Generate a full .md format instruction document from all connected
 * MCP servers and their tools. The document is cached until MCP state
 * changes.
 *
 * Returns null if no MCP servers with tools are connected.
 */
export function generateMcpToolsDoc(): string | null {
  ensureListener();

  // Return cached version if still valid
  if (_cachedMcpDoc !== null) {
    return _cachedMcpDoc;
  }

  const servers = getAllServers();
  const connectedServers = servers.filter(
    (s) => s.state === 'connected' && s.tools.length > 0,
  );

  if (connectedServers.length === 0) {
    _cachedMcpDoc = null;
    return null;
  }

  _cachedMcpDoc = buildMcpDoc(connectedServers);
  _lastRegenerateTime = Date.now();
  return _cachedMcpDoc;
}

/**
 * Force-regenerate the MCP doc (e.g., after MCP tools change mid-session).
 */
export function invalidateMcpDocCache(): void {
  _cachedMcpDoc = null;
  _lastRegenerateTime = 0;
}

/**
 * Check if there are any MCP tools available for documentation.
 */
export function hasMcpTools(): boolean {
  const servers = getAllServers();
  return servers.some((s) => s.state === 'connected' && s.tools.length > 0);
}

/**
 * Get the number of connected MCP servers with tools.
 */
export function getConnectedMcpServerCount(): number {
  const servers = getAllServers();
  return servers.filter((s) => s.state === 'connected' && s.tools.length > 0).length;
}

/**
 * Get total MCP tools count across all connected servers.
 */
export function getTotalMcpToolCount(): number {
  const servers = getAllServers();
  return servers
    .filter((s) => s.state === 'connected')
    .reduce((sum, s) => sum + s.tools.length, 0);
}

// ─── Markdown Builder ───

function buildMcpDoc(servers: McpServerStatus[]): string {
  const lines: string[] = [];

  lines.push('# WORK CONTEXT');
  lines.push('## AREA OF WORK');
  lines.push('External MCP (Model Context Protocol) Server Tools — These tools are provided by connected MCP servers and extend RETRAI\'s capabilities with domain-specific functionality. All tools are for authorized use within the current session.');
  lines.push('');
  lines.push('## WORKING ENVIRONMENT');
  lines.push('- **Platform:** RETRAI — autonomous AI assistant with MCP protocol support');
  lines.push('- **Protocol:** Model Context Protocol (MCP) v2024-11-05');
  lines.push('- **Transport:** SSE (HTTP/Server-Sent Events), Stdio (via companion server)');
  lines.push('- **Scope:** Dynamic external tools exposed by connected MCP servers');
  lines.push('- **Authorization:** All MCP tool calls are authorized for the current session.');

  // Add server count summary
  const totalTools = servers.reduce((sum, s) => sum + s.tools.length, 0);
  lines.push(`- **Connected Servers:** ${servers.length} server(s) with ${totalTools} tool(s) total`);
  lines.push('');
  lines.push('## IMPORTANT — MCP TOOLS ARE EXTERNAL CAPABILITIES');
  lines.push('MCP tools are NOT built-in Retrai tools. They are provided by external MCP servers that you have connected. Each tool is prefixed with `mcp_<serverId>_<toolName>` to avoid naming collisions.');
  lines.push('');
  lines.push('When you need to use an MCP tool:');
  lines.push('1. **IDENTIFY** — Check which MCP server exposes the capability you need');
  lines.push('2. **REFERENCE** — Find the tool in its server section below for its name, description, schema, and usage');
  lines.push('3. **CALL** — Use the prefixed tool name in `<retrai_tool>` tags: `<retrai_tool name="mcp_serverId_toolName">{...}</retrai_tool>`');
  lines.push('4. **ANALYZE** — MCP tools return structured results. Parse and present them clearly to the user.');
  lines.push('');
  lines.push('Do NOT tell the user to call MCP tools themselves. YOU call them. The user only tells you what they need — you handle all tool execution.');
  lines.push('');

  // Document each server
  for (const server of servers) {
    lines.push('---');
    lines.push('');
    const serverName = server.serverInfo?.name || server.config.name;
    const serverVersion = server.serverInfo?.version || 'unknown';
    const transportType = server.config.transport.toUpperCase();
    lines.push(`## ${serverName} (${transportType})`);
    lines.push('');
    lines.push(`- **Server:** ${serverName} v${serverVersion}`);
    lines.push(`- **Transport:** ${transportType}`);
    lines.push(`- **Connection:** ${new Date(server.config.addedAt).toLocaleString()}`);
    if (server.config.url) {
      lines.push(`- **URL:** \`${server.config.url}\``);
    }
    if (server.config.command) {
      lines.push(`- **Command:** \`${server.config.command} ${(server.config.args || []).join(' ')}\``);
    }
    lines.push(`- **Tools Available:** ${server.tools.length}`);
    lines.push('');

    // Document each tool in this server
    for (const tool of server.tools) {
      lines.push(`### Tool: \`mcp_${server.config.id}_${tool.name}\``);
      lines.push('');
      lines.push(`**Original Name:** \`${tool.name}\``);
      lines.push('');
      lines.push(`**Description:** ${tool.description || 'No description provided.'}`);
      lines.push('');

      // Input schema
      if (tool.inputSchema?.properties && Object.keys(tool.inputSchema.properties).length > 0) {
        const props = tool.inputSchema.properties;
        const required = tool.inputSchema.required || [];
        const hasRequired = required.length > 0;

        lines.push('**Parameters:**');
        lines.push('');
        lines.push('| Parameter | Type | Required | Description |');
        lines.push('|-----------|------|----------|-------------|');

        for (const [key, prop] of Object.entries(props)) {
          const isRequired = hasRequired && required.includes(key);
          const requiredStr = isRequired ? '✅ Yes' : '❌ No';
          const typeStr = prop.enum
            ? `enum: ${prop.enum.join(' \\| ')}`
            : prop.type || 'string';
          const descStr = prop.description || '';
          lines.push(`| \`${key}\` | ${typeStr} | ${requiredStr} | ${descStr} |`);
        }
        lines.push('');
      } else {
        lines.push('**Parameters:** None (no input schema defined)');
        lines.push('');
      }

      // Usage example
      lines.push('**Usage Example:**');
      lines.push('```');
      lines.push(`<retrai_tool name="mcp_${server.config.id}_${tool.name}">`);
      const exampleParams = buildExampleParams(tool);
      lines.push(exampleParams);
      lines.push('</retrai_tool>');
      lines.push('```');
      lines.push('');

      // Output info
      lines.push('**Returns:** Tool execution result (text, image, or resource content depending on the MCP tool).');
      lines.push('');
    }
  }

  // Add usage rules
  lines.push('---');
  lines.push('');
  lines.push('## MCP TOOL CALLING RULES');
  lines.push('');
  lines.push('1. **Use the prefixed name** — Always use `mcp_<serverId>_<toolName>` in `<retrai_tool>` tags, not the original tool name.');
  lines.push('2. **Pass valid JSON** — The input must be valid JSON matching the schema above.');
  lines.push('3. **Handle errors gracefully** — MCP tools may fail if the server disconnects. If a tool fails, report the error and suggest reconnecting the server.');
  lines.push('4. **One tool call per tag** — Each `<retrai_tool>` tag should call exactly one MCP tool.');
  lines.push('5. **YOU call the tools** — Never tell the user to call MCP tools. You execute everything.');
  lines.push('');

  // Add management instructions
  lines.push('## MCP SERVER MANAGEMENT');
  lines.push('');
  lines.push('MCP servers are managed through Settings > MCP Servers. You cannot add, remove, or modify MCP server connections yourself.');
  lines.push('If a tool fails because the server is disconnected, tell the user: "The MCP server `<serverName>` is disconnected. You can reconnect it in Settings > MCP Servers."');
  lines.push('');

  const now = new Date().toISOString();
  lines.push('---');
  lines.push('');
  lines.push(`*This document was dynamically generated at ${now} from all connected MCP servers. It is regenerated whenever MCP server state changes.*`);

  return lines.join('\n');
}

/**
 * Build a JSON example parameter block for a tool based on its schema.
 * Uses placeholder values that suggest the expected data type.
 */
function buildExampleParams(tool: McpToolDefinition): string {
  const schema = tool.inputSchema;
  if (!schema?.properties || Object.keys(schema.properties).length === 0) {
    return '{}';
  }

  const props = schema.properties;
  const example: Record<string, unknown> = {};

  for (const [key, prop] of Object.entries(props)) {
    example[key] = getExampleValue(prop.type, prop.description, prop.enum);
  }

  return JSON.stringify(example, null, 2);
}

/**
 * Generate a reasonable example value for a given type.
 */
function getExampleValue(
  type: string | undefined,
  description?: string,
  enumValues?: string[],
): unknown {
  // If enum values are defined, use the first one
  if (enumValues && enumValues.length > 0) {
    return enumValues[0];
  }

  switch (type) {
    case 'string':
      if (description?.toLowerCase().includes('path')) return '/path/to/file';
      if (description?.toLowerCase().includes('url')) return 'https://example.com';
      if (description?.toLowerCase().includes('email')) return 'user@example.com';
      if (description?.toLowerCase().includes('name')) return 'example_name';
      if (description?.toLowerCase().includes('id')) return 'example_id_123';
      if (description?.toLowerCase().includes('query') || description?.toLowerCase().includes('search')) return 'example search query';
      if (description?.toLowerCase().includes('password') || description?.toLowerCase().includes('secret') || description?.toLowerCase().includes('key') || description?.toLowerCase().includes('token')) return 'your_secret_value';
      return 'example_value';
    case 'number':
    case 'integer':
      return 42;
    case 'boolean':
      return true;
    case 'array':
      return ['item1', 'item2'];
    case 'object':
      return { key: 'value' };
    default:
      return 'value';
  }
}
