/**
 * aiService.ts — Puter AI chat wrapper
 *
 * Single wrapper around puter.ai.chat().
 * - Streaming support with non-streaming fallback
 * - Robust error handling with categorization (learned from QueryEngine patterns)
 * - Retry logic with exponential backoff
 * - Response assembly
 */

import { getPuter } from './puter';
import { fsReadTextUserFile, fsReadUserFile, fsWriteUserFile } from './storageService';
import type { ChatResponse, PuterStopReason, ResponseAnalysis, OnStopReasonCallback, ReasoningInfo, TaskBudget, OutputFormatConfig } from '@/types';
import type { ReasoningEffort } from '@/types/models';

export interface AIChatOptions {
  model?: string;
  max_tokens?: number;
  temperature?: number;
  signal?: AbortSignal | null;
  onChunk?: (chunk: string, full: string) => void;
  onDone?: (response: string) => void;
  onError?: (err: Error) => void;
  /** Maximum number of retry attempts (default: 2) */
  maxRetries?: number;
  /** Timeout per request in ms (default: 60000) */
  timeoutMs?: number;
  /** Called with URL citations found in the response, before the chat completes */
  onSources?: (sources: Array<{ url: string; title?: string }>) => void;
  /** Enable Puter web search for up-to-date results.
   * Passed as `tools: [{ type: 'web_search' }]` (OpenAI-style built-in tool). */
  webSearch?: boolean;
  /** Enable latest news context when using web search */
  latestNews?: boolean;
  /**
   * Reasoning effort for AI thinking depth.
   * Maps to Puter's reasoning_effort parameter (none | low | medium | high | xhigh).
   * Models that don't support reasoning simply ignore this parameter.
   */
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high' | 'xhigh';
  /**
   * Called when the response is fully received and analyzed.
   * Provides a ResponseAnalysis similar to Anthropic's stop_reason field.
   * Since Puter.js doesn't expose a raw stop_reason, this is inferred
   * from the response shape (content length, tool_calls presence, etc.).
   */
  onStopReason?: OnStopReasonCallback;
  /**
   * Enable automatic continuation for empty or truncated responses.
   * When true and the response appears empty/truncated, a follow-up request
   * is automatically made with a continuation prompt.
   * Default: false
   */
  autoContinue?: boolean;
  /**
   * Maximum number of continuation attempts for empty/truncated responses.
   * Default: 1 (to avoid infinite loops)
   */
  maxContinuations?: number;

  /**
   * Advisory task token budget for a multi-turn agentic loop.
   * The model is told about this budget so it can self-regulate (via system prompt injection).
   * Client-side only — Puter.js doesn't natively support server-side budget tracking.
   * Analogous to Anthropic's `output_config.task_budget`.
   */
  taskBudget?: TaskBudget;

  /**
   * Constrain the AI's response to a specific JSON Schema.
   * Puter.js equivalent of Anthropic's `output_config.format`.
   * Since Puter doesn't natively support server-side schema enforcement,
   * this is implemented via prompt injection + client-side parsing.
   * The schema is injected into the system prompt and the response
   * is parsed/validated against it after generation.
   */
  outputFormat?: OutputFormatConfig;

  /**
   * Document content blocks for citation-aware AI responses.
   * Puter.js equivalent of Anthropic's document content blocks in the Citations API.
   * Documents are injected as system context with citation instructions.
   * The AI response is then parsed for <citation> tags to extract structured citations.
   *
   * @example
   * const sources = await buildDocumentSources(attachments);
   * const citationPrompt = buildCitationsSystemPrompt(sources);
   * // Then pass citationPrompt as a system message
   */
  documentSources?: import('@/services/citationService').DocumentSourceEntry[];

  /**
   * Search result blocks for RAG with natural citations.
   * Puter.js equivalent of Anthropic's search_result content blocks.
   * Search results are injected as system context with citation instructions,
   * and citations are parsed from the response.
   *
   * @example
   * const config = buildSearchResultBlocksFromSearchResults(serpResults);
   * const prompt = buildSearchResultsSystemPrompt(config);
   * // Then inject prompt as a system message
   */
  searchResults?: import('@/types').SearchResultsConfig;
}



// ─── Error Categorization (from QueryEngine patterns) ───
export type RetraiErrorCategory =
  | 'rate_limit'
  | 'network'
  | 'auth'
  | 'timeout'
  | 'context_length'
  | 'unknown';

export function normalizePuterError(err: any): any {
  const msg = (err?.message || String(err || '')).toLowerCase();
  if (msg.includes('insufficient_funds') || msg.includes('insufficient funds') || msg.includes('402')) {
    const e = new Error("You've used this month's credits. See Billing to upgrade.");
    (e as any).code = 'insufficient_funds';
    return e;
  }
  return err;
}

export function categorizeError(err: unknown): RetraiErrorCategory {
  const msg = String((err as Error)?.message || err || '').toLowerCase();
  const status = (err as { status?: number })?.status;
  const code = (err as { code?: string })?.code;

  if (status === 429 || msg.includes('rate limit') || msg.includes('too many requests')) {
    return 'rate_limit';
  }
  if (status === 401 || status === 403 || msg.includes('unauthorized') || msg.includes('api key') || msg.includes('token_missing') || msg.includes('missing authentication token')) {
    return 'auth';
  }
  if (msg.includes('timeout') || msg === 'timeout' || code === 'ETIMEDOUT' || code === 'ECONNABORTED') {
    return 'timeout';
  }
  if (msg.includes('context') && (msg.includes('length') || msg.includes('limit') || msg.includes('too long'))) {
    return 'context_length';
  }
  if (msg.includes('network') || msg.includes('fetch') || msg.includes('econnrefused') ||
      msg.includes('enotfound') || code === 'ENOTFOUND' || code === 'ECONNREFUSED') {
    return 'network';
  }
  return 'unknown';
}

/** Get a user-friendly error message for the given error category */
export function getErrorUserMessage(err: unknown): string {
  const category = categorizeError(err);
  switch (category) {
    case 'rate_limit':
      return 'Rate limited. Please wait a moment and try again.';
    case 'auth':
      return 'Authentication error. Please check your Puter account.';
    case 'timeout':
      return 'Request timed out. Try a shorter message or try again.';
    case 'context_length':
      return 'Message is too long. Try starting a new conversation.';
    case 'network':
      return 'Network error. Check your internet connection.';
    default:
      return 'AI request failed. Please try again.';
  }
}

/**
 * Normalize messages for Puter API compatibility.
 * Puter's API only accepts roles "user" and "assistant", not "system".
 * Converts system-role messages to user-role messages with a clear label prefix.
 * Also guards against missing/null content to prevent Puter's
 * "each message must have a 'content' property" error.
 */
export function normalizePuterMessages(
  messages: Array<{ role: string; content: unknown }>
): Array<{ role: string; content: unknown }> {
  return messages.map((m) => {
    if (m.role === 'system') {
      return {
        role: 'user',
        content: `[System instruction]\n${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}`,
      };
    }
    // Guard: ensure content is never null/undefined or empty — Puter's API rejects such messages
    if (m.content == null || (typeof m.content === 'string' && !m.content.trim()) || (Array.isArray(m.content) && m.content.length === 0)) {
      return {
        role: m.role as 'user' | 'assistant',
        content: '[empty message]',
      };
    }
    return m;
  });
}

