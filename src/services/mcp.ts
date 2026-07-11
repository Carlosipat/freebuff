/**
 * mcp.ts — Model Context Protocol (MCP) Client
 *
 * Implements the MCP specification for connecting to external MCP servers
 * that expose tools, resources, and prompts.
 *
 * MCP is a JSON-RPC 2.0 based protocol. This module provides:
 * - Type definitions for MCP messages and capabilities
 * - SSE transport (browser-native, connects to remote MCP servers via HTTP/SSE)
 * - MCP client that handles initialization, tool listing, and tool calling
 * - Dynamic RetraiTool adapter for MCP server tools
 *
 * Protocol: https://modelcontextprotocol.io/specification
 *
 * NETWORKING: The SSE transport uses `netFetch` from networkingService for
 * all HTTP POST requests. This routes through puter.net.fetch() when available
 * (CORS-free) and falls back to browser fetch() for localhost/internal URLs
 * that Puter's proxy cannot reach.
 */

import { netFetch } from './networkingService';

// ════════════════════════════════════════════════════════════════════════════
//  Types
// ════════════════════════════════════════════════════════════════════════════

/** MCP protocol version */
export const MCP_PROTOCOL_VERSION = '2024-11-05';

/** JSON-RPC 2.0 message */
export interface JsonRpcMessage {
  jsonrpc: '2.0';
  id?: string | number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: JsonRpcError;
}

export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

/** Standard JSON-RPC error codes */
export const JSON_RPC_ERRORS = {
  PARSE_ERROR: { code: -32700, message: 'Parse error' },
  INVALID_REQUEST: { code: -32600, message: 'Invalid request' },
  METHOD_NOT_FOUND: { code: -32601, message: 'Method not found' },
  INVALID_PARAMS: { code: -32602, message: 'Invalid params' },
  INTERNAL_ERROR: { code: -32603, message: 'Internal error' },
} as const;

// ─── MCP Capabilities ───

export interface McpCapabilities {
  /** Server supports tools */
  tools?: Record<string, unknown>;
  /** Server supports resources */
  resources?: Record<string, unknown>;
  /** Server supports prompts */
  prompts?: Record<string, unknown>;
  /** Server supports logging */
  logging?: Record<string, unknown>;
  /** Client supports sampling (server requests LLM to think) */
  sampling?: Record<string, unknown>;
  /** Client supports roots (filesystem info) */
  roots?: Record<string, unknown>;
}

// ─── Initialize ───

export interface InitializeRequest {
  protocolVersion: string;
  capabilities: McpCapabilities;
  clientInfo: { name: string; version: string };
}

export interface InitializeResult {
  protocolVersion: string;
  capabilities: McpCapabilities;
  serverInfo: { name: string; version: string };
}

// ─── Tools ───

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: {
    type: 'object';
    properties?: Record<string, {
      type: string;
      description?: string;
      enum?: string[];
    }>;
    required?: string[];
  };
}

export interface McpToolCallRequest {
  name: string;
  arguments?: Record<string, unknown>;
}

export interface McpToolCallResult {
  content: McpContent[];
  isError?: boolean;
  meta?: Record<string, unknown>;
}

export type McpContent =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }
  | { type: 'resource'; resource: { uri: string; text?: string; blob?: string; mimeType?: string } };

// ─── Resources ───

