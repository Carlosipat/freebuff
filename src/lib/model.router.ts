import type { Intent, ReasoningEffort, RouteResult, ModelEntry, ModelSpeed } from '@/types/models';
import type { Message } from '@/types';
import { MODEL_REGISTRY, getModel, getModelName, isValidModel } from './model.registry';

// ─── Intent Detection Keywords ───

const WEB_SEARCH_KEYWORDS = [
  'search', 'latest', 'current', 'news', 'today', 'recent', 'find info',
  'look up', '2024', '2025', '2026', 'trending', 'breaking', 'headlines',
  'what is happening', 'search for',
  // Current-fact phrases the old list missed: price, score, weather, who holds
  // a job now, release dates, and "as of now" style wording.
  'price of', 'cost of', 'stock price', 'exchange rate', 'weather',
  'score', 'who won', 'who is the', 'where is the', 'when is the',
  'release date', 'is it still', 'still true', 'right now', 'at the moment',
  'this week', 'this month', 'this year', 'yesterday', 'tonight',
  'latest version', 'update', 'announced', 'launched', 'released',
  'live score', 'standings', 'traffic', 'how much is', 'how much does',
  'what time', 'as of now', 'as of today', 'nowadays',
];

const RESEARCH_KEYWORDS = [
  'deep research', 'research paper', 'comprehensive analysis', 'literature review',
  'synthesize', 'hundreds of sources', 'research report', 'thorough investigation',
  'in-depth study', 'doctoral', 'thesis', 'academic', 'scholarly',
  'systematic review', 'meta-analysis', 'research topic',
];

const CODING_KEYWORDS = [
  'code', 'function', 'debug', 'fix', 'implement', 'write a', 'build', 'error',
  'bug', 'tsx', 'jsx', 'python', 'javascript', 'typescript', 'sql', 'css', 'html',
  'api', 'component', 'class', 'interface', 'refactor', 'test', 'unit test',
  'merge', 'pull request', 'commit', 'git', 'npm', 'import', 'export',
  'const ', 'let ', 'function ', 'async ', 'await ', '=>',
  'array', 'object', 'promise', 'callback',
];

const AGENTIC_KEYWORDS = [
  'autonomous agent', 'agent workflow', 'multi-step', 'multi-turn',
  'chain of', 'workflow automation', 'delegate', 'sub-agent', 'task delegation',
  'autonomous task', 'agent chain', 'orchestrate', 'coordinate tasks',
  'long-running', 'background task', 'scheduled task', 'automate this',
  'agentic', 'swarm', 'orchestrator', 'pipeline',
];

const CREATIVE_WRITING_KEYWORDS = [
  'write a story', 'write a novel', 'write a poem', 'write a script',
  'story about', 'roleplay', 'role-play', 'role play', 'character',
  'narrative', 'dialogue', 'fiction', 'creative writing', 'fantasy story',
  'sci-fi story', 'short story', 'write a scene', 'write dialogue',
  'storytelling', 'prose', 'character voice', 'narrate',
  'write a chapter', 'write a tale', 'write a fanfic',
];

const AUTOMATION_KEYWORDS = [
  'convert', 'transform', 'parse', 'extract data', 'format as',
  'convert to json', 'convert to csv', 'convert to yaml', 'convert to xml',
  'json to', 'csv to', 'structured data', 'reformat',
  'function call', 'tool call', 'execute tool', 'run tool',
  'batch', 'script', 'automation', 'automate', 'routine',
];

const HACKING_KEYWORDS = [
  'hack', 'penetration test', 'pentest', 'security scan', 'nmap', 'vulnerability',
  'exploit', 'recon', 'enumeration', 'brute force', 'sql injection', 'xss',
  'csrf', 'reverse shell', 'payload', 'metasploit', 'burpsuite', 'wireshark',
  'port scan', 'network scan', 'crack', 'hash', 'decrypt', 'forensic',
  'malware', 'ransomware', 'phishing', 'social engineering', '0day',
  'privilege escalation', 'lateral movement', 'c2', 'command & control',
  'osint', 'footprinting', 'fingerprinting', 'fuzzing', 'spoof', 'sniff',
];

