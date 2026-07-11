/**
 * builtin/mcpTools.ts — MCP Tool Adapter
 *
 * Dynamically wraps tools exposed by MCP servers as RetraiTool instances.
 * When an MCP server connects and reports its available tools, each tool
 * gets its own McpToolAdapter instance that translates RetraiTool calls
 * into MCP tools/call JSON-RPC messages.
 *
 * The adapter follows the same lifecycle as built-in tools:
 * - Registered in the tool registry with a prefixed name (mcp_<serverId>_<toolName>)
 * - Executed via toolRegistry.execute() like any other tool
 * - Reports results, errors, and timing uniformly
 *
 * MCP server management is handled by src/services/mcpService.ts.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { McpClient, formatMcpResult, mcpSchemaToToolSchema, type McpToolDefinition } from '@/services/mcp';

// ─── Prefix for MCP tool names to avoid collisions ───

const MCP_TOOL_PREFIX = 'mcp';

/**
 * Build a unique tool name for an MCP-sourced tool.
 * Format: mcp_<serverId>_<toolName>
 */
export function buildMcpToolName(serverId: string, toolName: string): string {
  // Sanitize: replace non-alphanumeric chars with underscores
  const safeServerId = serverId.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_');
  const safeToolName = toolName.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_');
  return `${MCP_TOOL_PREFIX}_${safeServerId}_${safeToolName}`;
}

/**
 * Check if a tool name is an MCP-sourced tool.
 */
export function isMcpTool(toolName: string): boolean {
  return toolName.startsWith(`${MCP_TOOL_PREFIX}_`);
}

/**
 * Extract the server ID from an MCP tool name.
 */
export function parseMcpToolName(toolName: string): { serverId: string; toolName: string } | null {
  if (!isMcpTool(toolName)) return null;
  const parts = toolName.split('_');
  // Format: mcp_<serverId>_<toolName>
  // serverId and toolName could each have underscores
  const serverId = parts.slice(1, -1).join('_');
  const toolNameStr = parts.slice(-1)[0];
  return { serverId, toolName: toolNameStr };
}

// ─── MCP Tool Adapter ───

export interface McpToolAdapterOptions {
  /** The MCP client connected to the server */
  client: McpClient;
  /** The server ID (matches McpServerConfig.id) */
  serverId: string;
  /** The tool definition from the MCP server */
  definition: McpToolDefinition;
  /** Human-readable server name for display */
  serverName: string;
}

/**
 * Adapter that wraps an MCP tool as a RetraiTool.
 * Each MCP tool exposed by a connected server gets one instance of this class.
 */
export class McpToolAdapter extends RetraiTool {
  readonly name: string;
  readonly description: string;
  readonly schema: ToolSchema;
  readonly category: string = 'mcp';
  readonly requiresConfirmation: boolean = true;

  private client: McpClient;
  private serverId: string;
  private serverName: string;
  private toolName: string;

  constructor(options: McpToolAdapterOptions) {
    super();
    this.client = options.client;
    this.serverId = options.serverId;
    this.serverName = options.serverName;
    this.toolName = options.definition.name;

    this.name = buildMcpToolName(options.serverId, options.definition.name);
    this.description = options.definition.description
      ? `[${options.serverName}] ${options.definition.description}`
      : `[${options.serverName}] ${options.definition.name}`;
    this.schema = mcpSchemaToToolSchema(options.definition.inputSchema);
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolContext,
  ): Promise<ToolResult<{ output: string; raw: unknown }>> {
    const startTime = performance.now();

    try {
      // Call the tool via MCP
      const result = await this.client.callTool(this.toolName, input);
      const durationMs = Math.round(performance.now() - startTime);

      // Format the result
      const output = formatMcpResult(result);

      if (result.isError) {
        return {
          success: false,
          output: output || '(MCP tool returned an error)',
          data: { output, raw: result },
          error: output || 'MCP tool execution returned an error',
          durationMs,
        };
      }

      return {
        success: true,
        output: output || '(no output)',
        data: { output, raw: result },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);

      // Check if the MCP client is still connected
      const isConnected = this.client.isInitialized();

      const errorMsg = isConnected
        ? `MCP tool "${this.toolName}" (${this.serverName}) failed: ${err.message || String(err)}`
        : `MCP server "${this.serverName}" disconnected. Reconnect and try again. Error: ${err.message || String(err)}`;

      return {
        success: false,
        output: '',
        error: errorMsg,
        durationMs,
      };
    }
  }

  /**
   * Get the original MCP tool name (without the prefix/serverId).
   */
  getMcpToolName(): string {
    return this.toolName;
  }

  /**
   * Get the server ID this tool belongs to.
   */
  getServerId(): string {
    return this.serverId;
  }
}