export interface McpResource {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface McpResourceContent {
  uri: string;
  text?: string;
  blob?: string;
  mimeType?: string;
}

// ─── Prompts ───

export interface McpPrompt {
  name: string;
  description?: string;
  arguments?: Array<{
    name: string;
    description?: string;
    required?: boolean;
  }>;
}

// ─── Server Configuration ───

export type McpTransportType = 'sse';

export interface McpServerConfig {
  /** Unique identifier for this server connection */
  id: string;
  /** Human-readable name */
  name: string;
  /** Transport type */
  transport: McpTransportType;
  /** For SSE: URL to the SSE endpoint (e.g., "http://localhost:3000/mcp") */
  url?: string;
  /** For stdio: command to spawn (e.g., "npx @modelcontextprotocol/server-postgres") */
  command?: string;
  /** For stdio: command arguments */
  args?: string[];
  /** Optional environment variables */
  env?: Record<string, string>;
  /** Whether this server is enabled */
  enabled: boolean;
  /** Timestamp when the server was added */
  addedAt: number;
}

export interface McpServerStatus {
  config: McpServerConfig;
  state: 'disconnected' | 'connecting' | 'connected' | 'error';
  error?: string;
  tools: McpToolDefinition[];
  serverInfo?: { name: string; version: string };
}

// ════════════════════════════════════════════════════════════════════════════
//  Transport Interface
// ════════════════════════════════════════════════════════════════════════════

export interface McpTransport {
  /** Connect to the MCP server */
  connect(): Promise<void>;
  /** Send a JSON-RPC message and wait for a response */
  send(message: JsonRpcMessage): Promise<JsonRpcMessage>;
  /** Send a notification (no response expected) */
  notify(message: JsonRpcMessage): Promise<void>;
  /** Close the connection */
  close(): Promise<void>;
  /** Check if connected */
  isConnected(): boolean;
  /** Get transport type */
  readonly type: McpTransportType;
}

// ════════════════════════════════════════════════════════════════════════════
//  SSE Transport (browser-native)
// ════════════════════════════════════════════════════════════════════════════

/**
 * SSE (Server-Sent Events) transport for connecting to MCP servers over HTTP.
 * Works natively in the browser.
 *
 * Protocol:
 * 1. Open an EventSource to the SSE endpoint
 * 2. Server sends an "endpoint" event with the POST URL for client messages
 * 3. Client sends JSON-RPC messages via HTTP POST to that endpoint
 * 4. Server sends JSON-RPC responses and notifications via SSE events
 */
export class SseMcpTransport implements McpTransport {
  readonly type: McpTransportType = 'sse';

  private url: string;
  private eventSource: EventSource | null = null;
  private postEndpoint: string | null = null;
  private connected = false;
  private pendingRequests = new Map<string | number, {
    resolve: (msg: JsonRpcMessage) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();
  private requestCounter = 0;
  private abortController: AbortController | null = null;

  constructor(url: string) {
    this.url = url;
  }

  async connect(): Promise<void> {
    if (this.connected) return;

    return new Promise<void>((resolve, reject) => {
      this.abortController = new AbortController();
      const es = new EventSource(this.url);

      // The first event from the server is the "endpoint" event
      // which tells us where to POST client messages
      es.addEventListener('endpoint', (event: MessageEvent) => {
        this.postEndpoint = event.data;
      });

      // Handle JSON-RPC messages from the server
      es.addEventListener('message', (event: MessageEvent) => {
        try {
          const msg: JsonRpcMessage = JSON.parse(event.data);
          this.handleServerMessage(msg);
        } catch {
          // Ignore malformed messages
        }
      });

      // Handle regular SSE data events (some servers send messages as data)
      es.onmessage = (event: MessageEvent) => {
        // Only process if it looks like JSON
        if (event.data && event.data.startsWith('{')) {
          try {
            const msg: JsonRpcMessage = JSON.parse(event.data);
            this.handleServerMessage(msg);
          } catch {
            // Ignore
          }
        }
      };

      es.onopen = () => {
        // Connected to SSE stream, but we need the endpoint event
        // before we can send messages
        if (this.postEndpoint) {
          this.connected = true;
          resolve();
        }
        // If endpoint hasn't arrived yet, wait for the event
      };

      es.onerror = () => {
        // If not yet connected, try to resolve anyway (some servers
        // might work without an explicit endpoint event)
        if (!this.connected) {
          this.connected = true;
          resolve();
        }
      };

      this.eventSource = es;

      // Timeout: if no endpoint event within 10s, try to proceed anyway
      setTimeout(() => {
        if (!this.connected) {
          this.connected = true;
          if (!this.postEndpoint) {
            this.postEndpoint = this.url; // Assume same URL for POST
          }
          resolve();
        }
      }, 10000);
    });
  }

  private handleServerMessage(msg: JsonRpcMessage): void {
    // If the message has an id, it's a response to a pending request
    if (msg.id !== undefined && msg.id !== null) {
      const pending = this.pendingRequests.get(msg.id);
      if (pending) {
        clearTimeout(pending.timer);
        this.pendingRequests.delete(msg.id);
        pending.resolve(msg);
      }
    }
    // Notifications are ignored in this simple implementation
  }

  async send(message: JsonRpcMessage): Promise<JsonRpcMessage> {
    if (!this.connected) {
      throw new Error('MCP SSE transport: not connected');
    }

    // Assign an ID if not present
    const msgId = message.id ?? this.nextId();
    const msg = { ...message, id: msgId };

    // POST the message to the endpoint
    const endpoint = this.postEndpoint || this.url;

    return new Promise<JsonRpcMessage>((resolve, reject) => {
      // Set up timeout
      const timer = setTimeout(() => {
        this.pendingRequests.delete(msgId);
        reject(new Error(`MCP request timed out: ${msg.method || 'unknown'} (id: ${msgId})`));
      }, 30000);

      this.pendingRequests.set(msgId, { resolve, reject, timer });

      netFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(msg),
        signal: this.abortController?.signal,
      }).catch((err) => {
        // If fetch fails, check if we already got a response via SSE
        if (!this.pendingRequests.has(msgId)) return; // Already resolved
        clearTimeout(timer);
        this.pendingRequests.delete(msgId);
        reject(new Error(`MCP SSE POST failed: ${err.message}`));
      });
    });
  }