// ─── Auto-Summarize (smart context windowing) ───

/**
 * Auto-summarize messages to stay within AI token limits (~8192 tokens / ~32K chars).
 * Strategy: keep system messages + last N exchanges intact, compress older messages
 * into a compact local summary. This avoids hard truncation and preserves all
 * semantic information without needing extra API calls.
 */
function autoSummarizeMessages(
  messages: Array<{ role: string; content: unknown }>,
  maxTotalChars: number = 20000
): Array<{ role: string; content: unknown }> {
  const total = messages.reduce((sum, m) => {
    const c = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
    return sum + c.length + 40;
  }, 0);

  if (total <= maxTotalChars) return messages;

  // Split: system messages (always keep intact)
  const systemMessages = messages.filter(m => m.role === 'system');
  const nonSystem = messages.filter(m => m.role !== 'system');

  // Keep last 4 exchanges (8 messages: user+assistant pairs) intact
  const keepCount = Math.min(8, nonSystem.length);
  const recent = nonSystem.slice(-keepCount);
  const old = nonSystem.slice(0, -keepCount);

  if (old.length === 0) {
    // Even recent messages are too long — just keep last 4
    return [...systemMessages, ...nonSystem.slice(-4)];
  }

  // Build compact summary from old messages (locally, no extra API call)
  const summaryParts = old.map(m => {
    const c = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
    const text = c.replace(/```[\s\S]*?```/g, '[code block]').replace(/\n+/g, ' ').trim();
    const prefix = m.role === 'user' ? 'User' : 'Assistant';
    return `${prefix}: ${text.slice(0, 200)}${text.length > 200 ? '…' : ''}`;
  });

  const summaryContent = `[Earlier conversation (${old.length} messages compressed): ${summaryParts.join(' | ')}]`;

  const compressed = [
    ...systemMessages,
    { role: 'user' as const, content: summaryContent },
    ...recent,
  ];

  // If still too long, reduce recent window further
  const newTotal = compressed.reduce((sum, m) => {
    const c = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
    return sum + c.length;
  }, 0);

  if (newTotal > maxTotalChars && keepCount > 2) {
    return [...systemMessages, { role: 'user' as const, content: summaryContent }, ...nonSystem.slice(-4)];
  }
  
  // Last resort: aggressively truncate by keeping only system + last 2 exchanges
  if (newTotal > maxTotalChars) {
    return [...systemMessages, { role: 'user' as const, content: summaryContent }, ...nonSystem.slice(-2)];
  }

  return compressed;
}

// ─── Model Fallbacks ───
// When a model returns "not found" or "unavailable", try these alternative
// model strings in order before giving up. This handles cases where Puter's
// API has renamed, deprecated, or temporarily removed a model.
const MODEL_FALLBACKS: Record<string, string[]> = {
  // deepseek/deepseek-v4-flash: try without provider prefix as fallback
  'deepseek/deepseek-v4-flash': ['deepseek-v4-flash', 'deepseek-chat-v3-0324'],
  // Add fallbacks for other commonly used models
  'anthropic/claude-haiku-4-5': ['claude-haiku-4-5-20251001'],
  'meta-llama/llama-4-scout': ['llama-4-scout'],
};

/**
 * Check if an error message indicates a model-not-found or model-unavailable condition.
 * These errors are non-retryable with the same model, but may succeed with a fallback model.
 */
function isModelNotFoundError(err: unknown): boolean {
  const msg = String((err as Error)?.message || err || '').toLowerCase();
  return msg.includes('not found') ||
    msg.includes('unavailable') ||
    msg.includes('model not found') ||
    msg.includes('model unavailable') ||
    msg.includes('model does not exist') ||
    msg.includes('unknown model') ||
    msg.includes('model is not supported') ||
    msg.includes('model is not available') ||
    msg.includes('model has been deprecated') ||
    msg.includes('no such model');
}

/**
 * Get the next fallback model string in the fallback chain.
 * Returns undefined if no fallback is configured for the given model.
 */
function getModelFallback(model: string | undefined, attemptedFallbacks: Set<string>): string | undefined {
  if (!model) return undefined;
  const fallbacks = MODEL_FALLBACKS[model];
  if (!fallbacks) return undefined;
  for (const fb of fallbacks) {
    if (!attemptedFallbacks.has(fb)) {
      return fb;
    }
  }
  return undefined;
}

// ─── Retry Logic (exponential backoff, from QueryEngine patterns) ───
const RETRYABLE_CATEGORIES: RetraiErrorCategory[] = ['rate_limit', 'network', 'timeout'];

function shouldRetry(err: unknown, attempt: number, maxRetries: number): boolean {
  if (attempt >= maxRetries) return false;
  const category = categorizeError(err);
  return RETRYABLE_CATEGORIES.includes(category);
}

function getRetryDelay(attempt: number, err: unknown): number {
  const base = categorizeError(err) === 'rate_limit' ? 5000 : 1000;
  // Exponential backoff with jitter
  return base * Math.pow(2, attempt) + Math.random() * 500;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Keys whose values may hold real web-search source links */
const SOURCE_LINK_KEYS = new Set([
  'annotations', 'sources', 'citations', 'url_citation',
  'search_results', 'searchResults', 'results', 'links', 'references', 'web_search',
]);

/**
 * Pull real source links out of a Puter response chunk.
 * Web search citations can arrive in several shapes (top-level `sources`,
 * `annotations` with `url_citation`, nested inside `message`, etc.), so this
 * walks the object and collects any url found under a source-like key,
 * or on an object that also carries a title / url_citation type.
 * Returns de-duplicated links in first-seen order.
 */
export function extractSourceLinks(source: unknown): Array<{ url: string; title?: string }> {
  const found: Array<{ url: string; title?: string }> = [];
  const seen = new Set<string>();
  const add = (url: unknown, title: unknown) => {
    if (typeof url !== 'string' || !url.trim()) return;
    const cleanUrl = url.trim();
    if (seen.has(cleanUrl)) return;
    seen.add(cleanUrl);
    found.push({
      url: cleanUrl,
      title: typeof title === 'string' && title.trim() ? title.trim() : undefined,
    });
  };
  const visit = (value: unknown, keyHint: string, depth: number) => {
    if (value == null || depth > 6) return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item, keyHint, depth + 1);
      return;
    }
    if (typeof value !== 'object') return;
    const rec = value as Record<string, unknown>;
    const citation = rec.url_citation as Record<string, unknown> | undefined;
    if (citation && typeof citation === 'object') {
      add(citation.url, citation.title);
    }
    const title = typeof rec.title === 'string' ? rec.title : undefined;
    if (SOURCE_LINK_KEYS.has(keyHint) || title || rec.type === 'url_citation') {
      add(rec.url, title);
    }
    for (const [key, child] of Object.entries(rec)) {
      if (key === 'url_citation') continue;
      visit(child, key, depth + 1);
    }
  };
  visit(source, '', 0);
  return found;
}

/**
 * Send a chat message with streaming response.
 * Falls back to non-streaming if streaming fails.
 * Includes retry logic with exponential backoff for transient errors.
 */
