// ─── Chat Types ───

/** Represents a thinking/reasoning block from the AI (like Claude's thinking blocks) */
export interface ThinkingBlock {
  type: 'thinking';
  thinking: string;
  /** Whether the thinking block is currently being streamed */
  isStreaming?: boolean;
}

/** Represents a tool use call from the AI */
export interface ToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
  /** Status of the tool execution */
  status: 'pending' | 'running' | 'completed' | 'error';
  /** The result returned by the tool */
  result?: string;
  /** Structured data returned by the tool (e.g., blobUrl, files for download_zip) */
  data?: Record<string, unknown>;
  /** Error message if the tool failed */
  error?: string;
  /** Timestamp when the tool was invoked */
  startedAt?: number;
  /** Timestamp when the tool completed */
  completedAt?: number;
}

import type { AttachmentKind } from './attachment';

/** Lightweight attachment metadata stored on a user message for chat display */
export interface MessageAttachment {
  id: string;
  name: string;
  kind: AttachmentKind;
  size: number;
  /** Object URL for image preview (volatile — only valid in current session) */
  previewUrl?: string;
  /** Base64 data for image thumbnails (persisted across session reloads) */
  base64?: string;
  /**
   * Persisted file content for preview and recall.
   * For images: base64 data URL.
   * For text/code files: the raw text content.
   * For PDFs: extracted text preview.
   * For ZIPs: archive summary.
   * Populated when the file is attached so it survives page reloads.
   */
  /** Optional caption/description attached to the file by the user */
  caption?: string;
  content?: string;
  /** Path in Puter FS after upload — enables Puter Cloud reads on retry */
  puterPath?: string;
  /** Path to the extracted folder on Puter FS (zip attachments only) */
  extractedRoot?: string;
  /** File tree index of the extracted ZIP (zip attachments only) */
  fileIndex?: import('@/types/attachment').FileIndexEntry[];
}

export interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
  id: string;
  createdAt: number;
  /** Whether this message had an error during generation */
  error?: boolean;
  /** The error message if generation failed */
  errorMessage?: string;
  /** Whether artifacts from this message have been saved */
  artifactsSaved?: boolean;
  /** Thinking/reasoning blocks (collapsible, shown before the response) */
  thinkingBlocks?: ThinkingBlock[];
  /** Tool use blocks (tool invocations shown in the message) */
  toolUseBlocks?: ToolUseBlock[];
  /** Whether thinking was toggled visible for this message */
  thinkingVisible?: boolean;
  /** Structured reasoning pipeline (Think → Search → Verify → Understand → Respond) */
  pipeline?: ReasoningPipeline;
  /** Auto-routed model selection for this message */
  routedModel?: RouteResult;
  /** Reasoning info — what effort was used and whether thinking was active */
  reasoningInfo?: ReasoningInfo;
  /** Attached files shown in the user message bubble */
  attachments?: MessageAttachment[];

  /**
   * Persisted attachment references for retry reconstruction.
   * Stored alongside the user message so retryLastMessage can reconstruct
   * ChatAttachment[] without needing current UI state or re-uploading files.
   * For zip attachments, stores only extractedRoot (not fileIndex) since the
   * index must be rebuilt fresh on retry via rebuildFileIndex().
   */
  attachmentRefs?: Array<
    | { kind: 'image'; puterPath?: string; base64?: string }
    | { kind: 'text' | 'code'; puterPath: string }
    | { kind: 'pdf'; puterPath: string }
    | { kind: 'zip'; extractedRoot: string }
    | { kind: 'other'; puterPath?: string; content?: string }
  >;

  /** Citation blocks parsed from the AI response (from citationService) */
  citedBlocks?: CitedContentBlock[];

  /** Document sources that were provided for citation context */
  documentSources?: Array<{ id: string; title: string; text: string; label: string }>;
  /** Real links from web search results, shown as Sources under the reply */
  webSearchSources?: Array<{ url: string; title?: string }>;
}

export interface ChatAttachment {
  name: string;
  type: 'image' | 'text';
  content: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  starred?: boolean;
}

// ─── Project Types ───
export interface Project {
  id: string;
  name: string;
  description: string;
  instructions?: string;
  skills?: ProjectSkill[];
  createdAt: number;
  updatedAt: number;
  sessionCount: number;
  fileCount: number;
}

