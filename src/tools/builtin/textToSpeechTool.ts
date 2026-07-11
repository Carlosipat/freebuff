/**
 * builtin/textToSpeechTool.ts — Text-to-Speech Tool
 *
 * Wraps Puter's txt2speech AI service so the AI can generate
 * spoken audio from text directly from chat. Supports multiple
 * providers: AWS Polly, OpenAI, ElevenLabs, Gemini, xAI.
 *
 * The result is a playable audio URL the user can listen to in the browser.
 * Audio is generated client-side and played via an HTMLAudioElement.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { textToSpeech, listTTSEngines, listTTSVoices, playAudioBlob, estimateTTSCost } from '@/services/ttsService';
import type { TTSProvider } from '@/services/ttsService';

// ─── Input/Output types ───

export type TtsInput = {
  /** The text to convert to speech */
  text: string;
  /** TTS provider: aws-polly (default), openai, elevenlabs, gemini, xai */
  provider?: TTSProvider;
  /** Voice ID or name (provider-specific). Use "list-voices" to discover available voices for a provider. */
  voice?: string;
  /** TTS engine for AWS Polly: standard, neural, generative, long-form */
  engine?: string;
  /** Language code (e.g., "en-US", "es-ES", "fr-FR", "ja-JP") */
  language?: string;
  /** Model name (provider-specific, e.g., "gpt-4o-mini-tts" for OpenAI) */
  model?: string;
  /** Speaking speed (0.5–2.0, default: 1.0). 0.5 = half speed, 2.0 = double speed */
  speed?: string;
  /** Voice style instructions (OpenAI/Gemini: tone, emotion, emphasis guidance) */
  instructions?: string;
  /** Output audio format: mp3, wav, opus, aac, flac, pcm */
  responseFormat?: string;
  /** Output codec for ElevenLabs: mp3_44100_128, pcm_16000, etc. */
  outputFormat?: string;
  /** Voice settings for ElevenLabs: JSON with stability, similarity_boost, speed */
  voiceSettings?: string;
  /** Whether to treat text as SSML markup (AWS Polly only) */
  ssml?: string;
  /** If "list-engines" — list available TTS engines. If "list-voices" — list available voices. */
  discover?: 'list-engines' | 'list-voices';
  /** Provider to list engines/voices for (used with discover) */
  discoverProvider?: string;
};