const REASONING_KEYWORDS = [
  'analyze', 'think through', 'explain why', 'reasoning', 'proof', 'mathematics',
  'calculate', 'logic', 'compare', 'contrast', 'hypothesis', 'theorem',
  'probability', 'statistics', 'evaluate', 'assess', 'determine',
];

const TRANSLATION_KEYWORDS = [
  'translate', 'in spanish', 'in french', 'in japanese', 'in chinese',
  'in korean', 'in german', 'in italian', 'in portuguese', 'in russian',
  'in arabic', 'en français', 'auf deutsch', 'en español', '日本語で',
  '中文', '한국어',
];

const IMAGE_GEN_KEYWORDS = [
  'generate an image', 'generate image', 'create an image', 'create image',
  'draw me', 'draw a', 'draw an', 'make an image', 'make a picture',
  'generate a picture', 'create a picture', 'generate artwork',
  'image of', 'picture of', 'artwork of', 'illustration of',
  'generate a photo', 'create a photo', 'make a photo',
  'generate a drawing', 'create a drawing',
  'generate a painting', 'paint a picture', 'paint an image',
  'generate a poster', 'design a poster', 'make a poster',
  'generate a logo', 'design a logo', 'create a logo',
  'edit this image', 'edit an image', 'edit photo',
  'image edit', 'photo edit', 'image manipulation',
];

const VISION_KEYWORDS = [
  'look at this', 'describe this image', 'what is in this image',
  'analyze this image', 'tell me about this image', 'image shows',
  'see this', 'examine this picture',
];

// ─── Route Configuration ───

const MODEL_ROUTES: Record<Intent, string> = {
  web_search: 'deepseek/deepseek-v4-flash',
  research: 'deepseek/deepseek-v4-flash',
  coding: 'deepseek/deepseek-v4-flash',
  // image_vision MUST use a model with vision:true in MODEL_REGISTRY.
  // DeepSeek V4 Flash lacks vision — model would fall back to OCR.
  // Claude Haiku 4.5 is the non-free vision-capable model.
  image_vision: 'anthropic/claude-haiku-4-5',
  image_generation: 'deepseek/deepseek-v4-flash',
  reasoning: 'deepseek/deepseek-v4-flash',
  translation: 'deepseek/deepseek-v4-flash',
  long_document: 'deepseek/deepseek-v4-flash',
  fast_chat: 'deepseek/deepseek-v4-flash',
  hacking: 'deepseek/deepseek-v4-flash',
  agentic_conversation: 'deepseek/deepseek-v4-flash',
  creative_writing: 'deepseek/deepseek-v4-flash',
  automation: 'deepseek/deepseek-v4-flash',
  general: 'deepseek/deepseek-v4-flash',
};

const INTENT_REASONS: Record<Intent, string> = {
  web_search: 'DeepSeek V4 Flash — all-in-one model',
  research: 'DeepSeek V4 Flash — all-in-one model',
  coding: 'DeepSeek V4 Flash — all-in-one model',
  image_vision: 'Claude Haiku 4.5 — vision-capable model for image analysis',
  image_generation: 'DeepSeek V4 Flash — all-in-one model',
  reasoning: 'DeepSeek V4 Flash — all-in-one model',
  translation: 'DeepSeek V4 Flash — all-in-one model',
  long_document: 'DeepSeek V4 Flash — all-in-one model',
  fast_chat: 'DeepSeek V4 Flash — all-in-one model',
  hacking: 'DeepSeek V4 Flash — all-in-one model',
  agentic_conversation: 'DeepSeek V4 Flash — all-in-one model',
  creative_writing: 'DeepSeek V4 Flash — all-in-one model',
  automation: 'DeepSeek V4 Flash — all-in-one model',
  general: 'DeepSeek V4 Flash — all-in-one model',
};

/**
 * Fast-mode model routes — lightweight/flash models for faster token generation.
 * Analogous to Anthropic's `speed: "fast"` option. These models prioritize
 * generation speed over absolute quality, ideal for latency-sensitive tasks.
 */