export interface ProjectSession {
  id: string;
  projectId: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

export interface ProjectFile {
  name: string;
  path: string;
  size: number;
  type: string;
  uploadedAt: number;
}

export interface ProjectSkill {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
}

// ─── Skill / Slash-Command Types ───

/** A slash command skill loaded from a .md file (or built-in) */
export interface SlashSkill {
  id: string;
  /** The slash command, e.g. "/fix", "/review" */
  command: string;
  /** Display name, e.g. "Fix Code" */
  name: string;
  /** Short description shown in autocomplete */
  description: string;
  /** The full system prompt / instruction content */
  prompt: string;
  /** Optional usage example */
  example?: string;
  /** Whether this is a built-in skill (cannot be deleted) */
  builtin?: boolean;
  /** Optional category for grouping */
  category?: string;
}

export interface ProjectMemory {
  id: string;
  content: string;
  createdAt: number;
}

// ─── Knowledge Base Types ───

/** A document in a project's knowledge base */
export interface KnowledgeDocument {
  id: string;
  projectId: string;
  filename: string;
  /** Extracted text content from the document */
  content: string;
  /** Original file extension (pdf, docx, txt, md, etc.) */
  fileType: string;
  /** File size in bytes */
  fileSize: number;
  /** When the document was added */
  addedAt: number;
  /** Truncated preview of content */
  summary?: string;
}

// ─── Artifact Types ───
export interface Artifact {
  id: string;
  filename: string;
  language: string;
  code: string;
  sessionId?: string;
  createdAt: number;
  /** Timestamp of the last modification (rename, code update, etc.) */
  updatedAt?: number;
  fsPath?: string;
  type: string;
}

export interface ArtifactIndexEntry {
  id: string;
  filename: string;
  language: string;
  createdAt: number;
  /** Timestamp of the last modification (rename, code update, etc.) */
  updatedAt?: number;
  sessionId?: string;
}

// ─── Auth Types ───
export interface RetraiUser {
  uuid?: string;
  id?: string;
  username?: string;
  email?: string;
  name?: string;
  picture?: string;
}

// ─── Settings Types ───
export interface UserSettings {
  displayName: string;
  nickname: string;
  instructions: string;
  theme: 'dark' | 'light' | 'system';
  defaultModel: string;
  sendOnEnter: boolean;
  webSearch: boolean;
  codeExecution: boolean;
  artifactsOn: boolean;
  visuals: boolean;
  connectors: boolean;
  memory: boolean;
  sound: boolean;
  notificationsComplete: boolean;
  /** Whether the user has completed onboarding */
  onboardingCompleted?: boolean;
  /** User's birthdate */
  birthdate?: string;
  /** User's interests/topics */
  interests?: string[];
  /** User biography or profile text */
  bio?: string;
  /** User's avatar image (base64 data URL) */
  avatarUrl?: string;
  /** Auto-expand sidebar on mouse hover near left edge */
  sidebarAutoExpand?: boolean;
  /** Incognito mode — messages not saved to conversation list */
  incognito?: boolean;
  /** Custom jailbreak / system prompt override — injected as the LAST system message */
  customJailbreak?: string;
  /** Accent color (hex) applied to UI accent variables */
  accentColor?: string;
  /** Custom persona name/description prepended to system prompt */
  customPersona?: string;

  // ─── AI Settings ───
  temperature?: number;
  maxTokens?: number;
  thinkingMode?: boolean;
  streaming?: boolean;
  aiPrefix?: string;


  // ─── Config ───
  autoSave?: boolean;
  telemetry?: boolean;
  devMode?: boolean;
}

export const DEFAULT_SETTINGS: UserSettings = {
  displayName: 'Guest',
  nickname: 'Guest',
  instructions: '',
  theme: 'dark',
  defaultModel: 'deepseek/deepseek-v4-flash',
  sendOnEnter: true,
  webSearch: true,
  codeExecution: true,
  artifactsOn: true,
  visuals: true,
  connectors: true,
  memory: true,
  sound: false,
  notificationsComplete: false,
  onboardingCompleted: false,
  birthdate: '',
  interests: [],
  bio: '',
  avatarUrl: '',
  sidebarAutoExpand: false,
  accentColor: '#d97706',
  incognito: false,
  customJailbreak: '',

  // ─── AI Settings ───
  temperature: 0.7,
  maxTokens: 4096,
  thinkingMode: true,
  streaming: true,
  aiPrefix: '',


  // ─── Config ───
  autoSave: true,
  telemetry: true,
  devMode: false,
};

// ─── Other Types ───
export type ViewType = 'chat' | 'conversations' | 'projects' | 'preview' | 'artifacts' | 'settings' | 'tools' | 'files';


export interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
  action?: {
    label: string;
    onClick: () => void;
  };
}

export interface CodeBlock {
  language: string;
  code: string;
  filename: string;
}

// ─── Git / Worktree Types ───

/** A version snapshot of a tracked file */
export interface FileSnapshot {
  id: string;
  /** The file path relative to Puter drive root */
  filePath: string;
  /** Snapshot of the file content at this point */
  content: string;
  /** Timestamp when the snapshot was taken */
  timestamp: number;
  /** Commit message (optional — for named commits) */
  message?: string;
  /** Who created this snapshot (e.g. "ai" or "user") */
  author: string;
  /** The session ID in which this snapshot was created */
  sessionId?: string;
}

/** A tracked file entry in the worktree */
export interface WorktreeEntry {
  filePath: string;
  /** Timestamp when the file was added to the worktree */
  addedAt: number;
  /** Number of pending changes since last snapshot */
  pendingChanges: number;
  /** Whether the file has uncommitted changes */
  modified: boolean;
}

/** A named commit — a collection of snapshots across multiple files */
export interface GitCommit {
  id: string;
  message: string;
  /** ISO timestamp */
  timestamp: number;
  author: string;
  /** File snapshots included in this commit */
  snapshots: FileSnapshot[];
  /** Files that were modified */
  files: string[];
}

// ─── Permission / Approval Types ───

