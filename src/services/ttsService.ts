/**
 * ttsService.ts — Text-to-Speech via Puter AI (puter.ai.txt2speech)
 *
 * Multi-provider TTS supporting:
 * - AWS Polly (default): voice, engine, language, ssml
 * - OpenAI: model (gpt-4o-mini-tts), voice (alloy/ash/etc), instructions, response_format
 * - ElevenLabs: model, voice, output_format, voice_settings
 * - Gemini: model, voice (30+), instructions
 * - xAI: voice, language, output_format, diarize, multichannel
 *
 * Also wraps puter.ai.speech2speech() for voice modification.
 */

import { getPuter } from './puter';

// ─── TTS Provider Types ───

export type TTSProvider = 'aws-polly' | 'openai' | 'elevenlabs' | 'gemini' | 'xai';

export interface TTSOptions {
  /** TTS provider (default: aws-polly) */
  provider?: TTSProvider;
  /** Voice/model to use (provider-specific) */
  voice?: string;
  /** TTS engine (AWS Polly: standard/neural/generative/long-form) */
  engine?: string;
  /** Language tag (e.g. "en-US", "es-ES") */
  language?: string;
  /** Model identifier (provider-specific, e.g. gpt-4o-mini-tts) */
  model?: string;
  /** Speaking speed (0.5–2.0, default: 1.0) */
  speed?: number;

  // OpenAI-specific
  /** OpenAI voice style/tone instructions */
  instructions?: string;
  /** Output audio format (openai: mp3/wav/opus/aac/flac/pcm) */
  response_format?: string;

  // ElevenLabs-specific
  /** Output codec/bitrate (elevenlabs: mp3_44100_128) */
  output_format?: string;
  /** Voice tuning: { stability, similarity_boost, speed } */
  voice_settings?: Record<string, number>;

  // AWS Polly-specific
  /** Treat text as SSML markup */
  ssml?: boolean;
}

/**
 * Convert text to speech using puter.ai.txt2speech().
 * Returns a blob of audio data that can be played or downloaded.
 */
export async function textToSpeech(
  text: string,
  options: TTSOptions = {},
): Promise<Blob> {
  const puter = getPuter();
  const { speed = 1.0 } = options;

  // Build the options payload — only include relevant fields per provider
  const payload: Record<string, unknown> = {
  };

  // Common options
  if (options.provider) payload.provider = options.provider;
  if (options.voice) payload.voice = options.voice;
  if (options.language) payload.language = options.language;
  if (options.model) payload.model = options.model;
  if (speed !== 1.0) payload.speed = speed;

  // Provider-specific options
  if (options.engine) payload.engine = options.engine;
  if (options.instructions) payload.instructions = options.instructions;
  if (options.response_format) payload.response_format = options.response_format;
  if (options.output_format) payload.output_format = options.output_format;
  if (options.voice_settings) payload.voice_settings = options.voice_settings;
  if (options.ssml) payload.ssml = true;

  const result = await puter.ai.txt2speech(text, payload);

  // Puter txt2speech returns an HTMLAudioElement with .src = data URL
  if (result instanceof HTMLAudioElement) {
    if (result.src?.startsWith('data:') || result.src?.startsWith('blob:')) {
      const response = await fetch(result.src);
      return await response.blob();
    }
  }

  // Some versions return a Blob directly
  if (result instanceof Blob) return result;

  // If returned as a string data URL
  if (typeof result === 'string') {
    if (result.startsWith('data:audio') || result.startsWith('data:')) {
      const response = await fetch(result);
      return await response.blob();
    }
  }

  // Try common response shapes
  if (result?.audio) {
    if (result.audio instanceof Blob) return result.audio;
    if (typeof result.audio === 'string') {
      const response = await fetch(result.audio);
      return await response.blob();
    }
  }

  if (result?.data) {
    const base64 = typeof result.data === 'string' ? result.data : result.data[0];
    const response = await fetch(`data:audio/wav;base64,${base64}`);
    return await response.blob();
  }

  throw new Error('Failed to parse text-to-speech response');
}

/**
 * Play audio from a Blob using a transient Audio element.
 * Returns a `{ done, stop }` handle — `done` resolves when playback finishes
 * (or rejects on error), and `stop()` pauses playback and resolves `done` early.
 */