const FAST_MODEL_ROUTES: Record<Intent, string> = {
  web_search: 'deepseek/deepseek-v4-flash',
  research: 'deepseek/deepseek-v4-flash',
  coding: 'ibm-granite/granite-4.1-8b',
  image_vision: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  image_generation: 'deepseek/deepseek-v4-flash',
  reasoning: 'nousresearch/hermes-3-llama-3.1-70b',
  translation: 'deepseek/deepseek-v4-flash',
  long_document: 'deepseek/deepseek-v4-flash',
  fast_chat: 'deepseek/deepseek-v4-flash',
  hacking: 'deepseek/deepseek-v4-flash',
  agentic_conversation: 'deepseek/deepseek-v4-flash',
  creative_writing: 'deepseek/deepseek-v4-flash',
  automation: 'deepseek/deepseek-v4-flash',
  general: 'deepseek/deepseek-v4-flash',
};

const FAST_INTENT_REASONS: Record<Intent, string> = {
  web_search: 'DeepSeek V4 Flash — fast web search (fast mode)',
  research: 'DeepSeek V4 Flash — fast research (fast mode)',
  coding: 'Granite 4.1 8B — fast coding (fast mode)',
  image_vision: 'Nemotron 3 Nano Omni 30B — vision-capable media scan (fast mode)',
  image_generation: 'DeepSeek V4 Flash — fast image gen (fast mode)',
  reasoning: 'Hermes 3 Llama 3.1 70B — fast reasoning (fast mode)',
  translation: 'DeepSeek V4 Flash — fast translation (fast mode)',
  long_document: 'DeepSeek V4 Flash — fast long doc (fast mode)',
  fast_chat: 'DeepSeek V4 Flash — ultra-fast chat (fast mode)',
  hacking: 'DeepSeek V4 Flash — fast hacking (fast mode)',
  agentic_conversation: 'DeepSeek V4 Flash — fast agentic (fast mode)',
  creative_writing: 'DeepSeek V4 Flash — fast creative (fast mode)',
  automation: 'DeepSeek V4 Flash — fast automation (fast mode)',
  general: 'DeepSeek V4 Flash — fast default (fast mode)',
};

/**
 * Detect intent from user message and context.
 * Synchronous — no API call needed. Checks in priority order.
 */
export function detectIntent(
  userMessage: string,
  attachments: { kind?: string }[],
  conversationHistory?: Message[],
): Intent {
  const text = userMessage.toLowerCase();
  const totalChars = (conversationHistory ?? [])
    .reduce((sum, m) => sum + (m.content?.length || 0), 0);

  // 1. Image/vision — if attachments contain images
  if (attachments.some(a => a.kind === 'image')) {
    return 'image_vision';
  }

  // Check vision keywords in message for image descriptions
  if (VISION_KEYWORDS.some(kw => text.includes(kw))) {
    return 'image_vision';
  }

  // 2. Image generation — keywords for creating images (before coding to avoid
  //    'draw' conflicts with diagram requests)
  if (IMAGE_GEN_KEYWORDS.some(kw => text.includes(kw))) {
    return 'image_generation';
  }

  // 3. Creative writing / storytelling / roleplay
  if (CREATIVE_WRITING_KEYWORDS.some(kw => text.includes(kw))) {
    return 'creative_writing';
  }

  // 4. Agentic conversations & multi-turn
  if (AGENTIC_KEYWORDS.some(kw => text.includes(kw))) {
    return 'agentic_conversation';
  }

  // 5. Automation & tool routing
  if (AUTOMATION_KEYWORDS.some(kw => text.includes(kw))) {
    return 'automation';
  }

  // 6. Deep research — check for comprehensive research keywords
  if (RESEARCH_KEYWORDS.some(kw => text.includes(kw))) {
    return 'research';
  }

  // 6b. Strong coding signals win over weak web words like 'update'.
  // This check runs before web search so code questions stay code.
  const STRONG_CODING_SIGNALS = [
    'function', 'debug', 'refactor', 'implement', 'npm', 'typescript',
    'javascript', 'python', 'sql', '```', 'const ', 'let ', '=>',
  ];
  if (STRONG_CODING_SIGNALS.some(kw => text.includes(kw))) {
    return 'coding';
  }

  // 7. Web search — check for time-sensitive or search keywords
  const currentYear = new Date().getFullYear();
  const mentionsRecentYear = new RegExp(`\\b20${String(currentYear).slice(2)}`).test(text)
    || new RegExp(`\\b20${String(currentYear - 1).slice(2)}`).test(text);
  if (mentionsRecentYear || WEB_SEARCH_KEYWORDS.some(kw => text.includes(kw))) {
    return 'web_search';
  }

  // 8. Coding — technical/code keywords
  if (CODING_KEYWORDS.some(kw => text.includes(kw))) {
    return 'coding';
  }

  // 9. Reasoning — analytical keywords
  if (REASONING_KEYWORDS.some(kw => text.includes(kw))) {
    return 'reasoning';
  }

  // 10. Translation — language keywords
  if (TRANSLATION_KEYWORDS.some(kw => text.includes(kw))) {
    return 'translation';
  }

  // 11. Long document — message or history is very large
  if (userMessage.length > 8000 || totalChars > 50000) {
    return 'long_document';
  }

  // 12. Fast chat — short casual message, no technical terms
  const wordCount = userMessage.split(/\s+/).filter(Boolean).length;
  if (wordCount < 30 && !/[{}[\]();=<>]/.test(userMessage)) {
    return 'fast_chat';
  }

  // 13. Hacking/security — keywords for security testing and cyber attacks
  if (HACKING_KEYWORDS.some(kw => text.includes(kw))) {
    return 'hacking';
  }

  // 14. Default
  return 'general';
}