/** Trust level for a tool permission decision */
export type ToolTrustLevel = 'unset' | 'allow_once' | 'allow_always' | 'deny';

/** A pending permission request awaiting user approval */
export interface PermissionRequest {
  id: string;
  /** Tool name being requested */
  toolName: string;
  /** Tool's human-readable description of what it does */
  toolDescription: string;
  /** The input parameters for this tool call */
  input: Record<string, unknown>;
  /** Whether the user has already set a trust level for this tool */
  trustLevel: ToolTrustLevel;
  /** Resolver — call to approve (with trust level) or deny */
  resolve: (decision: { approved: boolean; trustLevel?: 'allow_once' | 'allow_always' | 'deny' }) => void;
  /** Timestamp when the request was created */
  createdAt: number;
}

// ─── Puter.js Chat API Types ───

/** A tool call from the AI model, as returned by the Puter.js chat API */
export interface ChatToolCall {
  id: string;
  type: string;
  function: {
    name: string;
    arguments: string;
  };
}

/** Alias for ChatToolCall — the Puter.js ToolCall from puter.ai.chat() tool definitions */
export type PuterToolCall = ChatToolCall;

/** A message within a ChatResponse from puter.ai.chat() */
export interface ChatResponseMessage {
  /** The role of the message sender (typically 'assistant') */
  role: string;
  /** The text content of the response */
  content: string;
  /** Optional array of tool calls if the model wants to use tools */
  tool_calls?: ChatToolCall[];
  /** Optional citation links from web search (OpenAI url_citation shape) */
  annotations?: Array<{
    type?: string;
    url_citation?: { url?: string; title?: string };
    url?: string;
    title?: string;
  }>;
}

/** The response object returned by puter.ai.chat() */
export interface ChatResponse {
  message: ChatResponseMessage;
  /** Optional citation links returned with web search, outside message content */
  annotations?: ChatResponseMessage['annotations'];
  /** Optional source links returned with web search, outside message content */
  sources?: Array<{ url?: string; title?: string }>;
}

/** A chunk of streaming chat response data from puter.ai.chat(stream: true) */
export interface ChatResponseChunk {
  /** A portion of the chat response text in streaming mode */
  text: string;
}

// ─── Puter.js FS Types ───

/**
 * An FSItem object represents a file or a directory in the file system of a Puter.
 * Returned by puter.fs.readdir(), puter.fs.stat(), and similar FS operations.
 *
 * Puter's API returns snake_case properties. CamelCase aliases (isDirectory,
 * isFile, etc.) are included for backward compatibility with existing code.
 */
export interface FSItem {
  /** The unique identifier of the item */
  id: string;
  /** Alias for id */
  uid: string;
  /** The name of the item */
  name: string;
  /** The path of the item relative to the root directory */
  path: string;
  /** Whether the item is a directory */
  is_dir: boolean;
  /** CamelCase alias for is_dir */
  isDirectory?: boolean;
  /** Alias for is_dir (without underscore) */
  isDir?: boolean;
  /** Whether the item is a file (true when is_dir is false and size exists) */
  isFile?: boolean;
  /** Alias for the item name (filename) */
  filename?: string;
  /** The unique identifier of the parent directory */
  parent_id: string;
  /** Alias for parent_id */
  parent_uid: string;
  /** Unix timestamp of creation */
  created: number;
  /** Unix timestamp of last modification */
  modified: number;
  /** Unix timestamp of last access */
  accessed: number;
  /** Size in bytes (null for directories) */
  size: number | null;
  /** Whether the item is writable */
  writable: boolean;
}

// ─── Puter.js Usage / Billing Types ───

/** A per-application usage entry within MonthlyUsage */
export interface AppUsageEntry {
  /** Number of Puter API calls per application */
  count: number;
  /** Total resources consumed per application */
  total: number;
}

/** User's monthly resource usage in the Puter ecosystem */
export interface MonthlyUsage {
  /** Information about resource allowance and consumption */
  allowanceInfo: {
    /** Total resource allowance for the month */
    monthUsageAllowance: number;
    /** The remaining allowance that can be used */
    remaining: number;
  };
  /** Total usage by application. Keyed by application id. */
  appTotals: Record<string, AppUsageEntry>;
  /** Usage information per API. Keyed by API name. */
  usage: DetailedAppUsage;
}



/** Usage information for a single API within a DetailedAppUsage */
export interface DetailedAppUsageItem {
  /** Total resource consumed by this API (in microcents) */
  cost: number;
  /** Number of times the API was called */
  count: number;
  /** Units of measurement (e.g. tokens for AI calls, bytes for FS operations) */
  units: number;
}

/**
 * Detailed resource usage statistics for a specific application.
 * A dictionary keyed by API name (e.g. "ai:chat", "fs:write") where each
 * value is a DetailedAppUsageItem with cost, count, and units.
 * Resources in Puter are measured in microcents ($0.01 = 1,000,000 microcents).
 */
export type DetailedAppUsage = Record<string, DetailedAppUsageItem>;

// ─── Puter.js Sign-In Types ───

