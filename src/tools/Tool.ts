/**
 * Tool.ts — Abstract Tool Base Class & Types
 *
 * Foundation for Retrai's tool system.
 * Each tool wraps a specific capability (code execution, web search, memory, etc.)
 * and provides a standardized interface for execution and description.
 *
 * Inspired by Claude Code's Tool base class pattern.
 */

// ─── Types ───

/** JSON Schema for a tool's input parameters */
export interface ToolSchema {
  type: 'object';
  properties: Record<
    string,
    {
      type: string;
      description: string;
      enum?: string[];
    }
  >;
  required?: string[];
  /**
   * Whether to enforce strict JSON Schema validation on tool inputs.
   * When true, the tool's input is validated against the schema before execution,
   * and `additionalProperties: false` is automatically applied.
   * Puter.js equivalent of Anthropic's `strict: true` on tool definitions.
   * Default: false
   */
  strict?: boolean;
}

/** Standardized result from tool execution */
export interface ToolResult<T = unknown> {
  /** Whether execution succeeded */
  success: boolean;
  /** Text output / summary of the result */
  output: string;
  /** Structured data returned by the tool (optional) */
  data?: T;
  /** Error message if execution failed */
  error?: string;
  /** Duration of execution in ms */
  durationMs: number;
}

/** Context passed to tool execute() */
export interface ToolContext {
  /** AbortSignal for cancellation */
  signal?: AbortSignal;
  /** Current chat session ID */
  sessionId: string;
  /** Current user ID */
  userId: string;
  /** Send a notification to the user */
  notify?: (message: string, type: 'info' | 'error' | 'success') => void;
  /** Access to user settings */
  settings?: Record<string, unknown>;
}

// ─── Abstract Base Class ───

/**
 * Abstract base class for all Retrai tools.
 *
 * Each tool:
 * - Has a unique `name`, human-readable `description`, and `schema` for input validation
 * - Implements `execute(input, context)` returning a `ToolResult`
 * - Can optionally gate execution via `canExecute()` and hook into lifecycle events
 */
export abstract class RetraiTool<TInput = Record<string, unknown>, TOutput = unknown> {
  /** Unique tool identifier (e.g., 'code_execution', 'web_search'). Used in AI tool calls. */
  abstract readonly name: string;

  /** Human-readable description for the AI to understand when to use this tool */
  abstract readonly description: string;

  /** JSON Schema defining the expected input parameters */
  abstract readonly schema: ToolSchema;

  /** Category for grouping in UI (e.g., 'execution', 'search', 'memory', 'code') */
  readonly category?: string;

  /** Whether execution requires explicit user confirmation (default: false) */
  readonly requiresConfirmation: boolean = false;

  /**
   * Optional dynamic check: whether this specific execution (with given input)
   * requires user confirmation. Takes precedence over the static `requiresConfirmation`.
   * Implement this when a tool only needs permission for certain operations
   * (e.g., local device access but not virtual FS access).
   */
  requiresConfirmationForInput?(input: TInput): boolean;

  // ─── Lifecycle ───

  /**
   * Execute the tool with given input and context.
   * Must return a ToolResult — never throw (catch errors internally).
   */
  abstract execute(input: TInput, context: ToolContext): Promise<ToolResult<TOutput>>;

  /**
   * Optional: check if the tool can execute with the given input.
   * Return { allowed: false, reason: '...' } to gate execution (e.g., for permission checks).
   */
  canExecute?(input: TInput): { allowed: boolean; reason?: string };

  /**
   * Optional: called just before execute(). Useful for logging or analytics.
   */
  onStart?(input: TInput): void;

  /**
   * Optional: called after execute() completes. Receives the final result.
   */
  onComplete?(result: ToolResult<TOutput>): void;
}