export async function chatStream(
  prompt: string | Array<{ role: string; content: unknown }>,
  options: AIChatOptions = {}
): Promise<string> {
  const {
    onChunk = () => {},
    onDone = () => {},
    onError = () => {},
    signal = null,
    maxRetries = 2,
    timeoutMs = 60000,
  } = options;

  // Auto-summarize messages pre-emptively to avoid hitting API token limits
  if (Array.isArray(prompt)) {
    const summarized = autoSummarizeMessages(prompt);
    if (summarized !== prompt) {
      console.debug(`[aiService] Auto-summarized ${prompt.length} messages \u2192 ${summarized.length} messages to fit token limit`);
      prompt = summarized;
    }

    // Check if any message has structured array content (multi-modal / image attachments).
    // If so, skip preemptive flattening — the structured content must be preserved
    // for Puter's vision models to process. The fallback in chatStreamSingleAttempt
    // will flatten on error if the model has a 1-message limit.
    const hasStructuredContent = prompt.some(
      m => Array.isArray(m.content)
    );

    // Preemptively flatten messages into a single formatted string when there are
    // more than 1 message AND no structured content (images). Puter's API has a
    // 1-message limit for some models and returns a 400 error otherwise.
    // Flattening here avoids the failed first attempt and slow fallback on every message.
    // When there IS structured content (image attachments), we skip flattening so the
    // image data is preserved in the API call — the fallback handles it if needed.
    if (prompt.length > 1 && !hasStructuredContent) {
      console.debug(`[aiService] Preemptively flattening ${prompt.length} messages into 1 for Puter API compatibility`);
      // Separate system/instruction messages from conversation messages
      const instructions = prompt.filter(m => {
        const c = typeof m.content === 'string' ? m.content : '';
        return m.role === 'system' || c.startsWith('[System instruction]');
      });
      const conversation = prompt.filter(m => {
        const c = typeof m.content === 'string' ? m.content : '';
        return m.role !== 'system' && !c.startsWith('[System instruction]');
      });

      const parts: string[] = [];

      if (instructions.length > 0) {
        parts.push('=== INSTRUCTIONS ===');
        for (const m of instructions) {
          const content = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
          // Strip the [System instruction] prefix from normalized messages for cleaner output
          const clean = content.replace(/^\[System instruction\]\n?/, '');
          parts.push(clean);
        }
      }

      if (conversation.length > 0) {
        if (parts.length > 0) parts.push('=== CONVERSATION ===');
        for (const m of conversation) {
          const role = m.role.toUpperCase();
          const content = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
          parts.push(`${role}:\n${content}`);
        }
      }

      prompt = parts.join('\n\n---\n\n');
    }
  }

  let lastErr: Error | null = null;
  const attemptedFallbacks = new Set<string>();
  let currentModel = options.model;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      const delay = getRetryDelay(attempt - 1, lastErr);
      console.debug(`[aiService] Retry attempt ${attempt}/${maxRetries} after ${Math.round(delay)}ms`);
      await sleep(delay);
    }

    try {
      return await chatStreamSingleAttempt(prompt, {
        ...options,
        model: currentModel,
        onChunk,
        onDone: (response) => {
                     onDone(response);
           import('@/services/usageStore').then((m) => m.notifyAiCallFinished()).catch(() => {});
        },
        onError: (err) => {
          // Don't call onError for retryable errors — we'll retry
          lastErr = err;
        },
        signal,
        timeoutMs,
      });
    } catch (err: any) {
      lastErr = err;

      // Model-not-found errors: try a fallback model instead of retrying the same one
      if (isModelNotFoundError(err)) {
        const fallback = getModelFallback(currentModel || options.model, attemptedFallbacks);
        if (fallback) {
          console.warn(`[aiService] Model "${currentModel || options.model}" not found, trying fallback "${fallback}"`);
          attemptedFallbacks.add(fallback);
          currentModel = fallback;
          // Don't count this as a retry — it's a model switch
          attempt--;
          continue;
        }
        // No more fallbacks — let it fall through to error handling below
        console.error(`[aiService] Model "${currentModel || options.model}" not found and no fallbacks available`);
      }

      // If this is the last attempt or not retryable, throw
      if (attempt >= maxRetries || !shouldRetry(err, attempt, maxRetries)) {
        console.error('[aiService] All retry attempts exhausted:', {
          message: err?.message,
          category: categorizeError(err),
          attempts: attempt + 1,
        });
                 onError(normalizePuterError(err));
     import('@/services/usageStore').then((m) => m.notifyAiCallFinished()).catch(() => {});
         import('@/services/usageStore').then((m) => m.notifyAiCallFinished()).catch(() => {});
        throw err;
      }
    }
  }

  // Should never reach here, but TypeScript requires it
  const finalErr = lastErr || new Error('Unknown error');
       onError(normalizePuterError(finalErr));
     import('@/services/usageStore').then((m) => m.notifyAiCallFinished()).catch(() => {});
  throw finalErr;
}

/**
 * Single attempt at streaming chat. Does not retry.
 */