/** Result from a sign-in operation */
export interface SignInResult {
  /** Whether the sign-in was successful */
  success: boolean;
  /** The authentication token */
  token: string;
  /** The unique identifier of the application */
  app_uid: string;
  /** The username of the user who signed in */
  username: string;
  /** Error message if sign-in failed */
  error?: string;
  /** Additional message about the sign-in operation */
  msg?: string;
}

// ─── Puter.js Speech-to-Text Types ───

/** Result from speech-to-text transcription via puter.ai.speech2txt() */
export interface Speech2TxtResult {
  /** The transcribed text from the audio */
  text: string;
  /** The detected or specified language of the audio */
  language: string;
  /** Optional array of segment objects containing detailed transcription info */
  segments?: Array<Record<string, unknown>>;
}

// ─── Puter.js Subdomain Types ───

/** Details about a Puter subdomain */
export interface Subdomain {
  /** The unique identifier of the subdomain */
  uid: string;
  /** The name of the subdomain (e.g. "example" in example.puter.site) */
  subdomain: string;
  /** The root directory of the subdomain as an FSItem */
  root_dir: FSItem;
}

// ─── Puter.js KV Store Types ───

/** A key-value pair from puter.kv operations */
export interface KVPair {
  /** The key name */
  key: string;
  /** The value associated with the key. Can be of any type. */
  value: unknown;
}

/** Paginated results from puter.kv.list() */
export interface KVListPage {
  /** Array of key names (when returnValues is false) or KVPair objects (when returnValues is true) */
  items: string[] | KVPair[];
  /** Pagination cursor to fetch the next page. Present only when more results exist. */
  cursor?: string;
}

// ─── Puter.js User Types ───

/** The User object containing Puter user details */
export interface PuterUser {
  /** The unique identifier of the user */
  uuid: string;
  /** The username of the user */
  username: string;
  /** Whether the user's email address has been confirmed */
  email_confirmed: boolean;
  /** The user's free storage amount */
  actual_free_storage: number;
  /** The current active app */
  app_name: string;
  /** Whether the user's account is temporary */
  is_temp: boolean;
  /** The user's last active timestamp */
  last_activity_ts: number;
  /** The amount of paid storage */
  paid_storage: number;
  /** The user's referral code */
  referral_code: string;
  /** Whether the user's account needs email confirmation */
  requires_email_confirmation: boolean;
  /** Whether the user is subscribed */
  subscribed: boolean;
}

// ─── Puter.js Worker Types ───

/** Result from deploying a Puter worker */
export interface WorkerDeployment {
  /** Whether the worker deployment was successful */
  success: boolean;
  /** The URL of the deployed worker */
  url: string;
  /** Any errors that occurred during deployment */
  errors: string[];
}

/** Information about a Puter worker */
export interface WorkerInfo {
  /** The name of the worker */
  name: string;
  /** The URL of the worker */
  url: string;
  /** The file path of the worker source code */
  file_path: string;
  /** The unique identifier of the worker file */
  file_uid: string;
  /** When the worker was created */
  created_at: string;
}

// ─── Task Budget Types ───

/**
 * An advisory token budget for a multi-turn agentic loop.
 * The model is told about this budget so it can self-regulate and finish gracefully
 * as the budget is consumed. This is the Puter.js equivalent of Anthropic's
 * `output_config.task_budget` feature.
 *
 * Usage:
 * ```typescript
 * const budget: TaskBudget = { total: 64000, remaining: 64000 };
 * ```
 *
 * After each turn in the loop, decrement `remaining` by the estimated token spend.
 * Pass the updated `remaining` when carrying the budget across context compaction.
 */
export interface TaskBudget {
  /** Total advisory token budget for the agentic loop */
  total: number;
  /**
   * Remaining tokens in the budget. Defaults to `total` when omitted.
   * Pass the updated value when carrying a budget across context compaction
   * so the countdown continues from where it left off.
   */
  remaining?: number;
}

/**
 * Tracks token spend across a multi-turn agentic loop.
 * Manages the budget, estimates tokens consumed per turn, and injects
 * budget guidance into system prompts so the model can self-regulate.
 */
export interface TaskBudgetTracker {
  /** The current budget state */
  budget: TaskBudget;
  /**
   * Record token spend from a single API turn.
   * Accounts for both generated output tokens and tool result tokens.
   */
  recordTurn(outputTokens: number, toolResultTokens?: number): void;
  /**
   * Get the remaining budget for this agentic loop.
   * Returns 0 if depleted.
   */
  remaining(): number;
  /**
   * Whether the budget has been consumed (remaining <= 0).
   */
  isDepleted(): boolean;
  /**
   * Percentage of budget used (0-100).
   */
  percentUsed(): number;
  /**
   * Build a budget guidance system prompt for the current state.
   * Informs the model about its remaining budget so it can self-regulate.
   */
  buildGuidance(): string | undefined;
}

// ─── Puter.js Response Analysis / Stop Reason Types ───

/**
 * Stop reason for Puter AI responses — similar to Anthropic's stop_reason field
 * but inferred from Puter's available response properties.
 *
 * - end_turn: Natural completion (content received, no tool calls)
 * - tool_use: Model requested tool execution
 * - max_tokens: Response appears truncated (inferred from content length vs requested tokens)
 * - empty: Response had no content
 * - error: An error occurred during generation
 */