export function playAudioBlob(blob: Blob): { done: Promise<void>; stop: () => void } {
  let resolved = false;
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);

  const done = new Promise<void>((resolve, reject) => {
    audio.onended = () => {
      if (!resolved) {
        resolved = true;
        URL.revokeObjectURL(url);
        resolve();
      }
    };
    audio.onerror = (err) => {
      if (!resolved) {
        resolved = true;
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    audio.play().catch(reject);
  });

  const stop = () => {
    if (!resolved) {
      resolved = true;
      audio.pause();
      audio.currentTime = 0;
      URL.revokeObjectURL(url);
    }
  };

  return { done, stop };
}

/**
 * Estimate cost of a TTS request based on character count.
 * Puter's txt2speech costs about 2 microcents per character by default.
 */
export function estimateTTSCost(text: string): number {
  const microcentsPerChar = 2;
  const totalMicrocents = text.length * microcentsPerChar;
  return Math.max(0.01, totalMicrocents / 1_000_000);
}

// ─── Voice Modification / Speech-to-Speech (puter.ai.speech2speech) ───

/** Options for voice modification via puter.ai.speech2speech */
export interface VoiceModOptions {
  /** Target ElevenLabs voice ID */
  voice?: string;
  /** Model (e.g., 'eleven_multilingual_sts_v2', 'eleven_english_sts_v2') */
  model?: string;
  /** Output audio format (default: 'mp3_44100_128') */
  outputFormat?: string;
  /** Voice tuning: { stability, similarity_boost, speed } */
  voiceSettings?: Record<string, number>;
  /** Randomization seed for deterministic outputs */
  seed?: number;
  /** Apply background noise removal */
  removeBackgroundNoise?: boolean;
  /** Input file format hint for raw PCM streams */
  fileFormat?: string;
  /** Latency optimization level (0–4) */
  optimizeStreamingLatency?: number;
  /** Enable ElevenLabs logging */
  enableLogging?: boolean;
}

/**
 * Modify/transform voice audio using puter.ai.speech2speech().
 * Takes a source audio file (speech) and converts it to sound like a different voice.
 * Returns a Blob of the modified audio.
 */
export async function modifyVoice(
  audioSource: Blob | File | string,
  options: VoiceModOptions = {},
): Promise<Blob> {
  const puter = getPuter();
  const { voice, model, outputFormat, voiceSettings, seed, removeBackgroundNoise, fileFormat, optimizeStreamingLatency, enableLogging } = options;

  const payload: Record<string, unknown> = {
  };

  if (voice) payload.voice = voice;
  if (model) payload.model = model;
  if (outputFormat) payload.output_format = outputFormat;
  if (voiceSettings) payload.voice_settings = voiceSettings;
  if (seed !== undefined) payload.seed = seed;
  if (removeBackgroundNoise) payload.remove_background_noise = true;
  if (fileFormat) payload.file_format = fileFormat;
  if (optimizeStreamingLatency !== undefined) payload.optimize_streaming_latency = optimizeStreamingLatency;
  if (enableLogging !== undefined) payload.enable_logging = enableLogging;

  const result = await puter.ai.speech2speech(audioSource, payload);

  if (result instanceof HTMLAudioElement) {
    if (result.src?.startsWith('data:') || result.src?.startsWith('blob:')) {
      const response = await fetch(result.src);
      return await response.blob();
    }
  }

  if (result instanceof Blob) return result;

  if (typeof result === 'string') {
    if (result.startsWith('data:audio') || result.startsWith('data:')) {
      const response = await fetch(result);
      return await response.blob();
    }
  }

  if (result?.audio) {
    if (result.audio instanceof Blob) return result.audio;
    if (typeof result.audio === 'string') {
      const response = await fetch(result.audio);
      return await response.blob();
    }
  }

  if (result?.data) {
    const base64 = typeof result.data === 'string' ? result.data : result.data[0];
    const response = await fetch(`data:audio/wav;base64,${base64}`);
    return await response.blob();
  }

  throw new Error('Failed to parse voice modification response');
}

// ─── TTS Engine/Voice Discovery ───

/**
 * List available TTS engines for a provider.
 * Wraps puter.ai.txt2speech.listEngines().
 */
export async function listTTSEngines(provider?: string): Promise<Array<{ id: string; name: string; provider: string; pricing_per_million_chars?: number }>> {
  const puter = getPuter();
  try {
    return await puter.ai.txt2speech.listEngines(provider || undefined);
  } catch {
    return [];
  }
}

/**
 * List available TTS voices for a provider/engine.
 * Wraps puter.ai.txt2speech.listVoices().
 */
export async function listTTSVoices(options?: { provider?: string; engine?: string }): Promise<Array<{ id: string; name: string; provider: string; language?: { name: string; code: string }; supported_engines?: string[] }>> {
  const puter = getPuter();
  try {
    return await puter.ai.txt2speech.listVoices(options || {});
  } catch {
    return [];
  }
}