export type TtsOutput = {
  /** Whether audio was generated successfully */
  success: boolean;
  /** Audio playback URL (blob URL) or message about what was discovered */
  result: string;
  /** Duration of generated audio in seconds (approximate) */
  duration?: number;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    text: {
      type: 'string',
      description: 'The text content to convert to speech. Can be any string — from a single word to a lengthy passage. For best results, use natural language with proper punctuation.',
    },
    provider: {
      type: 'string',
      description: 'TTS provider. "aws-polly" — high-quality neural voices (default, most reliable). "openai" — GPT-4o mini TTS with style instructions. "elevenlabs" — ultra-realistic voices with fine-grained control. "gemini" — Google\'s TTS with 30+ voices. "xai" — xAI speech with diarization support.',
      enum: ['aws-polly', 'openai', 'elevenlabs', 'gemini', 'xai'],
    },
    voice: {
      type: 'string',
      description: 'Voice to use. Provider-specific names. For AWS Polly: "Ruth" (US English female), "Matthew" (US English male), "Joanna", "Ivy", "Kendra", "Kimberly", "Salli", "Joey", "Justin", "Kevin", etc. For OpenAI: "alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse". For ElevenLabs/others: use their native voice IDs. Use discover=list-voices to see all options.',
    },
    engine: {
      type: 'string',
      description: 'TTS engine for AWS Polly. "neural" — highest quality (default). "generative" — expressive AI voices. "long-form" — optimized for lengthy content like articles. "standard" — basic synthesis (legacy).',
    },
    language: {
      type: 'string',
      description: 'Language code for speech synthesis. Examples: "en-US" (US English), "en-GB" (British English), "es-ES" (Spanish), "fr-FR" (French), "de-DE" (German), "ja-JP" (Japanese), "zh-CN" (Chinese), "ar-SA" (Arabic), "hi-IN" (Hindi). Use BCP-47 format.',
    },
    model: {
      type: 'string',
      description: 'Model identifier for providers that support multiple models. For OpenAI: "gpt-4o-mini-tts" (default). For ElevenLabs: "eleven_multilingual_v2", "eleven_turbo_v2_5", etc.',
    },
    speed: {
      type: 'string',
      description: 'Speaking speed as a decimal. 1.0 = normal speed. 0.5 = half speed (slow). 2.0 = double speed (fast). Range: 0.5 to 2.0.',
    },
    instructions: {
      type: 'string',
      description: 'Voice style/tone instructions for providers that support them (OpenAI, Gemini). Describe how the voice should sound. Examples: "Speak in a cheerful, upbeat tone", "Use a calm and soothing voice", "Sound authoritative and professional", "Whisper this secret message".',
    },
    responseFormat: {
      type: 'string',
      description: 'Output audio format for OpenAI. Options: "mp3" (default, good quality), "wav" (uncompressed, large), "opus" (efficient streaming), "aac" (Apple-friendly), "flac" (lossless), "pcm" (raw 16-bit).',
    },
    outputFormat: {
      type: 'string',
      description: 'Output audio codec/format for ElevenLabs. Examples: "mp3_44100_128" (default, 128kbps MP3), "pcm_16000" (16kHz PCM), "ulaw_8000" (8kHz μ-law for telephony).',
    },
    voiceSettings: {
      type: 'string',
      description: 'JSON-stringified voice tuning parameters for ElevenLabs. Example: \'{"stability": 0.5, "similarity_boost": 0.8, "speed": 1.0}\'. Stability (0-1) controls voice consistency. Similarity boost (0-1) controls accent cloning fidelity.',
    },
    ssml: {
      type: 'string',
      description: 'Set to "true" if the text contains SSML markup (AWS Polly only). SSML allows fine-grained control: <speak>Hello <break time="1s"/> world.</speak>',
    },
    discover: {
      type: 'string',
      description: 'Set to "list-engines" to list available TTS engines/providers and their pricing. Set to "list-voices" to list available voices for a specific provider (use discoverProvider field).',
      enum: ['list-engines', 'list-voices'],
    },
    discoverProvider: {
      type: 'string',
      description: 'Provider slug to list engines/voices for when using discover. Example: "aws-polly", "openai", "elevenlabs", "gemini", "xai".',
    },
  },
  required: [],
};

// ─── Tool ───

export class TextToSpeechTool extends RetraiTool<TtsInput, TtsOutput> {
  readonly name = 'text_to_speech';
  readonly description =
    'Convert text to spoken audio using AI-powered text-to-speech. ' +
    'Supports multiple providers: AWS Polly (default, high-quality neural voices), ' +
    'OpenAI (GPT-4o mini TTS with style instructions), ElevenLabs (ultra-realistic), ' +
    'Gemini (30+ voices), and xAI (with diarization). ' +
    'You can control voice, speed, language, engine, and style instructions. ' +
    'Use discover="list-voices" to see available voices for a provider, ' +
    'or discover="list-engines" to see available TTS engines with pricing. ' +
    'The audio plays directly in the browser for the user to hear. ' +
    'Cost is approximately 2 microcents per character (~$0.02 per 10,000 characters).';
  readonly schema = SCHEMA;
  readonly category = 'media';
  readonly requiresConfirmation = false;