export type PuterStopReason = 'end_turn' | 'tool_use' | 'max_tokens' | 'empty' | 'error';

/**
 * Reasoning effort display mode — controls whether thinking/reasoning indicators
 * are shown in the UI.
 * - 'show': Display reasoning indicators and effort level
 * - 'hide': Hide all reasoning-related UI elements
 * Analogous to Anthropic's `display: "summarized" | "omitted"` for thinking.
 */
export type ReasoningDisplayMode = 'show' | 'hide';

/**
 * Information about what reasoning effort was used and whether thinking was active.
 * Analogous to Anthropic's extended thinking metadata -
 * Puter's `reasoning_effort` parameter replaces explicit thinking blocks
 * with a simpler effort-level control.
 */
export interface ReasoningInfo {
  /** The reasoning effort level that was requested */
  effort: import('@/types/models').ReasoningEffort;
  /** Whether reasoning/thinking was active (effort is not 'none') */
  isReasoning: boolean;
  /** Estimated tokens used for reasoning (~4x chars / 4 for a rough 4:1 thinking-to-output ratio typical of reasoning models) */
  estimatedThinkingTokens: number;
  /** Whether tool calls were interleaved with reasoning (like Anthropic's interleaved thinking) */
  hadInterleavedTools: boolean;
}

/**
 * Analysis of an AI response providing context similar to Anthropic's stop_reason system.
 * Since Puter.js doesn't expose a raw stop_reason field, this is inferred from
 * the response shape, content presence, tool calls, and token limits.
 */
export interface ResponseAnalysis {
  /** Why the model stopped generating */
  stopReason: PuterStopReason;
  /** The text content of the response */
  content: string;
  /** Tool calls in the response (if any) */
  toolCalls?: ChatToolCall[];
  /** Estimated output tokens (chars / 4) */
  estimatedTokens: number;
  /** Whether the response appears to be truncated (content very short vs requested max_tokens) */
  isTruncated: boolean;
  /** Whether the response was empty (no content, no tool calls) */
  isEmpty: boolean;
  /** Whether a follow-up continuation should be attempted */
  shouldContinue: boolean;
  /** Suggested max_tokens for a continuation request */
  suggestedMaxTokens?: number;
  /** Original error if stop reason is 'error' */
  error?: string;
  /**
   * Reasoning info for this response — what effort was used, whether thinking was active.
   * Only present when reasoningEffort was explicitly set in the request.
   * Analogous to Anthropic's extended thinking metadata.
   */
  reasoningInfo?: ReasoningInfo;
}

/** Callback fired when a response is fully received and analyzed */
export type OnStopReasonCallback = (analysis: ResponseAnalysis) => void;

// ─── Code Execution Types ───

/** Result from executing code in the sandbox */
export interface CodeExecutionResult {
  /** Whether execution succeeded */
  success: boolean;
  /** The stdout/output from execution */
  output: string;
  /** Error message if execution failed */
  error?: string;
  /** Duration of execution in ms */
  durationMs: number;
  /** Lines of output captured */
  lineCount: number;
}

/** Status of a code execution run */
export type ExecutionStatus = 'idle' | 'running' | 'completed' | 'error';

/** Languages supported for code execution */
export type ExecutableLanguage = 'javascript' | 'js' | 'typescript' | 'ts' | 'python' | 'py' | 'html';

/** Config for a code execution request */
export interface ExecutionRequest {
  code: string;
  language: ExecutableLanguage;
  /** Optional filename for context */
  filename?: string;
  /** Abort signal for cancellation */
  signal?: AbortSignal;
}

/** A single execution log entry */
export interface ExecutionLogEntry {
  type: 'log' | 'info' | 'warn' | 'error' | 'result' | 'system';
  text: string;
  timestamp: number;
}

// ─── Remote Agent Session Types ───

/** Transport protocol for remote agent connections */
export type RemoteTransportType = 'websocket' | 'ssh';

/** Connection status of a remote session */
export type RemoteSessionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

/** Configuration for a remote agent host */
export interface RemoteHostConfig {
  id: string;
  name: string;
  transport: RemoteTransportType;
  /** WebSocket URL (e.g., "wss://agent.example.com/repl") */
  wsUrl?: string;
  /** SSH host (e.g., "192.168.1.100" or "user@host") */
  sshHost?: string;
  /** SSH port (default: 22) */
  sshPort?: number;
  /** SSH private key path or content */
  sshKey?: string;
  /** SSH password (less secure than key auth) */
  sshPassword?: string;
  /** Remote working directory for commands */
  remoteDir?: string;
  /** Optional label/description */
  description?: string;
  /** When this config was last used */
  lastUsed?: number;
}

/** A session connected to a remote agent */
export interface RemoteSession {
  id: string;
  config: RemoteHostConfig;
  status: RemoteSessionStatus;
  connectedAt?: number;
  disconnectedAt?: number;
  error?: string;
  /** Running commands / executed actions in this session */
  history: RemoteAction[];
  /** Metadata about the remote environment (OS, platform, etc.) */
  remoteInfo?: {
    platform?: string;
    hostname?: string;
    version?: string;
    uptime?: number;
  };
}