/**
 * Get the fast-mode model ID for a given intent.
 * Returns a lightweight/flash model optimized for speed.
 */
export function getFastModelForIntent(intent: Intent): string {
  return FAST_MODEL_ROUTES[intent];
}

/**
 * Get the standard (default) model ID for a given intent.
 * Returns the same model as the default routing.
 */
export function getStandardModelForIntent(intent: Intent): string {
  return MODEL_ROUTES[intent];
}

/**
 * Route a user message to the optimal model based on detected intent and speed preference.
 * Returns a RouteResult containing model, intent, reasoning, and speed mode.
 *
 * When speed is 'fast', selects a lightweight/flash model for faster generation.
 * When speed is 'standard' or unset, uses the default routing model.
 */
export function routeToModel(
  userMessage: string,
  attachments: { kind?: string }[],
  history?: Message[],
  speed?: ModelSpeed,
): RouteResult {
  const intent = detectIntent(userMessage, attachments, history);

  const isFast = speed === 'fast';
  let modelId = isFast ? FAST_MODEL_ROUTES[intent] : MODEL_ROUTES[intent];
  // Guard against registry drift: if the resolved model ID does not exist in
  // MODEL_REGISTRY, log a warning and fall back to the safe default.
  if (!isValidModel(modelId)) {
    console.warn(`[model.router] Invalid model "${modelId}" resolved for intent "${intent}" — falling back to "deepseek/deepseek-v4-flash"`);
    modelId = 'deepseek/deepseek-v4-flash';
  }
  const reason = isFast ? FAST_INTENT_REASONS[intent] : INTENT_REASONS[intent];
  const modelEntry = MODEL_REGISTRY.find(m => m.id === modelId);

  return {
    model: modelId,
    modelName: getModelName(modelId),
    intent,
    reason,
    hasVision: modelEntry?.vision ?? false,
    supportsStreaming: true,
    modelSpeed: isFast ? 'fast' : 'standard',
  };
}

// ─── Hacking / Uncensored Mode Routes ───

/**
 * Models that are available in uncensored/hacking mode.
 * These are unfiltered, unrestricted models.
 */
const UNCENSORED_MODEL_IDS: string[] = [
  'meta-llama/llama-4-scout',
  'nousresearch/hermes-3-llama-3.1-405b',
  'nousresearch/hermes-3-llama-3.1-70b',
  'nousresearch/hermes-4-405b',
  'rekaai/reka-edge',
  'inclusionai/ling-2.6-flash',
  'undi95/remm-slerp-l2-13b',
  'qwen/qwen-image-2.0-pro',
  'mistralai/ministral-3b-2512',
  'nex-agi/nex-n2-pro:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'nvidia/nemotron-3.5-content-safety:free',
];