async function chatStreamSingleAttempt(
  prompt: string | Array<{ role: string; content: unknown }>,
  options: AIChatOptions
): Promise<string> {
  const {
    onChunk = () => {},
    onDone = () => {},
    onError = () => {},
    signal = null,
    timeoutMs = 60000,
  } = options;

  const puter = getPuter();
  let fullResponse = '';
  let aborted = false;
  /** Track whether we saw tool_use chunks during streaming (Puter's equivalent of tool_use stop_reason) */
  let hadToolUse = false;

  if (signal) {
    signal.addEventListener(
      'abort',
      () => {
        aborted = true;
      },
      { once: true }
    );
  }

  // Set up timeout
  const timeoutId = setTimeout(() => {
    if (!aborted) {
      aborted = true;
    }
  }, timeoutMs);

  async function reportStopReason(): Promise<void> {
    const requestedMaxTokens = options.max_tokens || 4096;
    const analysis = analyzeStreamingResponse(fullResponse, hadToolUse, requestedMaxTokens, options.reasoningEffort);
    options.onStopReason?.(analysis);
  }

  // First try streaming
  try {
    console.log('[DIAG] puter.ai.chat (streaming):', {
      model: options.model || 'default',
      web_search: options.webSearch || false,
      latest_news: options.latestNews || false,
      reasoning_effort: options.reasoningEffort,
      promptType: typeof prompt === 'string' ? 'string' : `array(${prompt.length})`,
      promptPreview: typeof prompt === 'string' ? prompt.slice(0, 200) : prompt[0]?.content?.toString().slice(0, 100),
    });
    const resp = await puter.ai.chat(prompt, {
      model: options.model || undefined,
      max_tokens: options.max_tokens || 4096,
      temperature: options.temperature !== undefined ? options.temperature : 0.7,
      stream: true,
      // test_mode omitted — production mode
      reasoning_effort: options.reasoningEffort !== 'none' ? options.reasoningEffort : undefined,
      tools: options.webSearch ? [{ type: 'web_search' }] : undefined,
      latest_news: options.latestNews || undefined,
      billed_to: 'user',
    });

    if (resp && typeof resp === 'object') {
      // Check if it's an async iterable
      if (typeof resp[Symbol.asyncIterator] === 'function') {
        for await (const part of resp) {
          if (aborted) break;
          if (part) {
            const p = part as any;
            // Detect tool_use chunks (Puter's streaming tool call format: part.type === 'tool_use')
            if (p.type === 'tool_use') {
              hadToolUse = true;
            }
            // Standard ChatResponseChunk format with fallbacks for other formats
            const text = p.text || p.content || p.message?.content || '';
            if (text) {
              fullResponse += text;
              onChunk(text, fullResponse);
            }
            // Real web-search source links may ride along on the chunk
            const chunkSources = extractSourceLinks(p);
            if (chunkSources.length > 0) options.onSources?.(chunkSources);
          }
        }
      } else if (resp.text !== undefined) {
        // Non-streaming-like response (full response in one chunk)
        fullResponse = resp.text || resp.content || resp.message?.content || '';
        if (fullResponse) {
          onChunk(fullResponse, fullResponse);
        }
        // Check for tool_calls in non-streaming-like response
        if (resp.tool_calls || resp.message?.tool_calls) {
          hadToolUse = true;
        }
        const respSources = extractSourceLinks(resp);
        if (respSources.length > 0) options.onSources?.(respSources);
      } else if (resp.message?.content) {
        fullResponse = resp.message.content;
        if (fullResponse) {
          onChunk(fullResponse, fullResponse);
        }
        // Check for tool_calls in the response
        if (resp.message?.tool_calls) {
          hadToolUse = true;
        }
        const respSources = extractSourceLinks(resp);
        if (respSources.length > 0) options.onSources?.(respSources);
      } else {
        // Try to stringify it
        fullResponse = JSON.stringify(resp);
        if (fullResponse) {
          onChunk(fullResponse, fullResponse);
        }
      }
    } else if (typeof resp === 'string') {
      fullResponse = resp;
      onChunk(fullResponse, fullResponse);
    }

    clearTimeout(timeoutId);

    if (aborted) {
      await reportStopReason();
               onDone(fullResponse);
         import('@/services/usageStore').then((m) => m.notifyAiCallFinished()).catch(() => {});
      return fullResponse;
    }

    // Analyze and report stop reason before calling onDone
    await reportStopReason();
             onDone(fullResponse);
         import('@/services/usageStore').then((m) => m.notifyAiCallFinished()).catch(() => {});
    return fullResponse;
  } catch (err: any) {
    clearTimeout(timeoutId);

    if (err?.name === 'AbortError' || aborted) {
               onDone(fullResponse);
         import('@/services/usageStore').then((m) => m.notifyAiCallFinished()).catch(() => {});
      return fullResponse;
    }

    // Log detailed error info — includes status, message, and any response body
    const errDetails = {
      message: err?.message,
      name: err?.name,
      code: err?.code,
      status: err?.status,
      category: categorizeError(err),
      response: err?.response || err?.data || err?.body || null,
      url: err?.config?.url || '(unknown)',
    };
    console.warn('[aiService] Stream failed, trying fallback:', errDetails.message, `(status ${errDetails.status || 'N/A'})`);

    // Handle Puter single-message limit: some models only accept 1 message
    // Flatten the messages array into a single user message if needed
    const msg = (err?.message || '').toLowerCase();
    const isSingleMsgLimit = Array.isArray(prompt) && prompt.length > 1 &&
      msg.includes('length of the input.messages') &&
      msg.includes('exceeded the limit') &&
      msg.includes('only one');

    if (isSingleMsgLimit) {
      console.warn('[aiService] Puter single-message limit hit — flattening messages into one...');
      try {
        // Combine all messages into a single formatted conversation string
        let formatted = (prompt as Array<{ role: string; content: unknown }>)
          .map(m => `${m.role.toUpperCase()}:\n${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}`)
          .join('\n\n---\n\n');

        // Messages are pre-summarized by autoSummarizeMessages() in chatStream().
        // Apply a safety cap: ~20000 chars (~5K tokens) to stay under the 8192 input limit for some models.
        const SAFETY_CAP = 20000;
        if (formatted.length > SAFETY_CAP) {
          console.warn('[aiService] Flattened message still too long (' + formatted.length + ' chars), emergency cap');
          formatted = formatted.slice(0, SAFETY_CAP) + '\n\n[Content capped at safety limit]';
        }

        // Try flattened streaming first
        // Note: chatStreamSingleAttempt calls onDone internally on success
        try {
          return await chatStreamSingleAttempt(formatted, options);
        } catch (streamErr: any) {
          console.warn('[aiService] Flattened streaming failed, trying flattened non-streaming...', streamErr?.message);
        }

        // Then try flattened non-streaming
        const response = await chatNonStreaming(formatted, options);
                   onDone(response);
           import('@/services/usageStore').then((m) => m.notifyAiCallFinished()).catch(() => {});
        return response;
      } catch (flattenErr: any) {
        console.warn('[aiService] All flattened fallbacks failed:', flattenErr?.message);
      }
    }

    // Fallback: try non-streaming (only if not a retryable error)
    if (categorizeError(err) !== 'rate_limit' && !isSingleMsgLimit) {
      try {
        console.warn('[aiService] Streaming failed, attempting non-streaming fallback...');
        const response = await chatNonStreaming(prompt, options);
        if (response) {
          fullResponse = response;
          onChunk(fullResponse, fullResponse);
        }
                 onDone(fullResponse);
         import('@/services/usageStore').then((m) => m.notifyAiCallFinished()).catch(() => {});
        return fullResponse;
      } catch (fallbackErr: any) {
        console.warn('[aiService] Non-streaming fallback also failed:', {
          message: fallbackErr?.message,
          status: fallbackErr?.status,
          category: categorizeError(fallbackErr),
        });
      }
    }

             onError(normalizePuterError(err));
     import('@/services/usageStore').then((m) => m.notifyAiCallFinished()).catch(() => {});
         import('@/services/usageStore').then((m) => m.notifyAiCallFinished()).catch(() => {});
    throw err;
  }
}

// ─── Response Analysis ───

/**
 * Build reasoning info for the response analysis.
 * Analogous to Anthropic's extended thinking metadata (effort, thinking tokens, interleaved tools).
 * Puter.js uses `reasoning_effort` instead of explicit thinking blocks.
 */
function buildReasoningInfo(
  reasoningEffort: ReasoningEffort | undefined,
  content: string,
  hadToolUse: boolean,
): ReasoningInfo | undefined {
  if (!reasoningEffort || reasoningEffort === 'none') return undefined;

  const isReasoning = true;
  const estimatedTotalTokens = Math.ceil(content.length / 4);

  // Estimate thinking tokens: reasoning models typically use a 4:1 ratio
  // of thinking-to-output tokens (Anthropic's typical pattern). For Puter,
  // we approximate since Puter doesn't expose thinking_tokens directly.
  // Higher effort levels bias toward more thinking.
  const thinkingRatioMap: Record<string, number> = {
    low: 2,
    medium: 3,
    high: 4,
    xhigh: 5,
  };
  const thinkingRatio = thinkingRatioMap[reasoningEffort] || 3;
  // thinkingTokens = estimatedTotalTokens * (thinkingRatio / (thinkingRatio + 1))
  const estimatedThinkingTokens = Math.ceil(estimatedTotalTokens * thinkingRatio / (thinkingRatio + 1));

  return {
    effort: reasoningEffort,
    isReasoning,
    estimatedThinkingTokens,
    hadInterleavedTools: isReasoning && hadToolUse,
  };
}

/**
 * Analyze a completed non-streaming response to determine the stop reason.
 * Inferred from response shape since Puter doesn't expose a raw stop_reason field.
 */
