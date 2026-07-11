/**
 * puterAI.ts — Puter AI Service Wrappers
 *
 * Wraps additional puter.ai.* APIs that don't have dedicated tool/service files:
 *   - listModels() — List available AI chat models and providers
 *   - generateVideo() — Short video generation via puter.ai.txt2vid()
 *
 * Other puter.ai APIs are covered by their own service files:
 *   - chat → chatService
 *   - txt2img → imageGenTool (via aiService)
 *   - img2txt → ocrTool (via aiService)
 *   - txt2speech / speech2speech → ttsService
 *   - speech2txt → speechToTextTool (via aiService)
 */

import { getPuter, isPuterReady } from './puter';

// ─── Types ───

export interface AIModel {
  id: string;
  name?: string;
  provider?: string;
  description?: string;
  features?: string[];
  pricing?: Record<string, number>;
}

export interface AIModelProvider {
  name: string;
  models?: AIModel[];
}

// ─── puter.ai.listModels() ───

/**
 * List available AI chat models and their providers.
 * Returns an array of model objects with id, name, provider, and features.
 */
export async function listModels(): Promise<AIModel[]> {
  if (!isPuterReady()) {
    return [];
  }

  try {
    const puter = getPuter();
    if (typeof puter.ai.listModels === 'function') {
      return await puter.ai.listModels();
    }
  } catch {
    // Fall through
  }

  return [];
}

/**
 * Group models by provider for easier consumption.
 */
export async function listModelsByProvider(): Promise<AIModelProvider[]> {
  const models = await listModels();
  const grouped = new Map<string, AIModel[]>();

  for (const model of models) {
    const provider = model.provider || 'Unknown';
    if (!grouped.has(provider)) {
      grouped.set(provider, []);
    }
    grouped.get(provider)!.push(model);
  }

  return Array.from(grouped.entries()).map(([name, models]) => ({
    name,
    models,
  }));
}

// ─── puter.ai.txt2vid() — Video Generation ───

export interface VideoGenOptions {
  /** Model to use for generation (e.g., 'sora-1', 'sora-2') */
  model?: string;
  /** Aspect ratio: '16:9', '9:16', '1:1', '4:3', '3:4' (default: '16:9') */
  aspect_ratio?: string;
  /** Duration in seconds (depends on model capabilities) */
  duration?: number;
  /** Number of videos to generate (default: 1) */
  n?: number;
  /** Negative prompt — what to avoid in the video */
  negative_prompt?: string;
  /** Seed for reproducibility */
  seed?: number;
}

export interface VideoGenResult {
  /** URL or data URL of the generated video */
  url: string;
  /** Duration of the video in seconds */
  duration?: number;
  /** Width in pixels */
  width?: number;
  /** Height in pixels */
  height?: number;
  /** Content type (e.g., 'video/mp4') */
  type?: string;
  /** Blob URL usable for inline <video> playback (populated when txt2vid returns a blob/video element) */
  blobUrl?: string;
}

/**
 * Generate a short AI video from a text description using puter.ai.txt2vid().
 * Supports OpenAI Sora and ByteDance Seedance models.
 * Returns video URLs/metadata from the API.
 * If txt2vid returns an HTMLVideoElement (Seedance), fetches its blob.
 */
export async function generateVideo(
  prompt: string,
  options: VideoGenOptions = {},
): Promise<VideoGenResult[]> {
  if (!isPuterReady()) {
    throw new Error('Puter is not ready. Cannot generate video.');
  }

  const puter = getPuter();
  if (typeof puter.ai.txt2vid !== 'function') {
    throw new Error('puter.ai.txt2vid() is not available in the current Puter SDK version');
  }

  const payload: Record<string, unknown> = {
    billed_to: 'user',
  };

  if (options.model) payload.model = options.model;
  if (options.aspect_ratio) payload.aspect_ratio = options.aspect_ratio;
  if (options.duration) payload.duration = options.duration;
  if (options.n) payload.n = options.n;
  if (options.negative_prompt) payload.negative_prompt = options.negative_prompt;
  if (options.seed !== undefined) payload.seed = options.seed;

  const result = await puter.ai.txt2vid(prompt, payload);

  // Handle HTMLVideoElement (e.g. from Seedance models — returns a `<video>` element)
  if (result instanceof HTMLVideoElement) {
    let videoUrl = result.src || '';
    let videoBlobUrl = '';
    if (videoUrl.startsWith('data:') || videoUrl.startsWith('blob:')) {
      videoBlobUrl = videoUrl;
    }
    return [{
      url: videoUrl,
      duration: options.duration || result.duration || undefined,
      width: result.videoWidth || undefined,
      height: result.videoHeight || undefined,
      type: 'video/mp4',
      blobUrl: videoBlobUrl,
    }];
  }

  // Handle Blob return
  if (result instanceof Blob) {
    const url = URL.createObjectURL(result);
    return [{
      url,
      type: result.type || 'video/mp4',
      blobUrl: url,
    }];
  }

  // Normalize result to array
  const results = Array.isArray(result) ? result : [result];

  const mapped = results.map((r: any) => {
    let url = r.url || r.data || r.src || '';
    let blobUrl = '';
    if (typeof url === 'string' && (url.startsWith('blob:') || url.startsWith('data:'))) {
      blobUrl = url;
    }
    return {
      url,
      duration: r.duration,
      width: r.width,
      height: r.height,
      type: r.type || r.mimeType || 'video/mp4',
      blobUrl,
    };
  });

  return mapped;
}
