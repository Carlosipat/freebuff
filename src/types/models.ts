/** Intent categories for automatic model routing */
export type Intent =
  | 'web_search'
  | 'research'
  | 'coding'
  | 'image_vision'
  | 'image_generation'
  | 'reasoning'
  | 'translation'
  | 'long_document'
  | 'fast_chat'
  | 'hacking'
  | 'agentic_conversation'
  | 'creative_writing'
  | 'automation'
  | 'general';

/** Provider name for AI models */
export type ModelProvider =
  | 'claude'
  | 'openai'
  | 'google'
  | 'xai'
  | 'deepseek'
  | 'qwen'
  | 'meta'
  | 'mistral'
  | 'openrouter'
  | 'glm'
  | 'perplexity'
  | 'nvidia'
  | 'moonshot'
  | 'poolside'
  | 'inclusionai'
  | 'nex-agi'
  | 'ideogram'
  | 'nousresearch'
  | 'undi95'
  | 'cohere'
  | 'liquid'
  | 'cognitivecomputations'
  | 'ibm'
  | 'rekaai'
  | 'bytedance'
  | 'stepfun'
  | 'other';

/** A model entry in the registry */
export interface ModelEntry {
  id: string;
  name: string;
  category: 'best' | 'fast' | 'coding' | 'vision' | 'reasoning' | 'translation' | 'long' | 'image_generation' | 'free';
  vision: boolean;
  context: number;
  /** Provider name for grouping/filtering */
  provider?: ModelProvider;
  /** Alternative model IDs that map to this model */
  aliases?: string[];
  /** Maximum output tokens */
  maxTokens?: number;
  /** Optional Puter-specific model identifier if different from id */
  puterId?: string;
  /** Per-token pricing display string, e.g. "$3.00 / $15.00 per 1M tokens" */
  pricing?: string;
}

/**
 * Speed mode for AI inference — controls model selection for faster vs deeper responses.
 * Analogous to Anthropic's `speed: "fast" | "standard"` parameter.
 * Puter.js doesn't have a native speed parameter, so speed is controlled through
 * model selection: flash/lite models = fast, premium models = standard.
 *
 * - 'fast': Uses lightweight/flash models for faster token generation
 * - 'standard': Uses premium/deeper models for higher quality (default)
 */
export type ModelSpeed = 'fast' | 'standard';

/** Result from automatic model routing */
export interface RouteResult {
  model: string;
  modelName: string;
  intent: Intent;
  reason: string;
  hasVision: boolean;
  supportsStreaming: boolean;
  /** Which speed mode was selected for this route (fast = flash/lite, standard = premium) */
  modelSpeed?: ModelSpeed;
}

/** Human-readable labels and icons for each intent */
export const INTENT_META: Record<Intent, { label: string; icon: string; short: string }> = {
  web_search:     { label: 'web search',     icon: '🔍', short: 'Search' },
  coding:         { label: 'coding',         icon: '💻', short: 'Code' },
  image_vision:   { label: 'vision',         icon: '👁', short: 'Vision' },
  reasoning:      { label: 'reasoning',      icon: '🧠', short: 'Reason' },
  translation:    { label: 'translation',    icon: '🌐', short: 'Translate' },
  long_document:  { label: 'long document',  icon: '📄', short: 'Long doc' },
  fast_chat:      { label: 'fast chat',      icon: '⚡', short: 'Fast' },
  research:       { label: 'deep research',  icon: '🔬', short: 'Research' },
  image_generation: { label: 'image gen',    icon: '🎨', short: 'Image' },
  hacking:        { label: 'uncensored',          icon: '🛡️', short: 'Uncensored' },
  agentic_conversation: { label: 'agentic',   icon: '🤖', short: 'Agent' },
  creative_writing: { label: 'creative',      icon: '✍️', short: 'Creative' },
  automation:     { label: 'automation',      icon: '⚙️', short: 'Auto' },
  general:        { label: 'general',        icon: '✨', short: 'General' },
};

/** Model usage stat entry for tracking */
export interface ModelUsageStat {
  intent: Intent;
  model: string;
  count: number;
}

/**
 * Reasoning effort levels for controlling AI thinking depth.
 * Passed to puter.ai.chat() via the reasoning_effort option.
 * - none: no reasoning/thinking, direct response
 * - low: minimal reasoning
 * - medium: balanced reasoning (default)
 * - high: thorough reasoning
 * - xhigh: maximum reasoning depth
 */
export type ReasoningEffort = 'none' | 'low' | 'medium' | 'high' | 'xhigh';

/** Provider display metadata */
export const PROVIDER_META: Record<ModelProvider, { label: string; icon: string; color: string }> = {
  claude:    { label: 'Anthropic',    icon: '🟣', color: '#d97706' },
  openai:    { label: 'OpenAI',       icon: '🔵', color: '#3b82f6' },
  google:    { label: 'Google',       icon: '🟢', color: '#22c55e' },
  xai:       { label: 'xAI',          icon: '⚫', color: '#a855f7' },
  deepseek:  { label: 'DeepSeek',     icon: '🔘', color: '#06b6d4' },
  qwen:      { label: 'Qwen',         icon: '🟡', color: '#eab308' },
  meta:      { label: 'Meta',         icon: '🔵', color: '#2563eb' },
  mistral:   { label: 'Mistral',      icon: '🟣', color: '#8b5cf6' },
  openrouter: { label: 'OpenRouter',   icon: '🔄', color: '#f97316' },
  glm:        { label: 'GLM',          icon: '🟩', color: '#10b981' },
  perplexity: { label: 'Perplexity',   icon: '🔍', color: '#06b6d4' },
  nvidia:     { label: 'NVIDIA',       icon: '🟢', color: '#76b900' },
  moonshot:   { label: 'Moonshot AI',  icon: '🌙', color: '#f59e0b' },
  poolside:   { label: 'Poolside',     icon: '🏊', color: '#3b82f6' },
  inclusionai:{ label: 'Inclusion AI', icon: '🔷', color: '#8b5cf6' },
  'nex-agi':  { label: 'Nex AGI',     icon: '🌀', color: '#10b981' },
  ideogram:   { label: 'Ideogram',     icon: '🎨', color: '#ec4899' },
  cohere:      { label: 'Cohere',        icon: '🔷', color: '#3b82f6' },
  liquid:      { label: 'Liquid',         icon: '💧', color: '#06b6d4' },
  cognitivecomputations: { label: 'Cognitive Computations', icon: '🧩', color: '#f59e0b' },
  nousresearch:{ label: 'Nous Research',  icon: '🧠', color: '#a855f7' },
  undi95:      { label: 'Undi95',         icon: '🎭', color: '#ec4899' },
  ibm:         { label: 'IBM',            icon: '🔷', color: '#0062FF' },
  rekaai:      { label: 'Reka AI',        icon: '🔶', color: '#f97316' },
  bytedance:   { label: 'ByteDance',      icon: '🎵', color: '#f43f5e' },
  stepfun:     { label: 'StepFun',        icon: '🦶', color: '#8b5cf6' },
  other:       { label: 'Other',          icon: '⚙️', color: '#6b7280' },
};