export function analyzeNonStreamingResponse(
  result: ChatResponse | string | any,
  content: string,
  requestedMaxTokens: number,
  reasoningEffort?: ReasoningEffort,
): ResponseAnalysis {
  const toolCalls = result?.message?.tool_calls as import('@/types').ChatToolCall[] | undefined;
  const hasToolCalls = Array.isArray(toolCalls) && toolCalls.length > 0;
  const isEmpty = !content || content.trim().length === 0;

  // Estimate tokens: ~4 chars per token for typical text
  const estimatedTokens = Math.ceil(content.length / 4);

  // Detect truncation: if content is far shorter than the requested max_tokens
  // and there are no tool calls, it might be truncated.
  // A response shorter than 20% of the requested max_tokens is suspicious.
  const isTruncated = !isEmpty && !hasToolCalls && requestedMaxTokens > 0
    && estimatedTokens < requestedMaxTokens * 0.2;

  let stopReason: PuterStopReason;
  if (hasToolCalls) {
    stopReason = 'tool_use';
  } else if (isEmpty) {
    stopReason = 'empty';
  } else if (isTruncated) {
    stopReason = 'max_tokens';
  } else {
    stopReason = 'end_turn';
  }

  return {
    stopReason,
    content,
    toolCalls: hasToolCalls ? toolCalls : undefined,
    estimatedTokens,
    isTruncated,
    isEmpty,
    shouldContinue: isEmpty || isTruncated,
    suggestedMaxTokens: isTruncated || isEmpty
      ? Math.max(requestedMaxTokens * 2, 4096)
      : undefined,
    reasoningInfo: buildReasoningInfo(reasoningEffort, content, hasToolCalls),
  };
}

/**
 * Analyze a streaming response after completion to determine the stop reason.
 * Includes reasoning effort metadata analogous to Anthropic's extended thinking analysis.
 */
export function analyzeStreamingResponse(
  content: string,
  hadToolUse: boolean,
  requestedMaxTokens: number,
  reasoningEffort?: ReasoningEffort,
): ResponseAnalysis {
  const isEmpty = !content || content.trim().length === 0;
  const estimatedTokens = Math.ceil(content.length / 4);

  const isTruncated = !isEmpty && !hadToolUse && requestedMaxTokens > 0
    && estimatedTokens < requestedMaxTokens * 0.2;

  let stopReason: PuterStopReason;
  if (hadToolUse) {
    stopReason = 'tool_use';
  } else if (isEmpty) {
    stopReason = 'empty';
  } else if (isTruncated) {
    stopReason = 'max_tokens';
  } else {
    stopReason = 'end_turn';
  }

  return {
    stopReason,
    content,
    estimatedTokens,
    isTruncated,
    isEmpty,
    shouldContinue: isEmpty || isTruncated,
    suggestedMaxTokens: isTruncated || isEmpty
      ? Math.max(requestedMaxTokens * 2, 4096)
      : undefined,
    reasoningInfo: buildReasoningInfo(reasoningEffort, content, hadToolUse),
  };
}

/**
 * Build a continuation prompt for empty or truncated responses.
 * Based on Anthropic's best practices:
 * - Empty responses: simply say "Please continue"
 * - Truncated responses: provide the partial text and ask to continue
 */
export function buildContinuationPrompt(
  previousContent: string,
  isEmpty: boolean,
): string {
  if (isEmpty) {
    return 'Please continue';
  }
  // Truncated: provide partial response and ask to continue
  return `The previous response was cut off. Please continue from where you left off:\n\n${previousContent}`;
}

/**
 * Handle an empty or truncated response by attempting a continuation.
 * This is the Puter.js equivalent of Anthropic's empty response pattern
 * described in the stop_reason reference:
 * - Don't retry with the same messages (won't help)
 * - Add a continuation prompt in a NEW user message
 */
export async function handleContinuation(
  analysis: ResponseAnalysis,
  originalPrompt: string | Array<{ role: string; content: unknown }>,
  options: AIChatOptions,
  continuationAttempt: number = 0,
): Promise<string> {
  const { onStopReason, autoContinue = false, maxContinuations = 1 } = options;

  // Only auto-continue if enabled and under max attempts
  // (Note: onStopReason is NOT called here — the parent chatNonStreaming already reported it)
  if (!autoContinue || continuationAttempt >= maxContinuations) {
    return analysis.content;
  }

  console.debug(`[aiService] Response ${analysis.isEmpty ? 'empty' : 'truncated'}, attempting continuation (attempt ${continuationAttempt + 1}/${maxContinuations})`);

  // Build continuation messages
  const continuationPrompt = buildContinuationPrompt(analysis.content, analysis.isEmpty);

  let extendedMessages: Array<{ role: string; content: unknown }>;
  if (Array.isArray(originalPrompt)) {
    // Add the continuation as a new user message
    extendedMessages = [...originalPrompt, { role: 'user' as const, content: continuationPrompt }];
  } else {
    // String prompt: wrap it with the continuation
    extendedMessages = [
      { role: 'user' as const, content: originalPrompt },
      { role: 'assistant' as const, content: analysis.content },
      { role: 'user' as const, content: continuationPrompt },
    ];
  }

  // Retry with increased max_tokens
  const retryOptions: AIChatOptions = {
    ...options,
    max_tokens: analysis.suggestedMaxTokens || 8192,
    autoContinue,
    maxContinuations,
  };

  try {
    const continuationResult = await chatNonStreaming(extendedMessages, retryOptions);
    // Combine: previous content + continuation
    const combined = analysis.isEmpty
      ? continuationResult
      : analysis.content + '\n' + continuationResult;
    return combined;
  } catch (err: any) {
    console.warn('[aiService] Continuation attempt failed:', err?.message);
    // Return what we have so far
    return analysis.content;
  }
}

/**
 * Send a non-streaming chat message.
 * Reports stop reason via the onStopReason callback.
 */
