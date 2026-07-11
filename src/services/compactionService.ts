/**
 * compactionService.ts — Query Compaction / Context Manager
 *
 * Auto-compaction for long conversations. Monitors the estimated token
 * count of the current message history. When it exceeds a threshold,
 * old message pairs are summarized by the AI and replaced with a
 * condensed system message.
 *
 * This is analogous to Claude Code's QueryEngine compaction:
 * - Detect when context is getting long
 * - Summarize old messages into key points
 * - Keep recent messages at full resolution
 * - Continue seamlessly with no user-visible change
 *
 * The full message history is preserved for the UI — compaction only
 * affects what gets sent to the AI.
 */

import type { Message, CompactedRange, CompactionConfig } from '@/types';
import { DEFAULT_COMPACTION_CONFIG } from '@/types';

// ─── Module State ───

/** Active compaction config */
let _config: CompactionConfig = { ...DEFAULT_COMPACTION_CONFIG };

/** Completed compactions for the current session (keyed by session ID) */
const _compactions = new Map<string, CompactedRange[]>();

/** Listener for compaction events (for UI notifications) */
const _compactionListeners = new Set<(event: CompactionEvent) => void>();

export type CompactionEvent =
  | { type: 'compacting'; messageCount: number }
  | { type: 'compacted'; range: CompactedRange }
  | { type: 'skipped'; reason: string }
  | { type: 'error'; error: string };

// ─── Configuration ───

/**
 * Update the compaction configuration.
 */
export function setCompactionConfig(config: Partial<CompactionConfig>): void {
  _config = { ..._config, ...config };
}

/**
 * Get the current compaction configuration.
 */
export function getCompactionConfig(): CompactionConfig {
  return { ..._config };
}

// ─── Token Estimation ───

/** Rough token estimator: ~4 characters per token for typical English text */
function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

/**
 * Estimate total tokens for a set of messages.
 * Includes overhead for message structure (~8 tokens per message).
 */
export function estimateMessagesTokens(messages: Message[]): number {
  let total = 0;
  for (const msg of messages) {
    total += estimateTokenCount(msg.content) + 8; // message overhead
    if (msg.toolUseBlocks) {
      for (const block of msg.toolUseBlocks) {
        total += estimateTokenCount(JSON.stringify(block.input));
        total += block.result ? estimateTokenCount(block.result) : 0;
      }
    }
  }
  return total;
}

// ─── Compaction Decision ───

/**
 * Determine if compaction is needed based on token count.
 * Returns the number of message pairs to compact (0 = no compaction needed).
 */
export function shouldCompact(messages: Message[]): { needed: boolean; tokenCount: number } {
  const tokenCount = estimateMessagesTokens(messages);
  return {
    needed: tokenCount > _config.tokenThreshold,
    tokenCount,
  };
}

/**
 * Determine which messages should be compacted.
 * Keeps the most recent N * 2 messages (pairs) untouched, returns the rest.
 */
export function getCompactableMessages(
  messages: Message[],
): { toCompact: Message[]; toKeep: Message[]; keepCount: number } {
  const keepPairs = Math.max(1, _config.keepRecentPairs);
  const keepCount = Math.min(messages.length, keepPairs * 2);

  if (messages.length <= keepCount) {
    return { toCompact: [], toKeep: [...messages], keepCount };
  }

  return {
    toCompact: messages.slice(0, messages.length - keepCount),
    toKeep: messages.slice(messages.length - keepCount),
    keepCount,
  };
}

// ─── Compaction Execution ───

/**
 * Build a summarization prompt for the AI to compact a range of messages.
 */
function buildCompactionPrompt(messages: Message[]): string {
  const conversationText = messages
    .map((m) => {
      const roleLabel = m.role === 'user' ? 'User' : 'Assistant';
      let text = `${roleLabel}: ${m.content}`;
      if (m.toolUseBlocks?.length) {
        const toolSummary = m.toolUseBlocks
          .filter((b) => b.status === 'completed')
          .map((b) => `  [Used tool ${b.name}]`)
          .join('\n');
        if (toolSummary) text += '\n' + toolSummary;
      }
      return text;
    })
    .join('\n\n');

  return `I need you to summarize the following conversation segment. This is part of a longer conversation, and I need a compact summary that preserves the essential information.

Focus on:
1. What was accomplished / decided
2. Key code changes, file edits, or technical decisions
3. Important user preferences or requirements mentioned
4. Questions that were answered
5. Topics that were discussed (as keywords)

Conversation segment to summarize:
---
${conversationText}
---

Output format — respond with ONLY a JSON object (no markdown, no backticks):
{
  "summary": "A concise 2-4 sentence summary of what happened in this segment",
  "topics": ["topic1", "topic2", "topic3"],
  "keyPoints": ["key point 1", "key point 2"]
}`;
}