  async execute(
    input: TtsInput,
    context: ToolContext,
  ): Promise<ToolResult<TtsOutput>> {
    const startTime = performance.now();

    try {
      // --- Discovery mode: list engines or voices ---
      if (input.discover === 'list-engines') {
        const engines = await listTTSEngines(input.discoverProvider);
        if (engines.length === 0) {
          return {
            success: true,
            output: `No TTS engines found${input.discoverProvider ? ` for provider "${input.discoverProvider}"` : ''}. Try a specific provider (aws-polly, openai, elevenlabs, gemini, xai).`,
            data: { success: true, result: 'No engines found' },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        const lines = engines.map(e => {
          const pricing = e.pricing_per_million_chars
            ? ` — $${(e.pricing_per_million_chars / 1_000_000).toFixed(4)}/char`
            : '';
          return `  • ${e.name} (${e.id}) [${e.provider}]${pricing}`;
        });

        return {
          success: true,
          output: `Available TTS Engines:\n${lines.join('\n')}\n\nTip: Use discover="list-voices" with a provider to see available voices.`,
          data: { success: true, result: engines.map(e => e.id).join(', ') },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      if (input.discover === 'list-voices') {
        const provider = input.discoverProvider || input.provider;
        const voices = await listTTSVoices(provider ? { provider } : {});
        if (voices.length === 0) {
          return {
            success: true,
            output: `No voices found${provider ? ` for provider "${provider}"` : ''}. Try listing engines first to find available providers.`,
            data: { success: true, result: 'No voices found' },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        const lines = voices.map(v => {
          const lang = v.language ? ` [${v.language.name} (${v.language.code})]` : '';
          const engines = v.supported_engines?.length ? ` — engines: ${v.supported_engines.join(', ')}` : '';
          return `  • ${v.name} (${v.id}) ${lang}${engines}`;
        });

        const groupedByProvider = new Map<string, string[]>();
        for (const v of voices) {
          const prov = v.provider || provider || 'unknown';
          if (!groupedByProvider.has(prov)) groupedByProvider.set(prov, []);
          const lang = v.language ? ` [${v.language.name}]` : '';
          groupedByProvider.get(prov)!.push(`  • ${v.name} (${v.id})${lang}`);
        }

        let output: string;
        if (groupedByProvider.size > 1) {
          output = `Available Voices:\n`;
          for (const [prov, voiceLines] of groupedByProvider) {
            output += `\n${prov}:\n${voiceLines.join('\n')}\n`;
          }
        } else {
          output = `Available Voices${provider ? ` for "${provider}"` : ''}:\n${lines.join('\n')}`;
        }

        return {
          success: true,
          output,
          data: { success: true, result: voices.map(v => v.id).join(', ') },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // --- TTS generation ---
      if (!input.text) {
        return {
          success: false,
          output: '',
          error: 'Text is required for text-to-speech generation. Provide text or use discover=list-engines / discover=list-voices.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // Parse speed
      const speed = input.speed ? parseFloat(input.speed) : 1.0;
      if (isNaN(speed) || speed < 0.5 || speed > 2.0) {
        return {
          success: false,
          output: '',
          error: 'Speed must be a number between 0.5 and 2.0.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // Parse voice settings for ElevenLabs
      let voice_settings: Record<string, number> | undefined;
      if (input.voiceSettings) {
        try {
          voice_settings = JSON.parse(input.voiceSettings);
        } catch {
          return {
            success: false,
            output: '',
            error: 'voiceSettings must be a valid JSON string. Example: \'{"stability": 0.5, "similarity_boost": 0.8}\'',
            durationMs: Math.round(performance.now() - startTime),
          };
        }
      }

      // Estimate cost
      const costEstimate = estimateTTSCost(input.text);

      // Generate audio
      const audioBlob = await textToSpeech(input.text, {
        provider: input.provider,
        voice: input.voice,
        engine: input.engine,
        language: input.language,
        model: input.model,
        speed,
        instructions: input.instructions,
        response_format: input.responseFormat,
        output_format: input.outputFormat,
        voice_settings,
        ssml: input.ssml === 'true',
      });

      // Create a playable blob URL
      const audioUrl = URL.createObjectURL(audioBlob);

      // Calculate approximate audio duration (rough estimate based on text length and speed)
      // Average speaking rate is ~150 words/min, ~5 chars/word
      const approxDurationSec = (input.text.length / 5 / 150) * 60 / speed;

      // Play the audio in the browser
      playAudioBlob(audioBlob).done.catch((err) => {
        console.warn('[TTS] Playback failed (user may have clicked away):', err);
      });

      const durationMs = Math.round(performance.now() - startTime);

      return {
        success: true,
        output: `🔊 Audio generated (${input.text.length} chars, ~${Math.round(approxDurationSec)}s, ~$${costEstimate.toFixed(4)} cost).\nText: "${input.text.slice(0, 200)}${input.text.length > 200 ? '...' : ''}"\nProvider: ${input.provider || 'aws-polly'} | Voice: ${input.voice || 'default'} | Speed: ${speed}x\n\nAudio is playing now in your browser.`,
        data: {
          success: true,
          result: audioUrl,
          duration: Math.round(approxDurationSec),
        },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Text-to-speech failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