export async function chatNonStreaming(
  prompt: string | Array<{ role: string; content: unknown }>,
  options: AIChatOptions = {}
): Promise<string> {
  const {
    onStopReason,
    autoContinue = false,
    maxContinuations = 1,
  } = options;
  const requestedMaxTokens = options.max_tokens || 4096;
  const puter = getPuter();

  try {
    console.log('[DIAG] puter.ai.chat (non-streaming):', {
      model: options.model || 'default',
      web_search: options.webSearch || false,
      latest_news: options.latestNews || false,
      reasoning_effort: options.reasoningEffort,
      promptType: typeof prompt === 'string' ? 'string' : `array(${prompt.length})`,
      promptPreview: typeof prompt === 'string' ? prompt.slice(0, 200) : prompt[0]?.content?.toString().slice(0, 100),
    });
    const result: ChatResponse | string = await puter.ai.chat(prompt, {
      model: options.model || undefined,
      max_tokens: requestedMaxTokens,
      temperature: options.temperature !== undefined ? options.temperature : 0.7,
      stream: false,
      reasoning_effort: options.reasoningEffort !== 'none' ? options.reasoningEffort : undefined,
      tools: options.webSearch ? [{ type: 'web_search' }] : undefined,
      latest_news: options.latestNews || undefined,
      billed_to: 'user',
    });

    // Extract content string
    let content: string;
    if (result && typeof result === 'object' && 'message' in result) {
      const chatResp = result as ChatResponse;
      content = chatResp.message?.content || '';
    } else if (typeof result === 'string') {
      content = result;
    } else if (result && typeof result === 'object') {
      const obj = result as Record<string, any>;
      content = obj.text || obj.content || (() => { try { return JSON.stringify(obj); } catch { return ''; } })();
    } else {
      content = String(result || '');
    }

    // Real web-search source links may be attached outside the text content
    const resultSources = extractSourceLinks(result);
    if (resultSources.length > 0) options.onSources?.(resultSources);

    // Analyze the response and report stop reason (includes reasoning info)
    const analysis = analyzeNonStreamingResponse(result, content, requestedMaxTokens, options.reasoningEffort);
    onStopReason?.(analysis);

    // Handle empty/truncated continuation (only when autoContinue is explicitly enabled)
    if (analysis.shouldContinue && autoContinue) {
      return await handleContinuation(analysis, prompt, options, 0);
    }

    return content;
  } catch (err: any) {
    // Model-not-found errors: try fallback model once before giving up
    if (isModelNotFoundError(err) && options.model) {
      const attemptedFallbacks = new Set<string>();
      const fallback = getModelFallback(options.model, attemptedFallbacks);
      if (fallback) {
        console.warn(`[aiService] non-streaming: model "${options.model}" not found, retrying with fallback "${fallback}"`);
        try {
          attemptedFallbacks.add(fallback);
          const fallbackResult = await chatNonStreaming(prompt, { ...options, model: fallback });
          return fallbackResult;
        } catch (fallbackErr: any) {
          console.warn('[aiService] Non-streaming fallback also failed:', {
            message: fallbackErr?.message,
            status: fallbackErr?.status,
          });
        }
      }
    }

    console.warn('[aiService] Non-streaming chat error:', err?.message, `(status ${err?.status || 'N/A'})`);
    // Report error stop reason
    onStopReason?.({
      stopReason: 'error',
      content: '',
      estimatedTokens: 0,
      isTruncated: false,
      isEmpty: true,
      shouldContinue: false,
      error: err?.message || 'Unknown error',
      reasoningInfo: options.reasoningEffort && options.reasoningEffort !== 'none'
        ? { effort: options.reasoningEffort, isReasoning: true, estimatedThinkingTokens: 0, hadInterleavedTools: false }
        : undefined,
    });
    // Include the server response in the error for better diagnostics
    const details = err?.response || err?.data || err?.body || '';
    const detailStr = details ? ` — ${JSON.stringify(details).slice(0, 300)}` : '';
    throw new Error('AI request failed: ' + (err?.message || 'Unknown error') + detailStr);
  }
}

/** Image generation provider */
export type ImageGenProvider = 'openai-image-generation' | 'gemini' | 'together' | 'xai' | 'replicate-image-generation';

/** Premium txt2img engines available via puter.ai.txt2img */
export type ImageGenEngine = 'black-forest-labs/flux-1.1-pro' | 'google/gemini-3-pro-image-preview' | 'qwen/qwen-image-2.0-pro' | 'x-ai/grok-imagine-image';

/** Options for image generation via puter.ai.txt2img */
export interface ImageGenOptions {
  /** AI provider (default: openai-image-generation) */
  provider?: ImageGenProvider;
  /** Model/engine (provider-specific). Use 
   *   'flux-1.1-pro' — best for photorealism, faces, cinematic art, landscapes
   *   'nano-banana-pro' — best for text rendering, infographics, posters, layouts, charts
   *  Default: 'flux-1.1-pro' */
  model?: string;
  /** Image quality: high/medium/low/auto (OpenAI), 512/1K/2K/4K (Gemini) */
  quality?: string;
  /** Aspect ratio or dimensions (e.g. { w: 16, h: 9 } or { w: 1024, h: 1024 }) */
  ratio?: { w: number; h: number };
  /** Together-specific options */
  /** Width/height in pixels */
  width?: number;
  height?: number;
  /** Number of denoising steps (Together) */
  steps?: number;
  /** Seed for reproducible generation */
  seed?: number;
  /** Negative prompt (Together) */
  negative_prompt?: string;
  /** Number of images to generate (Together, default: 1) */
  n?: number;
  /** Input image URL for image-to-image generation (Gemini/Together) */
  input_image?: string;
  /** Input image MIME type (Gemini) */
  input_image_mime_type?: string;
  /** Auto-save to Puter filesystem path */
  puter_output_path?: string;
}

function normalizePuterResponse(response: any): string {
  if (typeof response === 'string') return response;
  if (!response) return '';
  if (response.text) return String(response.text);
  if (response.message?.content) return String(response.message.content);
  if (response.output) return String(response.output);
  try {
    return JSON.stringify(response);
  } catch {
    return String(response);
  }
}

/**
 * Generate an image using puter.ai.txt2img.
 * Supports multiple providers and advanced options.
 * Defaults to OpenAI image generation (gpt-image-2).
 */
export async function generateImage(prompt: string, options: ImageGenOptions = {}): Promise<Blob> {
  const puter = getPuter();

  const payload: Record<string, unknown> = {
    prompt,
    // test_mode omitted — production mode
    billed_to: 'user',
  };

  if (options.provider) payload.provider = options.provider;
  if (options.model) {
    payload.model = options.model;
  } else {
    // Default to flux-1.1-pro (FLUX Pro) for best photorealism & human details.
    // Use 'nano-banana-pro' (Google Nano Banana Pro) for text rendering / infographics.
    payload.model = 'black-forest-labs/flux-1.1-pro';
  }
  if (options.quality) payload.quality = options.quality;
  if (options.ratio) payload.ratio = options.ratio;
  if (options.width) payload.width = options.width;
  if (options.height) payload.height = options.height;
  if (options.steps) payload.steps = options.steps;
  if (options.seed !== undefined) payload.seed = options.seed;
  if (options.negative_prompt) payload.negative_prompt = options.negative_prompt;
  if (options.n) payload.n = options.n;
  if (options.input_image) {
    payload.input_image = options.input_image;
    if (options.input_image_mime_type) payload.input_image_mime_type = options.input_image_mime_type;
  }
  if (options.puter_output_path) payload.puter_output_path = options.puter_output_path;

  const result = await puter.ai.txt2img(payload);

  // Puter returns an HTMLImageElement with .src = data URL
  if (result instanceof HTMLImageElement) {
    const response = await fetch(result.src);
    return await response.blob();
  }
  if (result instanceof Blob) return result;
  if (typeof result === 'string') {
    if (result.startsWith('data:image')) {
      const response = await fetch(result);
      return await response.blob();
    }
  }
  if (result?.image) {
    if (result.image instanceof Blob) return result.image;
    if (typeof result.image === 'string') {
      const response = await fetch(result.image);
      return await response.blob();
    }
  }
  if (result?.data) {
    const base64 = typeof result.data === 'string' ? result.data : result.data[0];
    const blob = await fetch(`data:image/png;base64,${base64}`);
    return await blob.blob();
  }
  throw new Error('Failed to parse image generation response');
}

/**
 * Extract text from an image using puter.ai.img2txt().
 * Accepts:
 *   - File | Blob (binary image data)
 *   - string (URL or base64 data URL)
 *
 * Per the Puter.js v2 docs, img2txt accepts image URLs directly:
 *   puter.ai.img2txt('https://example.com/photo.png')
 */