/**
 * Parse the compaction summary from the AI response.
 */
function parseCompactionResult(response: string): { summary: string; topics: string[]; keyPoints: string[] } {
  // Try to find JSON in the response
  const jsonMatch = response.match(/\{[\s\S]*"summary"[\s\S]*"keyPoints"[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        summary: parsed.summary || response.slice(0, 500),
        topics: Array.isArray(parsed.topics) ? parsed.topics.slice(0, 10) : [],
        keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 10) : [],
      };
    } catch {
      // Fall through to default
    }
  }

  // Fallback: use the raw response as the summary
  return {
    summary: response.length > 500 ? response.slice(0, 500) + '...' : response,
    topics: [],
    keyPoints: [],
  };
}

/**
 * Perform compaction on the given messages.
 * Calls the AI to summarize the compactable portion, then returns
 * the replacement messages (compacted system msgs + recent messages).
 *
 * @param messages Full message list
 * @param sessionId Current session ID for persistence
 * @returns Compacted message list suitable for sending to the AI
 */
export async function compactMessages(
  messages: Message[],
  sessionId: string,
): Promise<{ compacted: Message[]; range: CompactedRange | null }> {
  // Check if compaction is needed
  const decision = shouldCompact(messages);
  if (!decision.needed) {
    return { compacted: messages, range: null };
  }

  // Determine which messages to compact
  const { toCompact, toKeep, keepCount } = getCompactableMessages(messages);

  if (toCompact.length < 2) {
    // Need at least 2 messages (a pair) to compact meaningfully
    return { compacted: messages, range: null };
  }

  // Check if we already have a compaction for this range (avoids re-compacting)
  const existing = getExistingCompaction(sessionId, toCompact);
  if (existing) {
    // Use existing compaction + keep recent messages
    const summaryMsg = buildCompactedMessage(existing);
    return {
      compacted: [summaryMsg, ...toKeep],
      range: existing,
    };
  }

  // Build the summarization prompt
  const prompt = buildCompactionPrompt(toCompact);

  // Notify listeners that compaction is in progress
  notifyListeners({ type: 'compacting', messageCount: toCompact.length });

  try {
    // Call the AI to summarize
    const { chatNonStreaming } = await import('./aiService');
    const response = await chatNonStreaming(
      [{ role: 'user', content: prompt }],
      {
        model: undefined, // use default model
        max_tokens: 1024,
        temperature: 0.3, // low temperature for consistent summaries
      },
    );

    // Parse the result
    const parsed = parseCompactionResult(response);

    const range: CompactedRange = {
      fromTimestamp: toCompact[0].createdAt,
      toTimestamp: toCompact[toCompact.length - 1].createdAt,
      messageCount: toCompact.length,
      summary: parsed.summary,
      topics: parsed.topics,
      keyPoints: parsed.keyPoints,
      compactedAt: Date.now(),
    };

    // Store the compaction
    const sessionCompactions = _compactions.get(sessionId) || [];
    sessionCompactions.push(range);
    _compactions.set(sessionId, sessionCompactions);

    // Persist if configured
    if (_config.persist) {
      persistCompactions(sessionId).catch(() => {});
    }

    // Build the replacement message list
    const summaryMsg = buildCompactedMessage(range);
    const result = {
      compacted: [summaryMsg, ...toKeep],
      range,
    };

    notifyListeners({ type: 'compacted', range });

    return result;
  } catch (err: any) {
    notifyListeners({ type: 'error', error: err.message || String(err) });

    // On error, return messages unchanged — better to send full context than fail
    return { compacted: messages, range: null };
  }
}

/**
 * Build a system message representing a compacted conversation range.
 */
function buildCompactedMessage(range: CompactedRange): Message {
  const lines: string[] = [
    `[Earlier conversation from ${formatTimestamp(range.fromTimestamp)} to ${formatTimestamp(range.toTimestamp)} — compacted for context efficiency]`,
    '',
    range.summary,
  ];

  if (range.topics.length > 0) {
    lines.push('');
    lines.push('Topics discussed: ' + range.topics.join(', '));
  }

  if (range.keyPoints.length > 0) {
    lines.push('');
    lines.push('Key points:');
    for (const point of range.keyPoints) {
      lines.push('  • ' + point);
    }
  }

  return {
    role: 'system',
    content: lines.join('\n'),
    id: 'compacted-' + range.compactedAt,
    createdAt: range.compactedAt,
  };
}

/**
 * Format a timestamp for display in the compaction message.
 */
