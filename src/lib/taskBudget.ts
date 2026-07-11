/**
 * taskBudget.ts — Puter.js equivalent of Anthropic's task_budget feature.
 *
 * Task budgets give the model an advisory token budget for a full agentic loop
 * (spanning thinking, tool calls, tool results, and output). The model sees a
 * budget guidance prompt and uses it to self-regulate — prioritizing work and
 * finishing gracefully as the budget is consumed.
 *
 * Since Puter.js does NOT expose a server-side task_budget parameter or a
 * server-side countdown marker, this module implements the equivalent patterns
 * client-side:
 *   1. Budget guidance injected into system prompts so the model can self-regulate
 *   2. Client-side token tracking across multi-turn agentic loops
 *   3. Budget state that can be carried across context compaction via `remaining`
 *
 * Key patterns adapted from Anthropic's reference:
 * - `total` + `remaining` budget model (like Anthropic's `task_budget: {type: "tokens", total, remaining}`)
 * - Budget guidance injection (equivalent to Anthropic's server-side countdown marker)
 * - Graceful consumption: the model is told the budget so it can pace itself
 * - Compaction awareness: `remaining` carries budget across context rewrites
 * - Advisory, not enforced: the model may occasionally exceed the budget (like Anthropic's)
 *
 * @example
 * const tracker = createTaskBudgetTracker({ total: 64000 });
 *
 * // Before the first API call, inject guidance
 * const guidance = tracker.buildGuidance();
 * systemMessages.push({ role: 'system', content: guidance });
 *
 * // After each turn, record spend
 * tracker.recordTurn(outputTokens, toolResultTokens);
 *
 * // Check if budget is depleted
 * if (tracker.isDepleted()) {
 *   // End the loop gracefully
 * }
 *
 * // Carry budget across compaction
 * const compactedTracker = createTaskBudgetTracker({
 *   total: tracker.budget.total,
 *   remaining: tracker.remaining(),
 * });
 */

import type { TaskBudget, TaskBudgetTracker } from '@/types';

// ─── Token Estimation (chars / token ratio) ───

/**
 * Rough token estimation for text content.
 * Uses ~4 characters per token, which is a reasonable average for
 * mixed text (code + prose). This matches the same heuristic used
 * in aiService.ts for response analysis.
 */
export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

/**
 * Estimate tokens in a JSON-stringified object.
 * Useful for estimating the token cost of attaching a tool result or structured data.
 */
export function estimateObjectTokens(obj: unknown): number {
  try {
    return estimateTokenCount(JSON.stringify(obj));
  } catch {
    return 0;
  }
}

/**
 * Estimate tokens from an array of chat messages (with roles and content).
 */
export function estimateMessagesTokens(
  messages: Array<{ role?: string; content?: unknown }>
): number {
  let total = 0;
  for (const msg of messages) {
    const roleTokens = estimateTokenCount(msg.role || '');
    const contentTokens = typeof msg.content === 'string'
      ? estimateTokenCount(msg.content)
      : estimateObjectTokens(msg.content);
    // Add overhead for message structure (~4 tokens per message wrapper)
    total += roleTokens + contentTokens + 4;
  }
  return total;
}

// ─── Budget Guidance ───

/**
 * Budget thresholds that trigger different guidance messages.
 * Mimics the model's sense of urgency as the budget depletes.
 */
const BUDGET_THRESHOLDS = {
  /** When remaining > 50%: standard guidance */
  HEALTHY: 0.5,
  /** When remaining between 25-50%: moderate guidance */
  MODERATE: 0.25,
  /** When remaining between 10-25%: warning guidance */
  WARNING: 0.1,
  /** When remaining < 10%: critical guidance */
  CRITICAL: 0,
};

/**
 * Build a budget guidance system prompt snippet for the given budget state.
 * Informs the model about its remaining token budget so it can self-regulate,
 * Analogous to Anthropic's server-side countdown marker that the model sees
 * but is not returned in the API response.
 *
 * The guidance adapts to the budget state:
 * - High remaining (>50%): brief awareness
 * - Moderate (25-50%): pace yourself slightly
 * - Warning (10-25%): be efficient, wrap up non-essential work
 * - Critical (<10%): finish gracefully, summarize findings
 *
 * Returns undefined if no budget is set (no guidance to inject).
 */