export async function img2txt(
  file: string | File | Blob,
): Promise<string> {
  const puter = getPuter();

  // If it's a string URL, pass directly (Puter natively handles URL strings)
  if (typeof file === 'string') {
    try {
      const result = await puter.ai.img2txt(file, { billed_to: 'user' });
      return normalizePuterResponse(result);
    } catch (err: any) {
      // If direct URL failed, try with object wrapper fallbacks
      const payloads: any[] = [
        { image: file },
        { file },
        { input: file },
      ];
      let lastError = err;
      for (const payload of payloads) {
        try {
          const result = await puter.ai.img2txt(payload, { billed_to: 'user' });
          return normalizePuterResponse(result);
        } catch (e: any) {
          lastError = e;
        }
      }
      throw lastError || new Error('Image recognition failed');
    }
  }

  // File/Blob: try multiple payload shapes for compatibility.
  // First attempt: pass the raw File/Blob directly as the first argument per Puter's docs.
  try {
    const result = await puter.ai.img2txt(file, { billed_to: 'user' });
    return normalizePuterResponse(result);
  } catch {
    // Direct call failed, fall through to wrapped payload shapes below
  }

  const payloads: any[] = [
    { image: file },
    { file },
    { input: file },
  ];
  let lastError: any;
  for (const payload of payloads) {
    try {
      const result = await puter.ai.img2txt(payload, { billed_to: 'user' });
      return normalizePuterResponse(result);
    } catch (err: any) {
      lastError = err;
    }
  }
  throw lastError || new Error('Image recognition failed');
}

/** @deprecated Use `img2txt` instead */
export const imgToText = img2txt;

export async function webSearchChat(
  prompt: string | Array<{ role: string; content: unknown }>,
  options: AIChatOptions = {}
): Promise<string> {
  return await chatNonStreaming(prompt, {
    ...options,
    webSearch: true,
    latestNews: options.latestNews !== undefined ? options.latestNews : true,
  });
}


export async function uploadUserFile(uid: string, relativePath: string, file: File | Blob): Promise<string> {
  await fsWriteUserFile(uid, relativePath, file);
  return relativePath;
}

export async function readUserFileText(uid: string, relativePath: string): Promise<string> {
  return await fsReadTextUserFile(uid, relativePath);
}

export async function readUserFileBlob(uid: string, relativePath: string): Promise<Blob> {
  return await fsReadUserFile(uid, relativePath);
}

export async function saveGeneratedFile(uid: string, relativePath: string, content: string | Blob | ArrayBuffer): Promise<string> {
  await fsWriteUserFile(uid, relativePath, content);
  return relativePath;
}

// ─── Model Discovery (puter.ai.listModels) ───

/**
 * A model entry returned by puter.ai.listModels().
 */
export interface AIModel {
  /** Unique model identifier */
  id: string;
  /** Human-readable model name */
  name?: string;
  /** Provider name (e.g. "openai", "anthropic") */
  provider?: string;
  /** Whether this model supports streaming */
  streamable?: boolean;
  /** Maximum input context length in tokens */
  max_input_tokens?: number;
}

/**
 * List available AI chat models from Puter.
 * Wraps puter.ai.listModels().
 *
 * @returns Array of available models with their IDs, names, providers, and capabilities.
 */
export async function listModels(options?: { filterUnstreamable?: boolean }): Promise<AIModel[]> {
  const puter = getPuter();
  try {
    const result = await puter.ai.listModels();
    const models: AIModel[] = Array.isArray(result) ? result : (result?.models || result?.data || []);
    if (options?.filterUnstreamable) {
      return models.filter(m => m.streamable !== false);
    }
    return models;
  } catch (err: any) {
    console.warn('[aiService] Failed to list models:', err?.message);
    return [];
  }
}

// ─── Text-to-Video (puter.ai.txt2vid) ───

/** Options for video generation via puter.ai.txt2vid */
export interface VideoGenOptions {
  /** Model to use (e.g. 'sora-2-pro') */
  model?: string;
  /** Video duration in seconds */
  seconds?: number;
  /** Resolution (e.g. '1280x720') */
  size?: string;
  /** Auto-save to Puter filesystem path */
  puter_output_path?: string;
}

/**
 * Generate a video from a text description using puter.ai.txt2vid().
 * Returns a Blob of video data (MP4) that can be played or downloaded.
 */
export async function generateVideo(
  prompt: string,
  options: VideoGenOptions = {},
): Promise<Blob> {
  const puter = getPuter();

  const payload: Record<string, unknown> = {
    // test_mode omitted — production mode
    billed_to: 'user',
  };

  if (options.model) payload.model = options.model;
  if (options.seconds) payload.seconds = options.seconds;
  if (options.size) payload.size = options.size;
  if (options.puter_output_path) payload.puter_output_path = options.puter_output_path;

  const result = await puter.ai.txt2vid(prompt, payload);

  // Puter txt2vid may return an HTMLVideoElement, Blob, or data URL
  if (result instanceof HTMLVideoElement) {
    if (result.src?.startsWith('data:') || result.src?.startsWith('blob:')) {
      const response = await fetch(result.src);
      return await response.blob();
    }
  }

  if (result instanceof Blob) return result;

  if (typeof result === 'string') {
    if (result.startsWith('data:video') || result.startsWith('data:')) {
      const response = await fetch(result);
      return await response.blob();
    }
  }

  if (result?.video) {
    if (result.video instanceof Blob) return result.video;
    if (typeof result.video === 'string') {
      const response = await fetch(result.video);
      return await response.blob();
    }
  }

  if (result?.data) {
    const base64 = typeof result.data === 'string' ? result.data : result.data[0];
    const response = await fetch(`data:video/mp4;base64,${base64}`);
    return await response.blob();
  }

  throw new Error('Failed to parse video generation response');
}

// ─── Speech-to-Text (puter.ai.speech2txt) ───

/** Options for speech-to-text via puter.ai.speech2txt */
export interface Speech2TextOptions {
  /** STT provider: 'openai' (default) or 'xai' */
  provider?: 'openai' | 'xai';
  /** Model: gpt-4o-mini-transcribe, gpt-4o-transcribe, gpt-4o-transcribe-diarize, whisper-1 */
  model?: string;
  /** Translate to English if true */
  translate?: boolean;
  /** Response format: json, text, diarized_json, srt, verbose_json, vtt */
  response_format?: string;
  /** ISO language code hint */
  language?: string;
  /** Context prompt for Whisper models */
  prompt?: string;
  /** Sampling temperature (0–1) */
  temperature?: number;
  /** Chunking strategy for long audio (diarize models) */
  chunking_strategy?: string;
  /** xAI-specific: enable ITN formatting */
  format?: boolean;
  /** xAI-specific: enable speaker diarization */
  diarize?: boolean;
  /** xAI-specific: multichannel transcription */
  multichannel?: boolean;
}

/**
 * Transcribe speech to text using puter.ai.speech2txt().
 * Accepts an audio file, Blob, URL string, or Puter path.
 */
export async function speechToText(
  audio: string | File | Blob,
  options: Speech2TextOptions = {},
): Promise<string> {
  const puter = getPuter();

  const payload: Record<string, unknown> = {
    // test_mode omitted — production mode
  };

  if (options.provider) payload.provider = options.provider;
  if (options.model) payload.model = options.model;
  if (options.translate) payload.translate = true;
  if (options.response_format) payload.response_format = options.response_format;
  if (options.language) payload.language = options.language;
  if (options.prompt) payload.prompt = options.prompt;
  if (options.temperature !== undefined) payload.temperature = options.temperature;
  if (options.chunking_strategy) payload.chunking_strategy = options.chunking_strategy;
  if (options.format) payload.format = true;
  if (options.diarize) payload.diarize = true;
  if (options.multichannel) payload.multichannel = true;

  const result = await puter.ai.speech2txt(audio, payload);

  if (typeof result === 'string') return result;
  if (result?.text) return result.text;
  if (result?.content) return result.content;
  if (result?.message?.content) return result.message.content;
  return String(result || '');
}