function formatTimestamp(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ─── Compaction Storage & Retrieval ───

/**
 * Check if an existing compaction covers the given message range.
 */
function getExistingCompaction(sessionId: string, messages: Message[]): CompactedRange | undefined {
  const sessionCompactions = _compactions.get(sessionId);
  if (!sessionCompactions?.length) return undefined;

  const firstTs = messages[0].createdAt;
  const lastTs = messages[messages.length - 1].createdAt;

  // Find a compaction that covers this exact range
  return sessionCompactions.find(
    (c) =>
      c.fromTimestamp === firstTs && c.toTimestamp === lastTs && c.messageCount === messages.length,
  );
}

/**
 * Get all compactions for a session.
 */
export function getSessionCompactions(sessionId: string): CompactedRange[] {
  return _compactions.get(sessionId) || [];
}

/**
 * Get a summary of all compactions in a session (for display).
 */
export function getCompactionSummary(sessionId: string): string {
  const ranges = _compactions.get(sessionId);
  if (!ranges?.length) return 'No compaction applied.';

  const totalCompacted = ranges.reduce((sum, r) => sum + r.messageCount, 0);
  return `${ranges.length} compaction(s), ${totalCompacted} message(s) compacted, saving ~${estimateTokenSavings(ranges)} tokens.`;
}

function estimateTokenSavings(ranges: CompactedRange[]): number {
  let savings = 0;
  for (const range of ranges) {
    // Rough estimate: each compacted message ~200 tokens, replaced by ~50 token summary
    savings += range.messageCount * 200 - 50;
  }
  return savings;
}

// ─── Persistence ───

const COMPACTION_STORAGE_KEY_PREFIX = '.retrai/compactions/';

/**
 * Persist compactions for a session to Puter FS.
 * Sets a localStorage flag so loadCompactions knows to attempt a read.
 */
async function persistCompactions(sessionId: string): Promise<void> {
  try {
    const { fsWrite } = await import('./storageService');
    const ranges = _compactions.get(sessionId);
    if (ranges?.length) {
      await fsWrite(
        COMPACTION_STORAGE_KEY_PREFIX + sessionId + '.json',
        JSON.stringify(ranges),
      );
      // Set a local flag so loadCompactions can skip the read for sessions
      // that have never been compacted, avoiding a 404 in the network tab.
      try {
        localStorage.setItem(`__compaction_exists_${sessionId}`, '1');
      } catch { /* ignore */ }
    }
  } catch {
    // Non-critical — compaction can be recomputed
  }
}

/**
 * Load persisted compactions for a session.
 * Uses a localStorage flag to skip the read entirely for sessions that have never
 * been compacted — this avoids generating a 404 in the network tab.
 * Also skips when the user isn't authenticated — compactions are meaningless for guests.
 */
export async function loadCompactions(sessionId: string): Promise<void> {
  // Skip for unauthenticated users — compactions are only persisted for signed-in users.
  // This avoids 'Missing authentication token' network errors.
  try {
    const { isSignedIn } = await import('./authService');
    if (!isSignedIn()) return;
  } catch {
    return; // If authService can't be loaded, skip safely
  }

  // If no compaction file was ever persisted for this session, skip the read.
  // This avoids an unnecessary 404 in the network tab.
  const compactionExists = localStorage.getItem(`__compaction_exists_${sessionId}`);
  if (!compactionExists) return;

  try {
    const { fsReadText } = await import('./storageService');
    const path = COMPACTION_STORAGE_KEY_PREFIX + sessionId + '.json';
    const raw = await fsReadText(path);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        _compactions.set(sessionId, parsed);
      }
    }
  } catch {
    // File not found or parse error — compaction can be recomputed.
    // If the file was somehow lost, clear the flag so we don't keep trying.
    try {
      localStorage.removeItem(`__compaction_exists_${sessionId}`);
    } catch { /* ignore */ }
  }
}

// ─── Listeners ───

/**
 * Subscribe to compaction events (for UI notifications).
 */
export function onCompactionEvent(fn: (event: CompactionEvent) => void): () => void {
  _compactionListeners.add(fn);
  return () => _compactionListeners.delete(fn);
}

function notifyListeners(event: CompactionEvent): void {
  _compactionListeners.forEach((fn) => fn(event));
}

// ─── Session Cleanup ───

/**
 * Clear all compaction state for a session.
 */
export function clearCompactions(sessionId: string): void {
  _compactions.delete(sessionId);
  try {
    localStorage.removeItem(`__compaction_exists_${sessionId}`);
  } catch { /* ignore */ }
}

/**
 * Reset all compaction state (for session reset).
 */
export function resetCompactions(): void {
  _compactions.clear();
  // Remove all compaction flags from localStorage to avoid stale accumulation
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith('__compaction_exists_')) {
        localStorage.removeItem(key);
      }
    }
  } catch { /* ignore */ }
}