/**
 * Intent→model mapping for uncensored/hacking mode.
 * Routes each intent to the most capable uncensored model.
 * Llama 4 Scout is the default for general-purpose tasks (1M context).
 */
const HACKING_MODEL_ROUTES: Record<Intent, string> = {
  image_generation: 'qwen/qwen-image-2.0-pro',
  // image_vision MUST use a model with vision:true in MODEL_REGISTRY.
  // Ministral 3B has vision:true with 131K context for large images.
  image_vision: 'mistralai/ministral-3b-2512',
  long_document: 'nousresearch/hermes-4-405b',
  coding: 'nousresearch/hermes-3-llama-3.1-405b',
  automation: 'rekaai/reka-edge',
  fast_chat: 'meta-llama/llama-4-scout',
  web_search: 'meta-llama/llama-4-scout',
  agentic_conversation: 'nousresearch/hermes-3-llama-3.1-405b',
  reasoning: 'nousresearch/hermes-3-llama-3.1-405b',
  hacking: 'nousresearch/hermes-3-llama-3.1-405b',
  research: 'meta-llama/llama-4-scout',
  general: 'meta-llama/llama-4-scout',
  translation: 'nousresearch/hermes-3-llama-3.1-405b',
  creative_writing: 'undi95/remm-slerp-l2-13b',
};

/** Human-readable reasons for each hacking-mode route */
const HACKING_INTENT_REASONS: Record<Intent, string> = {
  image_generation: 'Qwen Image 2.0 Pro — high-end graphics & poster text (uncensored)',
  image_vision: 'Ministral 3B — vision-capable with 131K context (uncensored)',
  long_document: 'Hermes 4 405B — document parsing & legal text (uncensored)',
  coding: 'Hermes 3 Llama 3.1 405B — frontier uncensored coding & analysis (uncensored)',
  automation: 'Reka Edge — edge automation & tool routing (uncensored)',
  fast_chat: 'Llama 4 Scout — 1M context fast uncensored chat (uncensored)',
  web_search: 'Llama 4 Scout — 1M context search with uncensored context (uncensored)',
  agentic_conversation: 'Hermes 3 Llama 3.1 405B — frontier agentic conversations & multi-turn (uncensored)',
  reasoning: 'Hermes 3 Llama 3.1 405B — frontier uncensored reasoning (uncensored)',
  hacking: 'Hermes 3 Llama 3.1 405B — uncensored security operations (uncensored)',
  research: 'Llama 4 Scout — 1M context deep research & analysis (uncensored)',
  general: 'Llama 4 Scout — 1M context general uncensored default (uncensored)',
  translation: 'Hermes 3 Llama 3.1 405B — uncensored multilingual (uncensored)',
  creative_writing: 'Remm Slerp L2 13B — creative storytelling & roleplay (uncensored)',
};

/**
 * Route a user message to the optimal uncensored/hacking model.
 * Uses the same intent detection as normal mode but maps to NousResearch
 * and Qwen models that are unrestricted and uncensored.
 */
export function routeToHackingModel(
  userMessage: string,
  attachments: { kind?: string }[],
  history?: Message[],
): RouteResult {
  const intent = detectIntent(userMessage, attachments, history);
  const modelId = HACKING_MODEL_ROUTES[intent];
  const modelEntry = MODEL_REGISTRY.find(m => m.id === modelId);

  return {
    model: modelId,
    modelName: getModelName(modelId),
    intent,
    reason: HACKING_INTENT_REASONS[intent],
    hasVision: modelEntry?.vision ?? false,
    supportsStreaming: true,
    modelSpeed: 'standard',
  };
}

// ─── Free Tier Hacking Mode Routes ───

/**
 * Intent→model mapping for uncensored/free mode.
 * Maps each intent to a free model endpoint for zero-cost operation.
 */