// ─── AI Micro-Calls: Sentiment, Language, Translation ───

/**
 * Analyze the sentiment of a text using puter.ai.chat().
 * Returns { sentiment: 'positive' | 'negative' | 'neutral', confidence: number, details?: string }
 */
export async function analyzeSentiment(
  text: string,
): Promise<{ sentiment: 'positive' | 'negative' | 'neutral'; confidence: number; details?: string }> {
  const prompt = [
    'Analyze the sentiment of the following text. Respond with ONLY a JSON object (no markdown, no backticks).',
    '',
    `Text: "${text}"`,
    '',
    'Response format:',
    '{',
    '  "sentiment": "positive" | "negative" | "neutral",',
    '  "confidence": 0.0-1.0,',
    '  "details": "brief explanation of why this sentiment was detected"',
    '}',
  ].join('\n');

  try {
    const response = await chatNonStreaming(prompt, {
      max_tokens: 256,
      temperature: 0.1,
    });

    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      const validSentiments = ['positive', 'negative', 'neutral'];
      const sentiment = validSentiments.includes(parsed.sentiment) ? parsed.sentiment : 'neutral';
      return {
        sentiment,
        confidence: Math.min(1, Math.max(0, parsed.confidence || 0)),
        details: parsed.details?.slice(0, 200),
      };
    }
    throw new Error('Could not parse sentiment response');
  } catch (err: any) {
    console.warn('[aiService] Sentiment analysis failed, defaulting to neutral:', err?.message);
    return { sentiment: 'neutral', confidence: 0, details: 'Analysis error: ' + (err?.message || 'unknown') };
  }
}

/**
 * Detect the language of a text using puter.ai.chat().
 * Returns ISO 639-1 language code and the language name.
 */
export async function detectLanguage(
  text: string,
): Promise<{ code: string; name: string; confidence: number }> {
  const prompt = [
    'Detect the language of the following text. Respond with ONLY a JSON object (no markdown, no backticks).',
    '',
    `Text: "${text.slice(0, 500)}"`,
    '',
    'Response format:',
    '{',
    '  "code": "ISO 639-1 language code (e.g., "en", "fr", "es", "zh", "ar", "de")',
    '  "name": "Full language name in English (e.g., "English", "French", "Spanish")"',
    '  "confidence": 0.0-1.0',
    '}',
  ].join('\n');

  try {
    const response = await chatNonStreaming(prompt, {
      max_tokens: 128,
      temperature: 0.1,
    });

    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        code: (parsed.code || 'en').toLowerCase().slice(0, 10),
        name: parsed.name || 'Unknown',
        confidence: Math.min(1, Math.max(0, parsed.confidence || 0)),
      };
    }
    throw new Error('Could not parse language detection response');
  } catch (err: any) {
    console.warn('[aiService] Language detection failed, defaulting to en:', err?.message);
    return { code: 'en', name: 'English', confidence: 0 };
  }
}

/**
 * Translate text from one language to another using puter.ai.chat().
 * Returns the translated text.
 *
 * @param text - The text to translate
 * @param targetLanguage - Target language name or code (e.g., "Spanish", "fr")
 * @param sourceLanguage - Optional source language (auto-detected if not provided)
 */
export async function translateText(
  text: string,
  targetLanguage: string,
  sourceLanguage?: string,
): Promise<string> {
  const source = sourceLanguage ? ` from ${sourceLanguage}` : '';
  const prompt = [
    `Translate the following text${source} to ${targetLanguage}.`, 
    'Respond with ONLY the translated text — no explanations, no quotes, no markdown.',
    '',
    `Text: "${text}"`,
  ].join('\n');

  try {
    const response = await chatNonStreaming(prompt, {
      max_tokens: 4096,
      temperature: 0.3,
    });

    // Strip any wrapping quotes or markdown fences that the AI might add
    const cleaned = response
      .replace(/^["']|["']$/g, '')
      .replace(/^```[a-z]*\n|\n```$/g, '')
      .trim();

    return cleaned || '(Translation returned empty result)';
  } catch (err: any) {
    console.warn('[aiService] Translation failed:', err?.message);
    throw new Error('Translation failed: ' + (err?.message || 'Unknown error'));
  }
}

// ─── Text Summarization (puter.ai.chat) ───

/**
 * Summarize a text to a specified length using puter.ai.chat().
 * Uses chatNonStreaming with a structured summarization prompt.
 *
 * @param text - The text to summarize
 * @param options - Summary options
 * @param options.maxWords - Maximum words in the summary (default: 100)
 * @param options.format - Output format: 'paragraph', 'bullet_points', or 'tl_dr' (default: 'paragraph')
 * @param options.focus - Optional focus/key aspect to prioritize in the summary (e.g., 'technical details', 'key findings')
 * @param options.language - Optional target language for the summary (e.g., 'Spanish', 'French')
 * @returns The summarized text
 *
 * @example
 *   const summary = await summarizeText(longArticle, { maxWords: 50, format: 'bullet_points' });
 *   const tlDr = await summarizeText(chatHistory, { format: 'tl_dr', maxWords: 20 });
 */
export async function summarizeText(
  text: string,
  options: {
    maxWords?: number;
    format?: 'paragraph' | 'bullet_points' | 'tl_dr';
    focus?: string;
    language?: string;
  } = {},
): Promise<string> {
  const { maxWords = 100, format = 'paragraph', focus, language } = options;

  const formatInstructions: Record<string, string> = {
    paragraph: 'Write a coherent paragraph summarizing the key points.',
    bullet_points: 'Present the summary as bullet points (each point on a new line starting with "-").',
    tl_dr: 'Provide a very concise TL;DR in 1-2 sentences.',
  };

  const focusInstruction = focus
    ? ` Focus specifically on: ${focus}.`
    : ' Cover the most important points.';

  const languageInstruction = language
    ? ` Write the summary in ${language}.`
    : '';

  const prompt = [
    'Summarize the following text.',
    formatInstructions[format] || formatInstructions.paragraph,
    `Use at most ${maxWords} words.${focusInstruction}${languageInstruction}`,
    'Respond with ONLY the summary — no introductions, no meta-commentary, no markdown formatting.',
    '',
    '---',
    text,
    '---',
  ].join('\n');

  try {
    const response = await chatNonStreaming(prompt, {
      max_tokens: Math.max(256, Math.min(2048, maxWords * 4)),
      temperature: 0.3,
    });

    const cleaned = response
      .replace(/^```[a-z]*\n|\n```$/g, '')
      .replace(/^Here['']s a summary[^\n]*\n?/i, '')
      .replace(/^Summary[^\n]*\n?/i, '')
      .trim();

    return cleaned || '(Summary returned empty result)';
  } catch (err: any) {
    console.warn('[aiService] Summarization failed:', err?.message);
    throw new Error('Summarization failed: ' + (err?.message || 'Unknown error'));
  }
}
