/**
 * builtin/speechToTextTool.ts — Speech-to-Text Tool
 *
 * Transcribes audio to text using Puter's AI speech2txt capability.
 * Supports OpenAI (whisper, gpt-4o-transcribe) and xAI (Grok) providers.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { speechToText } from '@/services/aiService';

// ─── Input/Output types ───

export type SpeechToTextInput = {
  /** Source of the audio: a Puter FS path, URL, or the text "record" to trigger mic recording */
  source?: string;
  /** STT provider: 'openai' (default) or 'xai' */
  provider?: string;
  /** Model: whisper-1, gpt-4o-mini-transcribe, gpt-4o-transcribe (OpenAI) */
  model?: string;
  /** ISO language code hint (e.g., 'en', 'es', 'fr') */
  language?: string;
  /** Set to "true" to translate the transcribed audio to English */
  translate?: string;
  /** Context prompt for Whisper models */
  prompt?: string;
};

export type SpeechToTextOutput = {
  /** The transcribed text */
  text: string;
  /** Source identifier */
  source: string;
  /** Provider used */
  provider: string;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    source: {
      type: 'string',
      description: 'Audio source: a Puter FS path (e.g., "recordings/meeting.wav"), a public URL (e.g., "https://example.com/audio.mp3"), or use "record" to trigger microphone recording in the browser. Supported formats: MP3, WAV, M4A, OGG, FLAC.',
    },
    provider: {
      type: 'string',
      description: 'STT provider: "openai" (default, supports whisper-1, gpt-4o-transcribe) or "xai" (Grok).',
      enum: ['openai', 'xai'],
    },
    model: {
      type: 'string',
      description: 'Model for OpenAI provider: "whisper-1", "gpt-4o-mini-transcribe", "gpt-4o-transcribe", "gpt-4o-transcribe-diarize".',
    },
    language: {
      type: 'string',
      description: 'ISO language code hint to improve accuracy (e.g., "en" for English, "es" for Spanish, "fr" for French, "ar" for Arabic).',
    },
    translate: {
      type: 'string',
      description: 'Set to "true" to translate the transcribed audio to English. Default: false.',
    },
    prompt: {
      type: 'string',
      description: 'Optional context prompt to guide the transcription model (e.g., technical terms, names, or domain-specific vocabulary).',
    },
  },
};

// ─── Tool ───

export class SpeechToTextTool extends RetraiTool<SpeechToTextInput, SpeechToTextOutput> {
  readonly name = 'speech_to_text';
  readonly description =
    'Transcribe audio to text using AI-powered speech recognition. ' +
    'Supports MP3, WAV, M4A, OGG, FLAC audio files via Puter FS paths or URLs. ' +
    'Providers: OpenAI (whisper-1, gpt-4o-transcribe) and xAI (Grok). ' +
    'Use this to convert speech recordings, voice messages, meeting recordings, or any audio into written text. ' +
    'Can also trigger browser microphone recording with source="record".';
  readonly schema = SCHEMA;
  readonly category = 'ai';
  readonly requiresConfirmation = false;

  async execute(
    input: SpeechToTextInput,
    context: ToolContext,
  ): Promise<ToolResult<SpeechToTextOutput>> {
    const startTime = performance.now();

    if (!input.source) {
      return {
        success: false,
        output: '',
        error: 'Provide a "source": a Puter FS path to an audio file, a URL, or "record" to use the microphone.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      let audioSource: string | File | Blob;

      if (input.source === 'record') {
        // Trigger browser microphone recording
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const mediaRecorder = new MediaRecorder(stream, {
            mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
              ? 'audio/webm;codecs=opus'
              : 'audio/webm',
          });
          const chunks: Blob[] = [];

          const recording = await new Promise<Blob>((resolve, reject) => {
            mediaRecorder.ondataavailable = (e) => {
              if (e.data.size > 0) chunks.push(e.data);
            };
            mediaRecorder.onstop = () => {
              stream.getTracks().forEach(t => t.stop());
              resolve(new Blob(chunks, { type: 'audio/webm' }));
            };
            mediaRecorder.onerror = () => {
              stream.getTracks().forEach(t => t.stop());
              reject(new Error('Recording failed'));
            };
            mediaRecorder.start();
            // Stop after 30 seconds max
            setTimeout(() => {
              if (mediaRecorder.state === 'recording') mediaRecorder.stop();
            }, 30000);
          });

          audioSource = recording;
        } catch (err: any) {
          return {
            success: false,
            output: '',
            error: `Microphone access denied: ${err?.message || 'Please allow microphone permission to record audio.'}`,
            durationMs: Math.round(performance.now() - startTime),
          };
        }
      } else {
        // Use the source string as a URL or Puter FS path
        audioSource = input.source;
      }

      const response = await speechToText(audioSource, {
        provider: (input.provider as 'openai' | 'xai') || 'openai',
        model: input.model || 'gpt-4o-mini-transcribe',
        language: input.language,
        translate: input.translate === 'true',
        prompt: input.prompt,
      });

      const durationMs = Math.round(performance.now() - startTime);
      const srcLabel = input.source === 'record' ? '🎤 Microphone recording' : input.source;

      if (response) {
        return {
          success: true,
          output: `Transcription (${srcLabel}):\n\n${response}`,
          data: {
            text: response,
            source: srcLabel,
            provider: input.provider || 'openai',
          },
          durationMs,
        };
      }

      return {
        success: true,
        output: 'No speech detected in the audio.',
        data: { text: '', source: srcLabel, provider: input.provider || 'openai' },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Speech-to-text failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