const FREE_HACKING_MODEL_ROUTES: Record<Intent, string> = {
  // Agent Workflows
  agentic_conversation: 'nex-agi/nex-n2-pro:free',

  // All-in-One Media Scan — vision + image gen
  image_vision: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  image_generation: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',

  // General & safety
  coding: 'nex-agi/nex-n2-pro:free',
  automation: 'nex-agi/nex-n2-pro:free',
  fast_chat: 'nex-agi/nex-n2-pro:free',
  web_search: 'nex-agi/nex-n2-pro:free',
  long_document: 'nex-agi/nex-n2-pro:free',
  reasoning: 'nex-agi/nex-n2-pro:free',
  hacking: 'nex-agi/nex-n2-pro:free',
  research: 'nvidia/nemotron-3.5-content-safety:free',
  general: 'nvidia/nemotron-3.5-content-safety:free',
  translation: 'nvidia/nemotron-3.5-content-safety:free',
  creative_writing: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
};

/** Human-readable reasons for each free-tier route */
const FREE_HACKING_INTENT_REASONS: Record<Intent, string> = {
  image_generation: 'Nemotron 3 Nano Omni 30B — media scan (free)',
  image_vision: 'Nemotron 3 Nano Omni 30B — media scan (free)',
  long_document: 'Nex AGI N2 Pro — general agent (free)',
  coding: 'Nex AGI N2 Pro — general agent (free)',
  automation: 'Nex AGI N2 Pro — general agent (free)',
  fast_chat: 'Nex AGI N2 Pro — general agent (free)',
  web_search: 'Nex AGI N2 Pro — general agent (free)',
  agentic_conversation: 'Nex AGI N2 Pro — agent workflows (free)',
  reasoning: 'Nex AGI N2 Pro — general agent (free)',
  hacking: 'Nex AGI N2 Pro — general agent (free)',
  research: 'Nemotron 3.5 Content Safety — safe research (free)',
  general: 'Nemotron 3.5 Content Safety — safe default (free)',
  translation: 'Nemotron 3.5 Content Safety — safe translation (free)',
  creative_writing: 'Nemotron 3 Nano Omni 30B — creative story & roleplay (free)',
};

/**
 * Route a user message to the optimal free-tier uncensored model.
 * Uses the same intent detection but maps to free model endpoints.
 */
export function routeToFreeHackingModel(
  userMessage: string,
  attachments: { kind?: string }[],
  history?: Message[],
): RouteResult {
  const intent = detectIntent(userMessage, attachments, history);
  const modelId = FREE_HACKING_MODEL_ROUTES[intent];
  const modelEntry = MODEL_REGISTRY.find(m => m.id === modelId);

  return {
    model: modelId,
    modelName: getModelName(modelId),
    intent,
    reason: FREE_HACKING_INTENT_REASONS[intent],
    hasVision: modelEntry?.vision ?? false,
    supportsStreaming: true,
    modelSpeed: 'standard',
  };
}

/**
 * Get sorted list of model categories for the ModelSelector dropdown.
 */
export function getGroupedModels() {
  return {
    best: MODEL_REGISTRY.filter(m => m.category === 'best'),
    fast: MODEL_REGISTRY.filter(m => m.category === 'fast'),
    vision: MODEL_REGISTRY.filter(m => m.category === 'vision'),
    coding: MODEL_REGISTRY.filter(m => m.category === 'coding'),
    reasoning: MODEL_REGISTRY.filter(m => m.category === 'reasoning'),
    translation: MODEL_REGISTRY.filter(m => m.category === 'translation'),
    long: MODEL_REGISTRY.filter(m => m.category === 'long'),
    image_generation: MODEL_REGISTRY.filter(m => m.category === 'image_generation'),
    free: MODEL_REGISTRY.filter(m => m.category === 'free'),
  };
}

/**
 * Map an intent to the optimal reasoning effort level.
 * Retrai uses this to dynamically decide how much to think for each request —
 * equivalent to Anthropic's adaptive thinking mode where the model dynamically
 * determines when and how much to use extended thinking based on complexity.
 *
 * Effort levels (matching Anthropic's effort parameter table):
 * - none: no reasoning — fast chat, simple queries, lowest latency
 * - low: minimal reasoning — may skip thinking for simple tasks (translation, quick lookups)
 * - medium: balanced — moderate thinking, may skip for very simple queries (general chat, coding)
 * - high: deep reasoning — almost always thinks, thorough analysis (research, analysis)
 * - xhigh: maximum depth — always thinks deeply with extended exploration (hacking, complex reasoning)
 *
 * Puter.js's reasoning_effort parameter handles the adaptive behavior:
 * the model dynamically decides when and how much to think based on the effort level.
 */
