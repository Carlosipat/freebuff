/**
 * thoughtService.ts — Extended Thinking Service
 *
 * Tier 1 (Frontend-Only) feature that enables extended reasoning by injecting
 * structured thinking prompts into the system context. Works alongside Puter's
 * native `reasoning_effort` parameter, adding prompt-level guidance for models
 * that handle extended thinking at the instruction level.
 *
 * Model-specific behavior:
 * - DeepSeek V4 Flash: Benefits from chain-of-thought prefix prompting
 * - Claude Haiku: Capable of extended thinking, cap budget to low/medium
 * - Llama 4 Scout: Similar to DeepSeek, CoT prompting works well
 */

import { getModel } from '@/lib/model.registry';

// ─── Types ───

export type ThoughtBudget = 'low' | 'medium' | 'high';

export interface ExtendedThinkingConfig {
  /** Master toggle for extended thinking */
  enabled: boolean;
  /** Token budget for thinking (low=50-100, medium=200-300, high=500+) */
  budget: ThoughtBudget;
  /** Whether to show the thinking process to the user in the UI */
  visible: boolean;
}

// ─── Budget Descriptions ───

const BUDGET_INSTRUCTIONS: Record<ThoughtBudget, string> = {
  low: 'Spend 50-100 tokens thinking through this before responding. Be concise but deliberate.',
  medium: 'Spend 200-300 tokens analyzing this carefully. Consider multiple angles before responding.',
  high: 'Spend 500+ tokens deeply reasoning about this before responding. Explore edge cases, trade-offs, and alternatives thoroughly.',
};

// ─── Thinking Template ───

function buildThinkingTemplate(userMessage: string, budget: ThoughtBudget, visible: boolean): string {
  const visibilityNote = visible
    ? 'The user CAN see your thinking process — show your reasoning transparently.'
    : 'The user will NOT see your thinking process — thinking is internal only.';

  return [
    `<EXTENDED_THINKING>`,
    `Budget: ${BUDGET_INSTRUCTIONS[budget]}`,
    `Visible to User: ${visible}`,
    visibilityNote,
    `</EXTENDED_THINKING>`,
    '',
    `User Message: ${userMessage}`,
    '',
    'Before responding, spend time thinking through:',
    '1. What is being asked? Understand the core request and any implicit sub-requests.',
    '2. What knowledge do I need? Identify relevant domain knowledge, context, and constraints.',
    '3. What are edge cases? Consider boundary conditions, failure modes, and unusual inputs.',
    '4. What is the best approach? Weigh options, select the most appropriate method, and justify your choice.',
  ].join('\n');
}

// ─── Model-Specific Budget Caps ───

/**
 * Apply model-specific caps to the thinking budget.
 * Claude Haiku has limited reasoning capability — cap at medium.
 * DeepSeek V4 and Llama 4 Scout can handle full budgets.
 */
function capBudgetForModel(budget: ThoughtBudget, model?: string): ThoughtBudget {
  if (!model) return budget;

  const entry = getModel(model);
  const provider = entry?.provider;

  // Claude Haiku: cap at medium — Haiku is built for speed, not deep reasoning
  if (provider === 'claude') {
    if (budget === 'high') return 'medium';
    return budget;
  }

  // DeepSeek and Meta Llama: full budget support
  // DeepSeek V4 Flash benefits from CoT-style extended thinking
  // Llama 4 Scout has 16K maxTokens — can handle high budgets
  return budget;
}

/**
 * Get a chain-of-thought prefix appropriate for the model.
 * DeepSeek and Llama models benefit from explicit CoT prompting.
 */
function getCotPrefix(model?: string): string {
  if (!model) return '';

  const entry = getModel(model);
  const provider = entry?.provider;

  if (provider === 'deepseek' || provider === 'meta') {
    return 'Let me think step by step:\n\n';
  }

  // Claude Haiku doesn't need explicit CoT prefix — handles it naturally
  return '';
}

// ─── Main API ───

/**
 * Build a default ExtendedThinkingConfig.
 * Enabled by default with medium budget, visible thinking.
 */
export function getDefaultThinkingConfig(): ExtendedThinkingConfig {
  return {
    enabled: true,
    budget: 'medium',
    visible: true,
  };
}

/**
 * Inject extended thinking instructions into the user message.
 * Combines model-specific budget capping, CoT prefixes, and
 * the structured thinking template.
 *
 * @param userMessage - The original user message
 * @param config - Extended thinking configuration
 * @param model - Optional model ID for model-specific adjustments
 * @returns Augmented message with injected thinking instructions
 */
export function injectExtendedThinkingPrompt(
  userMessage: string,
  config: ExtendedThinkingConfig,
  model?: string,
): string {
  if (!config.enabled) return userMessage;

  const cappedBudget = capBudgetForModel(config.budget, model);
  const cotPrefix = getCotPrefix(model);
  const template = buildThinkingTemplate(userMessage, cappedBudget, config.visible);

  return `${cotPrefix}${template}`;
}

/**
 * Get the thinking budget instruction string for a given budget level.
 * Useful for system prompt injection when you want to guide the model
 * without wrapping the user's message.
 */
export function getThinkingBudgetInstruction(budget: ThoughtBudget, model?: string): string {
  const capped = capBudgetForModel(budget, model);
  return BUDGET_INSTRUCTIONS[capped];
}

/**
 * Determine if extended thinking is compatible with the given model.
 * Returns false for models known to have poor extended thinking support.
 */
export function isThinkingCompatible(model?: string): boolean {
  if (!model) return true;

  const entry = getModel(model);
  if (!entry) return true;

  // All three models support extended thinking at some level
  // Only the budget varies (handled by capBudgetForModel)
  return true;
}