/** A single action executed in a remote session */
export interface RemoteAction {
  id: string;
  type: 'command' | 'code_execution' | 'file_read' | 'file_write' | 'tool_call';
  input: string;
  output: string;
  success: boolean;
  error?: string;
  durationMs: number;
  timestamp: number;
}

/** Message relayed between local and remote agents */
export interface RemoteAgentMessage {
  id: string;
  from: 'local' | 'remote';
  type: 'prompt' | 'result' | 'status' | 'error' | 'tool_call' | 'tool_result';
  content: string;
  metadata?: Record<string, unknown>;
  timestamp: number;
}

// ─── Structured Output / Schema Enforcement Types ───

/** The output mode determines which structured schema is active */
export type OutputMode = 'default' | 'tools' | 'plan' | 'compact' | 'memory';

/** A JSON Schema definition for structured AI output */
export interface OutputSchema {
  /** Unique identifier for this schema */
  name: string;
  /** Human-readable description of what this schema enforces */
  description: string;
  /** The target output mode this schema applies to */
  mode: OutputMode;
  /** JSON Schema definition the AI's response must conform to */
  schema: Record<string, unknown>;
  /** Example of a valid response conforming to this schema */
  example: string;
  /** System prompt snippet to inject telling the AI to use this schema */
  instructionPrompt: string;
}

/** Result from parsing and validating an AI response against a schema */
export interface ParsedOutput<T = unknown> {
  /** Whether parsing succeeded */
  success: boolean;
  /** The parsed structured data */
  data?: T;
  /** The raw original text */
  raw: string;
  /** Error message if parsing failed */
  error?: string;
  /** Whether a retry should be attempted */
  shouldRetry: boolean;
}

/**
 * Configuration for constraining an AI response to a specific JSON Schema.
 * Puter.js equivalent of Anthropic's `output_config.format`.
 * Since Puter doesn't natively support server-side schema enforcement,
 * this is implemented via prompt injection + client-side parsing.
 */
export interface OutputFormatConfig {
  /** The JSON Schema to enforce */
  schema: Record<string, unknown>;
  /**
   * Whether to transform the schema before sending.
   * When true, automatically:
   * - Adds `additionalProperties: false` to all object schemas
   * - Removes unsupported JSON Schema features (regex patterns with lookaheads, etc.)
   * - Validates schema complexity limits
   * Default: true
   */
  transform?: boolean;
  /**
   * A human-readable name/description of the expected output.
   * Used in the system prompt to help the AI understand the format.
   */
  description?: string;
}

// ─── Query Compaction / Context Management Types ───

/** Configuration for the auto-compaction system */
export interface CompactionConfig {
  /** Token threshold above which compaction triggers (default: 60000) */
  tokenThreshold: number;
  /** Number of recent message pairs to keep at full resolution (default: 3) */
  keepRecentPairs: number;
  /** Whether to persist compactions across session reloads */
  persist: boolean;
}

/** A compacted range of messages replaced by a summary */
export interface CompactedRange {
  /** Timestamp of the oldest message in the range */
  fromTimestamp: number;
  /** Timestamp of the newest message in the range */
  toTimestamp: number;
  /** Number of messages that were compacted */
  messageCount: number;
  /** The AI-generated summary of this range */
  summary: string;
  /** Key topics extracted from the range */
  topics: string[];
  /** Key decisions or code changes made in this range */
  keyPoints: string[];
  /** When the compaction was created */
  compactedAt: number;
}

/** Default compaction configuration */
export const DEFAULT_COMPACTION_CONFIG: CompactionConfig = {
  tokenThreshold: 60000,
  keepRecentPairs: 4,
  persist: true,
};

// ─── REPL Types ───

/** Supported REPL languages */
export type ReplLanguage = 'javascript' | 'js' | 'python' | 'py';

/** State of the REPL session */
export interface ReplState {
  language: ReplLanguage;
  /** Whether the REPL is initialized */
  initialized: boolean;
  /** Variables defined in the REPL session (for display) */
  variables: string[];
  /** Number of executed statements */
  executionCount: number;
}

// ─── Skills System Types (Retrai Pro) ───

/** A registered skill loaded from public/skills/SKILLS_INDEX.json */
export interface Skill {
  id: string;
  name: string;
  description: string;
  file: string;
  triggers: string[];
}

/** Context returned by the skill loader for injection into the system prompt */
export interface SkillContext {
  skills: Skill[];
  context: string;
}

// ─── Agentic Chat UI Types (Retrai Pro) ───

/** Status of a single tool call in the agentic chat UI */
export type ToolStatus = 'running' | 'done' | 'error';

/** A single tool invocation rendered as a card in the agentic chat */
export interface ToolCall {
  id: string;
  name: string;
  input: string;
  output?: string;
  status: ToolStatus;
}

/** A grouped set of tool calls under one collapsible label */
export interface AgentStep {
  id: string;
  label: string;
  tools: ToolCall[];
  collapsed: boolean;
}

import type { DiffArtifact } from '@/types/artifact';
import type { ReasoningPipeline } from '@/types/reasoning';
import type { RouteResult } from '@/types/models';

/** A segment of a rendered assistant message — text, tool step, diff, or narrative */
export type AgentSegment =
  | { type: 'text'; content: string }
  | { type: 'step'; step: AgentStep }
  | { type: 'diff'; diff: DiffArtifact }
  | { type: 'narrative'; content: string };