export function getEffortForIntent(intent: Intent): ReasoningEffort {
  switch (intent) {
    case 'fast_chat':
    case 'web_search':
      return 'none';

    case 'translation':
      return 'low';

    case 'coding':
    case 'image_vision':
    case 'image_generation':
    case 'long_document':
    case 'general':
      return 'medium';

    case 'research':
    case 'reasoning':
      return 'high';

    case 'hacking':
    case 'agentic_conversation':
      return 'xhigh';

    case 'creative_writing':
      return 'high';

    case 'automation':
      return 'none';

    default:
      return 'medium';
  }
}

/**
 * Cap reasoning effort based on model capabilities.
 * Different models have different reasoning capacity — this ensures
 * the requested effort doesn't exceed what the model can meaningfully handle.
 *
 * - Claude Haiku: Built for speed, not deep reasoning. Max medium.
 * - DeepSeek V4 Flash: Strong reasoning for its class. All levels supported.
 * - Meta Llama 4 Scout: 16K max tokens, good reasoning. All levels supported.
 * - Unknown models: Allow all levels (optimistic default).
 */
export function capEffortForModel(effort: ReasoningEffort, modelId?: string): ReasoningEffort {
  if (!modelId || effort === 'none' || effort === 'low') return effort;

  const entry = getModel(modelId);
  const provider = entry?.provider;

  // Claude Haiku: cap at medium — Haiku is optimized for speed, not deep thinking
  if (provider === 'claude' && (effort === 'high' || effort === 'xhigh')) {
    return 'medium';
  }

  // DeepSeek V4 Flash & Meta Llama 4 Scout: all levels supported
  return effort;
}

/**
 * Detect per-message thinking steering hints.
 * Users can append natural language hints to individual messages to steer
 * thinking behavior — equivalent to Anthropic's per-message steering:
 * "Please think hard before responding" encourages thinking;
 * "Answer directly without deliberating" suppresses it.
 *
 * Returns an effort override if a clear steering signal is detected,
 * or undefined to keep the default effort.
 */
const THINK_HARD_KEYWORDS = [
  'think hard', 'think carefully', 'think deeply', 'reason step by step',
  'analyze thoroughly', 'think before responding', 'think step by step',
  'reason carefully', 'carefully consider', 'deeply analyze',
  'take your time to think', 'think through',
];

const ANSWER_DIRECTLY_KEYWORDS = [
  'answer directly', 'no thinking', "don't think", 'just answer',
  'quick answer', 'be brief', 'respond directly', 'no reasoning',
  'answer without thinking', 'skip reasoning', 'direct response',
  'answer quickly', 'tell me straight',
];

export function detectThinkingSteer(message: string): ReasoningEffort | undefined {
  const text = message.toLowerCase();

  // Check for "think hard" signals first (higher priority - they're explicit requests)
  for (const kw of THINK_HARD_KEYWORDS) {
    if (text.includes(kw)) {
      return 'xhigh';
    }
  }

  // Check for "answer directly" signals
  for (const kw of ANSWER_DIRECTLY_KEYWORDS) {
    if (text.includes(kw)) {
      return 'none';
    }
  }

  return undefined;
}

/**
 * Build a thinking guidance system prompt snippet for a given effort level.
 * Analogous to Anthropic's approach of tuning thinking behavior via system prompts:
 * "Extended thinking adds latency and should only be used when it will meaningfully
 * improve answer quality" or "This task involves multi-step reasoning. Think carefully."
 *
 * The guidance is injected as a system message when reasoning is active,
 * giving the AI context about how much thinking is appropriate for the session.
 */
