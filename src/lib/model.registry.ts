import type { ModelEntry } from '@/types/models';

/**
 * Pruned model registry — models available across all modes.
 * Normal mode uses DeepSeek V4 Flash. Uncensored/hacking mode uses
 * intent-based routing across the NousResearch and Qwen model suite.
 */
export const MODEL_REGISTRY: ModelEntry[] = [
  // ── Default ──
  { id: 'deepseek/deepseek-v4-flash',       name: 'DeepSeek V4 Flash',        provider: 'deepseek',    category: 'fast', vision: false, context: 1000000, maxTokens: 8192,   pricing: '$0.15 / $0.60 per 1M tokens' },

  // ── Available in incognito mode ──
  { id: 'anthropic/claude-haiku-4-5',       name: 'Claude Haiku 4.5',         provider: 'claude',      category: 'fast', vision: true,  context: 200000,   maxTokens: 8192,   pricing: '$1.00 / $5.00 per 1M tokens' },

  // ── General Chat Models ──
  { id: 'bytedance-seed/seed-2.0-mini',    name: 'Seed 2.0 Mini',             provider: 'bytedance',   category: 'fast', vision: false, context: 128000,   maxTokens: 8192,   pricing: 'Varies' },
  { id: 'stepfun/step-3.5-flash',          name: 'Step 3.5 Flash',             provider: 'stepfun',     category: 'fast', vision: false, context: 128000,   maxTokens: 8192,   pricing: 'Varies' },

  // ── Uncensored / Hacking Mode Models ──
  // Image Creation/Edit
  { id: 'qwen/qwen-image-2.0-pro',          name: 'Qwen Image 2.0 Pro',       provider: 'qwen',        category: 'image_generation', vision: false, context: 32000,    maxTokens: 4096,   pricing: 'Varies' },

  // Document parsing & legal text
  { id: 'nousresearch/hermes-4-405b',       name: 'Hermes 4 405B',            provider: 'nousresearch', category: 'long',   vision: false, context: 128000,   maxTokens: 16384,  pricing: 'Varies' },

  // Agentic conversations & multi-turn
  { id: 'nousresearch/hermes-3-llama-3.1-70b',  name: 'Hermes 3 Llama 3.1 70B',  provider: 'nousresearch', category: 'reasoning', vision: false, context: 128000, maxTokens: 16384, pricing: 'Varies' },

  // Frontier uncensored reasoning
  { id: 'nousresearch/hermes-3-llama-3.1-405b', name: 'Hermes 3 Llama 3.1 405B', provider: 'nousresearch', category: 'best', vision: false, context: 128000, maxTokens: 16384, pricing: 'Varies' },

  // Creative storytelling & roleplay
  { id: 'undi95/remm-slerp-l2-13b',         name: 'Remm Slerp L2 13B',        provider: 'undi95',      category: 'reasoning', vision: false, context: 32000,    maxTokens: 8192,   pricing: 'Varies' },

  // Fast uncensored chat
  { id: 'inclusionai/ling-2.6-flash',       name: 'Ling 2.6 Flash',           provider: 'inclusionai', category: 'fast',   vision: false, context: 128000,   maxTokens: 8192,   pricing: 'Varies' },

  // Edge uncensored reasoning & automation
  { id: 'rekaai/reka-edge',                 name: 'Reka Edge',                 provider: 'rekaai',      category: 'reasoning', vision: false, context: 128000,   maxTokens: 8192,   pricing: 'Varies' },

  // ── Uncensored Default — 1M context, unrestricted ──
  { id: 'meta-llama/llama-4-scout',         name: 'Llama 4 Scout',               provider: 'meta',        category: 'best',   vision: false, context: 1000000,  maxTokens: 16384,  pricing: 'Free (1M ctx)' },

  // ── Coding & Enterprise Models ──
  // IBM Granite — enterprise-grade code generation & general purpose
  { id: 'ibm-granite/granite-4.1-8b',       name: 'Granite 4.1 8B',              provider: 'ibm',         category: 'coding', vision: false, context: 128000,   maxTokens: 8192,   pricing: 'Varies' },

  // ── Compact / Edge Models ──
  // Lightweight multimodal with vision — runs on consumer hardware
  { id: 'mistralai/ministral-3b-2512',      name: 'Ministral 3B',                 provider: 'mistral',     category: 'vision', vision: true,  context: 131072,   maxTokens: 131072, pricing: '$0.04 / $0.04 per 1M tokens' },

  // ── Free Tier Models (uncensored mode budget option) ──
  // Agent Workflows
  { id: 'nex-agi/nex-n2-pro:free',                 name: 'Nex AGI N2 Pro (Free)',                provider: 'nex-agi',              category: 'free', vision: false, context: 32000,   maxTokens: 8192,  pricing: 'Free' },

  // All-in-One Media Scan
  { id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', name: 'Nemotron 3 Nano Omni 30B (Free)', provider: 'nvidia',            category: 'free', vision: true,  context: 128000,  maxTokens: 4096,  pricing: 'Free' },

  // Input/Output Safety Filter
  { id: 'nvidia/nemotron-3.5-content-safety:free', name: 'Nemotron 3.5 Content Safety (Free)',    provider: 'nvidia',               category: 'free', vision: false, context: 32000,   maxTokens: 2048,  pricing: 'Free' },
];

/** Get a model entry by id */
export function getModel(id: string): ModelEntry | undefined {
  return MODEL_REGISTRY.find(m => m.id === id);
}

/** Get all models in a given category */
export function getModelsByCategory(category: ModelEntry['category']): ModelEntry[] {
  return MODEL_REGISTRY.filter(m => m.category === category);
}

/** Get all models from a given provider */
export function getModelsByProvider(provider: string): ModelEntry[] {
  return MODEL_REGISTRY.filter(m => m.provider === provider);
}

/** Check if a model ID is known and valid */
export function isValidModel(id: string): boolean {
  return MODEL_REGISTRY.some(m => m.id === id);
}

/** Get the display name for a model ID */
export function getModelName(id: string): string {
  return getModel(id)?.name || id;
}

/** Get the provider icon/label for a model */
export function getModelProvider(id: string): string | undefined {
  return getModel(id)?.provider;
}

/** Get all unique providers in the registry */
export function getUniqueProviders(): string[] {
  const providers = new Set<string>();
  for (const m of MODEL_REGISTRY) {
    if (m.provider) providers.add(m.provider);
  }
  return Array.from(providers);
}