  async notify(message: JsonRpcMessage): Promise<void> {
    if (!this.connected) return;
    const endpoint = this.postEndpoint || this.url;
    try {
      await netFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(message),
      });
    } catch {
      // Notifications are fire-and-forget
    }
  }

  async close(): Promise<void> {
    this.connected = false;
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    // Reject all pending requests
    for (const [id, pending] of this.pendingRequests) {
      clearTimeout(pending.timer);
      pending.reject(new Error('MCP transport closed'));
    }
    this.pendingRequests.clear();
  }

  isConnected(): boolean {
    return this.connected && this.eventSource !== null;
  }

  private nextId(): number {
    this.requestCounter++;
    return this.requestCounter;
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  MCP Protocol Client
// ════════════════════════════════════════════════════════════════════════════

export class McpClient {
  private transport: McpTransport;
  private initialized = false;
  private serverInfo: { name: string; version: string } | null = null;
  private serverCapabilities: McpCapabilities = {};

  constructor(transport: McpTransport) {
    this.transport = transport;
  }

  /**
   * Perform the initialization handshake with the MCP server.
   * Must be called before any other methods.
   */
  async initialize(): Promise<InitializeResult> {
    if (this.initialized) {
      return {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: this.serverCapabilities,
        serverInfo: this.serverInfo || { name: 'unknown', version: '0.0.0' },
      };
    }

    await this.transport.connect();

    // Step 1: Send initialize request
    const initRequest: JsonRpcMessage = {
      jsonrpc: '2.0',
      method: 'initialize',
      params: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: {},
          resources: {},
        },
        clientInfo: {
          name: 'retrai',
          version: '3.0.0',
        },
      },
    };

    const response = await this.transport.send(initRequest);

    if (response.error) {
      throw new Error(`MCP initialization failed: ${response.error.message} (code: ${response.error.code})`);
    }

    const result = response.result as InitializeResult;
    this.serverInfo = result.serverInfo;
    this.serverCapabilities = result.capabilities;

    // Step 2: Send initialized notification
    await this.transport.notify({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    });

    this.initialized = true;

    console.debug(`[MCP] Connected to: ${result.serverInfo.name} v${result.serverInfo.version}`);
    console.debug(`[MCP] Server capabilities:`, Object.keys(result.capabilities).join(', '));

    return result;
  }

  /**
   * List all tools exposed by the MCP server.
   */
  async listTools(): Promise<McpToolDefinition[]> {
    this.ensureInitialized();

    const response = await this.transport.send({
      jsonrpc: '2.0',
      method: 'tools/list',
    });

    if (response.error) {
      throw new Error(`MCP tools/list failed: ${response.error.message}`);
    }

    const result = response.result as { tools: McpToolDefinition[] };
    return result.tools || [];
  }

  /**
   * Call a tool on the MCP server.
   */
  async callTool(name: string, args?: Record<string, unknown>): Promise<McpToolCallResult> {
    this.ensureInitialized();

    const request: McpToolCallRequest = { name, arguments: args };

    const response = await this.transport.send({
      jsonrpc: '2.0',
      method: 'tools/call',
      params: request,
    });

    if (response.error) {
      throw new Error(`MCP tools/call "${name}" failed: ${response.error.message}`);
    }

    return response.result as McpToolCallResult;
  }

  /**
   * List resources exposed by the MCP server.
   */
  async listResources(): Promise<McpResource[]> {
    this.ensureInitialized();

    if (!this.serverCapabilities.resources) {
      return []; // Server doesn't support resources
    }

    const response = await this.transport.send({
      jsonrpc: '2.0',
      method: 'resources/list',
    });

    if (response.error) {
      throw new Error(`MCP resources/list failed: ${response.error.message}`);
    }

    const result = response.result as { resources: McpResource[] };
    return result.resources || [];
  }

  /**
   * Read a resource from the MCP server.
   */
  async readResource(uri: string): Promise<McpResourceContent> {
    this.ensureInitialized();

    const response = await this.transport.send({
      jsonrpc: '2.0',
      method: 'resources/read',
      params: { uri },
    });

    if (response.error) {
      throw new Error(`MCP resources/read failed: ${response.error.message}`);
    }

    const result = response.result as { contents: McpResourceContent[] };
    return result.contents?.[0] || { uri };
  }

  /**
   * List prompts exposed by the MCP server.
   */
  async listPrompts(): Promise<McpPrompt[]> {
    this.ensureInitialized();

    if (!this.serverCapabilities.prompts) {
      return [];
    }

    const response = await this.transport.send({
      jsonrpc: '2.0',
      method: 'prompts/list',
    });

    if (response.error) {
      throw new Error(`MCP prompts/list failed: ${response.error.message}`);
    }

    const result = response.result as { prompts: McpPrompt[] };
    return result.prompts || [];
  }

  /**
   * Get server info after initialization.
   */
  getServerInfo(): { name: string; version: string } | null {
    return this.serverInfo;
  }

  /**
   * Get server capabilities.
   */
  getCapabilities(): McpCapabilities {
    return this.serverCapabilities;
  }

  /**
   * Check if the client has been initialized.
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Close the transport connection.
   */
  async close(): Promise<void> {
    this.initialized = false;
    await this.transport.close();
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error('MCP client not initialized. Call initialize() first.');
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  MCP Tool Result → String Converter
// ════════════════════════════════════════════════════════════════════════════

/**
 * Convert an MCP tool call result content array into a human-readable string.
 */
export function formatMcpResult(result: McpToolCallResult): string {
  if (!result.content || result.content.length === 0) {
    return result.isError ? '(error with no details)' : '(no output)';
  }

  const parts: string[] = [];

  for (const item of result.content) {
    switch (item.type) {
      case 'text':
        parts.push(item.text);
        break;
      case 'image':
        parts.push(`[Image: ${item.mimeType}, ${item.data.length} bytes base64]`);
        break;
      case 'resource':
        parts.push(`[Resource: ${item.resource.uri}]`);
        if (item.resource.text) parts.push(item.resource.text);
        break;
    }
  }

  return parts.join('\n');
}

/**
 * Convert MCP input schema to a RetraiTool-compatible ToolSchema.
 */
export function mcpSchemaToToolSchema(
  mcpSchema: McpToolDefinition['inputSchema'],
): { type: 'object'; properties: Record<string, { type: string; description: string; enum?: string[] }>; required?: string[] } {
  if (!mcpSchema) {
    return { type: 'object', properties: {} };
  }

  const properties: Record<string, { type: string; description: string; enum?: string[] }> = {};

  if (mcpSchema.properties) {
    for (const [key, prop] of Object.entries(mcpSchema.properties)) {
      properties[key] = {
        type: prop.type || 'string',
        description: prop.description || '',
        enum: prop.enum,
      };
    }
  }

  return {
    type: 'object',
    properties,
    required: mcpSchema.required,
  };
}