export function buildBudgetGuidance(
  budget: TaskBudget,
): string | undefined {
  const total = budget.total;
  const remaining = budget.remaining ?? total;
  const percentRemaining = remaining / total;

  if (total <= 0) return undefined;

  // Build a concise budget guidance prompt
  const parts: string[] = [
    '=== TOKEN BUDGET ===',
  ];

  if (percentRemaining > BUDGET_THRESHOLDS.HEALTHY) {
    parts.push(
      `You have approximately ${remaining.toLocaleString()} tokens remaining out of ${total.toLocaleString()} total for this task.`,
      'Work efficiently and aim to complete the core objectives within this budget.',
    );
  } else if (percentRemaining > BUDGET_THRESHOLDS.MODERATE) {
    parts.push(
      `You have approximately ${remaining.toLocaleString()} tokens remaining out of ${total.toLocaleString()} total for this task.`,
      `The budget is being consumed at a moderate pace. Be mindful of token usage and prioritize the most impactful work.`,
    );
  } else if (percentRemaining > BUDGET_THRESHOLDS.WARNING) {
    parts.push(
      `⚠️ You have approximately ${remaining.toLocaleString()} tokens remaining out of ${total.toLocaleString()} total for this task.`,
      `The budget is running low. Focus on completing the most critical objectives and begin wrapping up.`,
      `If you cannot finish everything, summarize what was accomplished and what remains.`,
    );
  } else {
    parts.push(
      `🚨 You have approximately ${remaining.toLocaleString()} tokens remaining out of ${total.toLocaleString()} total for this task.`,
      `The budget is nearly depleted. Finish your current work as efficiently as possible.`,
      `Provide a final summary of what was accomplished and note any remaining work for the user.`,
    );
  }

  parts.push('=== END TOKEN BUDGET ===');
  return parts.join('\n');
}

// ─── Budget Tracker ───

/**
 * Minimum recommended budget (Anthropic's minimum is 20,000 tokens).
 * A budget below this may cause the model to refuse or scope down aggressively.
 */
export const MINIMUM_BUDGET = 20_000;

/**
 * Default budget for general agentic tasks: 64,000 tokens.
 * This gives the model enough room for several turns of thinking + tool use.
 */
export const DEFAULT_BUDGET_TOTAL = 64_000;

/**
 * Create a task budget tracker.
 *
 * The tracker manages an advisory token budget across a multi-turn agentic loop.
 * It provides budget guidance for system prompt injection, tracks spend per turn,
 * and reports budget state.
 *
 * @param budget - The budget configuration. If empty, creates a default 64K budget.
 *
 * @example
 * // Basic usage
 * const tracker = createTaskBudgetTracker({ total: 64000 });
 * systemMessages.push({ role: 'system', content: tracker.buildGuidance()! });
 *
 * // After each turn
 * tracker.recordTurn(outputTokens, toolResultTokens);
 *
 * // Check state
 * console.log(tracker.percentUsed() + '% used');
 * if (tracker.isDepleted()) { /* wrap up *\\/ }
 *
 * // Carry across compaction
 * const resumed = createTaskBudgetTracker({
 *   total: tracker.budget.total,
 *   remaining: tracker.remaining(),
 * });
 */
export function createTaskBudgetTracker(budget?: Partial<TaskBudget>): TaskBudgetTracker {
  const total = budget?.total ?? DEFAULT_BUDGET_TOTAL;
  const remaining = budget?.remaining ?? total;

  // Ensure remaining doesn't exceed total or go below 0
  const clampedRemaining = Math.max(0, Math.min(remaining, total));

  let _remaining = clampedRemaining;

  const tracker: TaskBudgetTracker = {
    budget: {
      total,
      remaining: _remaining,
    },

    recordTurn(outputTokens: number, toolResultTokens: number = 0): void {
      const spend = Math.max(0, outputTokens) + Math.max(0, toolResultTokens);
      _remaining = Math.max(0, _remaining - spend);
      tracker.budget.remaining = _remaining;
    },

    remaining(): number {
      return _remaining;
    },

    isDepleted(): boolean {
      return _remaining <= 0;
    },

    percentUsed(): number {
      if (total <= 0) return 100;
      return Math.round(((total - _remaining) / total) * 100);
    },

    buildGuidance(): string | undefined {
      return buildBudgetGuidance({
        total,
        remaining: _remaining,
      });
    },
  };

  return tracker;
}