/** An assistant message composed of interleaved text and tool step segments */
export interface AgenticMessage {
  id: string;
  role: 'assistant';
  segments: AgentSegment[];
  streaming: boolean;
}

// ─── Citations / Document Block Types ───

/**
 * Document source types for citations.
 * Analogous to Anthropic's document source types:
 * - text: inline plain text content
 * - base64: base64-encoded binary data (e.g. PDF)
 * - url: publicly accessible URL
 * - file: reference to a Puter FS file or uploaded file
 */
export type DocumentSourceType = 'text' | 'base64' | 'url' | 'file';

/**
 * Source for a document content block.
 * Puter.js equivalent of Anthropic's document source block.
 */
export interface DocumentSource {
  type: DocumentSourceType;
  /** The actual content (text, base64 data, URL, or file ID) */
  data: string;
  /** MIME type indicator (e.g. 'text/plain', 'application/pdf') */
  media_type?: string;
}

/**
 * Configuration for citations on a document block.
 * Currently only supports enable/disable. The actual citation
 * parsing is done client-side via prompt injection.
 */
export interface CitationsConfig {
  enabled: boolean;
}

/**
 * A document content block that can be cited from.
 * Puter.js equivalent of Anthropic's document content block.
 * Contains source material that the AI can reference in its response.
 */
export interface DocumentBlock {
  type: 'document';
  /** The document source (text content, URL, file reference, etc.) */
  source: DocumentSource;
  /** Optional title shown to the AI for reference */
  title?: string;
  /** Optional context/metadata not used for citation */
  context?: string;
  /** Whether citations are enabled for this document */
  citations?: CitationsConfig;
  /** A unique identifier for referencing this document in citation parsing */
  id?: string;
}

/**
 * Citation location types — analogous to Anthropic's citation location types.
 * - char_location: character index range (0-indexed, exclusive end) — for plain text
 * - page_location: page number range (1-indexed, exclusive end) — for PDFs
 * - content_block_location: content block index range (0-indexed, exclusive end) — for custom content
 */
export type CitationType = 'char_location' | 'page_location' | 'content_block_location';

/**
 * A single citation referencing a specific location in a source document.
 * Puter.js equivalent of Anthropic's citation objects in responses.
 * Since Puter doesn't natively return citations, these are parsed from
 * the AI's response when using the citation system prompt.
 */
export interface Citation {
  /** The type of citation location */
  type: CitationType;
  /** The exact text being cited */
  cited_text: string;
  /** 0-indexed index into the list of all documents in the request */
  document_index: number;
  /** The title of the source document */
  document_title?: string;
  /** Character start index (0-indexed, for char_location) */
  start_char_index?: number;
  /** Character end index (exclusive, for char_location) */
  end_char_index?: number;
  /** Page number start (1-indexed, for page_location) */
  start_page_number?: number;
  /** Page number end (exclusive, for page_location) */
  end_page_number?: number;
  /** Block index start (0-indexed, for content_block_location) */
  start_block_index?: number;
  /** Block index end (exclusive, for content_block_location) */
  end_block_index?: number;
}

/**
 * A content block in the response that may contain citations.
 * Puter.js equivalent of Anthropic's text blocks with citations array.
 * Multiple text+citation pairs can be interleaved in a single response.
 */
export interface CitedContentBlock {
  type: 'text';
  text: string;
  /** Citations supporting this text block (optional) */
  citations?: Citation[];
}

// ─── Batch Processing Types ───
// Puter.js equivalent of Anthropic's Message Batches API.
// Since Puter.js doesn't have a native batch API, batches are processed
// client-side with concurrent execution and a configurable concurrency limit.

/**
 * Status of a message batch.
 * Analogous to Anthropic's processing_status field:
 * - in_progress: Batch is currently being processed
 * - ended: All requests have completed (success, error, canceled, or expired)
 * - canceling: User requested cancellation, waiting for in-flight requests to finish
 */
export type BatchProcessingStatus = 'in_progress' | 'ended' | 'canceling';

/**
 * Result type for an individual batch request.
 * Analogous to Anthropic's result types:
 * - succeeded: Request completed successfully with a message
 * - errored: Request failed with an error (not billed)
 * - canceled: Request was canceled before processing (not billed)
 * - expired: Request expired before processing (not billed)
 */
export type BatchResultType = 'succeeded' | 'errored' | 'canceled' | 'expired';

/**
 * An individual request within a message batch.
 * Puter.js equivalent of Anthropic's batch request with custom_id + params.
 */
export interface BatchRequest {
  /** Unique identifier for this request (max 64 chars, alphanumeric + hyphens + underscores) */
  custom_id: string;
  /** Messages API parameters for this request */
  params: {
    model?: string;
    max_tokens?: number;
    temperature?: number;
    messages: Array<{ role: string; content: string }>;
    system?: string | Array<{ type: string; text: string }>;
    reasoning_effort?: string;
    webSearch?: boolean;
  };
}

/**
 * Result of a single batch request after processing.
 * Puter.js equivalent of Anthropic's individual batch result.
 */