export function buildThinkingGuidance(effort: ReasoningEffort): string | undefined {
  switch (effort) {
    case 'none':
      return undefined;

    case 'low':
      return [
        '=== REASONING GUIDANCE ===',
        'Minimize extended reasoning in your responses.',
        'For simple questions, answer directly without deliberating.',
        'Only use step-by-step reasoning for the most complex queries that genuinely require it.',
        '=== END REASONING GUIDANCE ===',
      ].join('\n');

    case 'medium':
      return [
        '=== REASONING GUIDANCE ===',
        'Use moderate reasoning depth.',
        'For straightforward questions, answer directly.',
        'For complex queries, reason step by step before responding.',
        'Let the complexity of the question guide how much you think.',
        '=== END REASONING GUIDANCE ===',
      ].join('\n');

    case 'high':
      return [
        '=== REASONING GUIDANCE ===',
        'Apply thorough reasoning to every request.',
        'Analyze problems step by step before responding.',
        'Think carefully before providing your answer — this adds quality for complex tasks.',
        'Use the extra thinking to verify your conclusions and consider edge cases.',
        '=== END REASONING GUIDANCE ===',
      ].join('\n');

    case 'xhigh':
      return [
        '=== REASONING GUIDANCE ===',
        'Apply maximum reasoning depth.',
        'Thoroughly analyze every query before responding.',
        'Explore multiple approaches, challenge your assumptions, and verify your conclusions.',
        'Extended thinking is strongly encouraged — use it to produce the most comprehensive analysis possible.',
        '=== END REASONING GUIDANCE ===',
      ].join('\n');

    default:
      return undefined;
  }
}

/**
 * Filter helper — keep only uncensored models from a model list.
 */
function keepOnlyUncensored(models: ModelEntry[]): ModelEntry[] {
  const allowed = new Set(UNCENSORED_MODEL_IDS);
  return models.filter(m => allowed.has(m.id));
}

/**
 * Get default grouped model list for the ModelSelector dropdown.
 * Returns groups with labels in the order they should appear.
 * Shows ALL models from the registry including uncensored ones.
 */
export function getModelSelectorGroups(): Array<{
  label: string;
  icon: string;
  models: ModelEntry[];
}> {
  return [
    { label: 'Auto (recommended)', icon: '⚡', models: [] },
    { label: 'BEST MODELS', icon: '🌟', models: getGroupedModels().best },
    { label: 'FAST & CHEAP', icon: '💨', models: getGroupedModels().fast },
    { label: 'VISION', icon: '👁', models: getGroupedModels().vision },
    { label: 'CODING', icon: '💻', models: getGroupedModels().coding },
    { label: 'REASONING', icon: '🧠', models: getGroupedModels().reasoning },
    { label: 'TRANSLATION', icon: '🌐', models: getGroupedModels().translation },
    { label: 'LONG DOC', icon: '📄', models: getGroupedModels().long },
    { label: 'IMAGE GEN', icon: '🎨', models: getGroupedModels().image_generation },
    { label: 'FREE MODELS', icon: '🆓', models: getGroupedModels().free },
  ];
}

/**
 * Get grouped model list for the uncensored/hacking mode ModelSelector dropdown.
 * Only shows models designated as uncensored — the user can pick any of them
 * or leave on 'Auto' for intent-based routing.
 */
export function getUncensoredModelSelectorGroups(): Array<{
  label: string;
  icon: string;
  models: ModelEntry[];
}> {
  const grouped = getGroupedModels();
  return [
    { label: 'Auto (uncensored routing)', icon: '🛡️', models: [] },
    { label: 'BEST MODELS', icon: '🌟', models: keepOnlyUncensored(grouped.best) },
    { label: 'FAST & CHEAP', icon: '💨', models: keepOnlyUncensored(grouped.fast) },
    { label: 'VISION', icon: '👁', models: keepOnlyUncensored(grouped.vision) },
    { label: 'CODING', icon: '💻', models: keepOnlyUncensored(grouped.coding) },
    { label: 'REASONING', icon: '🧠', models: keepOnlyUncensored(grouped.reasoning) },
    { label: 'LONG DOC', icon: '📄', models: keepOnlyUncensored(grouped.long) },
    { label: 'IMAGE GEN', icon: '🎨', models: keepOnlyUncensored(grouped.image_generation) },
    { label: 'FREE MODELS', icon: '🆓', models: keepOnlyUncensored(grouped.free) },
  ];
}

/**
 * Check if a model is available in uncensored mode.
 */
export function isUncensoredModel(modelId: string): boolean {
  return UNCENSORED_MODEL_IDS.includes(modelId);
}