export interface BatchResult {
  /** The custom_id from the original request */
  custom_id: string;
  /** The result containing type and either a message or error */
  result: {
    type: BatchResultType;
    /** The message content (present when type is 'succeeded') */
    message?: string;
    /** Error information (present when type is 'errored') */
    error?: {
      type: string;
      message: string;
    };
  };
  /** When this request was processed */
  processedAt: number;
}

/**
 * A message batch containing multiple requests for asynchronous processing.
 * Puter.js equivalent of Anthropic's MessageBatch object.
 * Since Puter.js processes batches client-side, the lifecycle is managed in-memory
 * with status updates as requests are dispatched and completed.
 */
export interface MessageBatch {
  /** Unique batch identifier */
  id: string;
  /** Object type discriminator — always 'message_batch' */
  type: 'message_batch';
  /** Human-readable label for this batch */
  label?: string;
  /** Current processing status */
  processing_status: BatchProcessingStatus;
  /** Count of requests by their current state */
  request_counts: {
    processing: number;
    succeeded: number;
    errored: number;
    canceled: number;
    expired: number;
  };
  /** ISO timestamp when processing ended (null if still in progress) */
  ended_at: string | null;
  /** ISO timestamp when created */
  created_at: string;
  /** ISO timestamp when the batch expires (24 hours from creation) */
  expires_at: string;
  /** ISO timestamp when cancellation was initiated (null if not canceled) */
  cancel_initiated_at: string | null;
  /** Array of results (populated when processing_status is 'ended') */
  results: BatchResult[];
  /** Maximum number of concurrent requests for this batch */
  concurrency?: number;
  /** Whether expired results should be retried (auto-retry expired requests) */
  retry_expired?: boolean;
}

/**
 * Configuration for submitting a message batch.
 */
export interface BatchSubmitConfig {
  /** The requests to include in the batch */
  requests: BatchRequest[];
  /** Human-readable label for the batch */
  label?: string;
  /** Maximum concurrent requests (default: 5) */
  concurrency?: number;
  /** Whether to auto-retry expired requests (default: false) */
  retry_expired?: boolean;
}

/**
 * Callbacks for batch processing lifecycle events.
 */
export interface BatchCallbacks {
  /** Called when a single request in the batch completes successfully */
  onRequestComplete?: (result: BatchResult) => void;
  /** Called when a single request in the batch fails */
  onRequestError?: (customId: string, error: string) => void;
  /** Called when the entire batch completes */
  onBatchComplete?: (batch: MessageBatch) => void;
  /** Called when the progress updates (counts of succeeded/errored/etc) */
  onProgress?: (counts: MessageBatch['request_counts']) => void;
}

// ─── Search Results Types ───
// Puter.js equivalent of Anthropic's search_result content blocks.
// Since Puter.js doesn't natively support search_result blocks,
// search results are injected as formatted system context with
// citation instructions, and citations are parsed from the response.

/**
 * A content block within a search result.
 * Must be a text block with the actual content.
 */
export interface SearchResultContentBlock {
  type: 'text';
  text: string;
}

/**
 * A search result block that the AI can cite from.
 * Puter.js equivalent of Anthropic's search_result content block.
 * Provides source URL, title, and content for RAG applications.
 */
export interface SearchResultBlock {
  type: 'search_result';
  /** The source URL or identifier for the content */
  source: string;
  /** A descriptive title for the search result */
  title: string;
  /** Array of text blocks containing the actual content */
  content: SearchResultContentBlock[];
  /** Citation configuration */
  citations?: {
    enabled: boolean;
  };
  /** Cache control settings */
  cache_control?: {
    type: 'ephemeral';
  };
}

/**
 * A citation referencing a search result location.
 * Puter.js equivalent of Anthropic's search_result_location citation type.
 * Parsed from the AI response when using the search results system prompt.
 */
export interface SearchResultCitation {
  /** Always 'search_result_location' */
  type: 'search_result_location';
  /** The exact text being cited (concatenated from cited blocks) */
  cited_text: string;
  /** The source URL from the original search result */
  source: string;
  /** The title from the original search result */
  title: string | null;
  /** 0-based index of the cited search result among all search_result blocks */
  search_result_index: number;
  /** 0-based index of the first cited block in the content array */
  start_block_index: number;
  /** Exclusive end index of the cited block range */
  end_block_index: number;
}

/**
 * Configuration for injecting search results into an AI request.
 */
export interface SearchResultsConfig {
  /** Array of search result blocks to inject */
  results: SearchResultBlock[];
  /** Whether citations are enabled for these results (default: true) */
  citations?: boolean;
}

// ─── Notebook Types ───

/** A single cell in a notebook */
export interface NotebookCell {
  id: string;
  type: 'code' | 'markdown';
  content: string;
  language: ReplLanguage;
  output?: string;
  error?: string;
  status: 'idle' | 'running' | 'completed' | 'error';
  /** Execution count (auto-incrementing) */
  executionCount?: number;
  /** Duration of last execution in ms */
  durationMs?: number;
}

/** A notebook containing multiple cells */
export interface Notebook {
  id: string;
  title: string;
  cells: NotebookCell[];
  createdAt: number;
  updatedAt: number;
  sessionId?: string;
}
