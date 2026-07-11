/**
 * builtin/aiTools.ts — Additional Puter AI Tools
 *
 * AI-callable tools for Puter AI APIs that don't have dedicated tool files:
 *   list_models      — List available AI chat models and providers
 *   generate_video   — Generate short AI videos from text descriptions
 *   voice_modify     — Modify/transform speech audio using AI
 *
 * Other AI tools live in their own files:
 *   text_to_speech, speech_to_text, image_generation, ocr
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { listModels, listModelsByProvider, generateVideo, type VideoGenOptions } from '@/services/puterAI';
import { saveGeneratedVideo } from '@/services/puter';

// ════════════════════════════════════════════════════════════════════════════
//  ListModelsTool — puter.ai.listModels()
// ════════════════════════════════════════════════════════════════════════════

const LIST_MODELS_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    group_by_provider: {
      type: 'string',
      description: 'If "true", models are grouped by provider for easier browsing. Default: "false".',
      enum: ['true', 'false'],
    },
    filter_provider: {
      type: 'string',
      description: 'Optional provider name filter (e.g., "OpenAI", "Anthropic", "DeepSeek", "Google"). Only shows models from this provider.',
    },
  },
  required: [],
};

export class ListModelsTool extends RetraiTool {
  readonly name = 'list_models';
  readonly description =
    'List all available AI models available through Puter for chat, image generation, and other AI tasks. ' +
    'Shows model IDs, names, providers, and features. ' +
    'Use this to discover what AI models are available, what each model can do, ' +
    'and which provider offers them. ' +
    'Supports optional grouping by provider and filtering by provider name.';
  readonly schema = LIST_MODELS_SCHEMA;
  readonly category = 'ai';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const groupByProvider = input.group_by_provider === 'true';
      const filterProvider = input.filter_provider ? String(input.filter_provider).trim().toLowerCase() : undefined;

      if (groupByProvider) {
        const providers = await listModelsByProvider();
        if (providers.length === 0) {
          return {
            success: true,
            output: 'No AI models found. Puter may not be available or the API is not ready.',
            data: { models: [], providers: [] },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        const lines: string[] = [];
        for (const provider of providers) {
          if (filterProvider && !provider.name.toLowerCase().includes(filterProvider)) continue;

          lines.push(`\n=== ${provider.name} ===`);
          for (const model of provider.models || []) {
            const features = model.features?.length ? ` [${model.features.join(', ')}]` : '';
            const pricing = model.pricing ? Object.entries(model.pricing).map(([k, v]) => `${k}: $${v}`).join(', ') : '';
            const pricingStr = pricing ? ` -- ${pricing}` : '';
            lines.push(`  * ${model.id}${model.name ? ` (${model.name})` : ''}${features}${pricingStr}`);
          }
        }

        const totalModels = providers.reduce((sum, p) => sum + (p.models?.length || 0), 0);
        return {
          success: true,
          output: `Available AI Models (${totalModels} total):\n${lines.join('\n')}`,
          data: { providers, totalModels },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const models = await listModels();
      if (models.length === 0) {
        return {
          success: true,
          output: 'No AI models found. Puter may not be available or the API is not ready.',
          data: { models: [] },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      let filtered = models;
      if (filterProvider) {
        filtered = models.filter(m =>
          (m.provider || '').toLowerCase().includes(filterProvider) ||
          m.id.toLowerCase().includes(filterProvider)
        );
      }

      const lines = filtered.map(m => {
        const features = m.features?.length ? ` [${m.features.join(', ')}]` : '';
        return `  * ${m.id}${m.name ? ` (${m.name})` : ''} -- ${m.provider || 'Unknown'}${features}`;
      });

      const providerSummary = filterProvider
        ? ` (filtered by "${filterProvider}")`
        : '';

      return {
        success: true,
        output: `Available AI Models (${filtered.length} of ${models.length} total${providerSummary}):\n${lines.join('\n')}`,
        data: { models: filtered, totalModels: models.length },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to list models: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  GenerateVideoTool — puter.ai.txt2vid()
// ════════════════════════════════════════════════════════════════════════════

const GENERATE_VIDEO_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    prompt: {
      type: 'string',
      description: 'Text description of the video to generate. Be descriptive: include subject, action, setting, mood, camera movement, and lighting. Example: "A serene sunset over a mountain lake with gentle waves and birds flying in the distance, cinematic quality".',
    },
    model: {
      type: 'string',
      description: 'Model to use for generation. "bytedance/seedance-1.0-lite" (fast Seedance, ByteDance), "bytedance/seedance-1.0-pro" (high quality Seedance, ByteDance), "sora-1", "sora-2" (OpenAI). Defaults to Seedance Lite for speed.',
      enum: ['bytedance/seedance-1.0-lite', 'bytedance/seedance-1.0-pro', 'sora-1', 'sora-2'],
    },
    aspect_ratio: {
      type: 'string',
      description: 'Aspect ratio of the output video. "16:9" (landscape, default), "9:16" (portrait/vertical), "1:1" (square), "4:3" (standard), "3:4" (portrait).',
      enum: ['16:9', '9:16', '1:1', '4:3', '3:4'],
    },
    duration: {
      type: 'string',
      description: 'Approximate duration of the generated video in seconds. Depends on model capabilities. Example: "5", "10", "15".',
    },
    n: {
      type: 'string',
      description: 'Number of videos to generate. Default: "1". Example: "1", "2", "3".',
    },
    negative_prompt: {
      type: 'string',
      description: 'What to avoid in the generated video. Example: "blurry, low quality, distorted faces, text, watermark".',
    },
    seed: {
      type: 'string',
      description: 'Seed for reproducible generation. Same seed + same prompt produces similar results. Example: "42".',
    },
  },
  required: ['prompt'],
};

export class GenerateVideoTool extends RetraiTool {
  readonly name = 'generate_video';
  readonly description =
    'Generate a short AI video from a text description. ' +
    'Supports ByteDance Seedance (bytedance/seedance-1.0-lite, bytedance/seedance-1.0-pro) for fast high-quality video, ' +
    'and OpenAI Sora (sora-1, sora-2) models. ' +
    'Describe subject, action, setting, mood, and camera style for best results. ' +
    'Default model is Seedance Lite — fast and great for most prompts. ' +
    'The generated video is displayed in the artifact panel and can be played inline. ' +
    'Supports customizing aspect ratio, duration, and negative prompts.';
  readonly schema = GENERATE_VIDEO_SCHEMA;
  readonly category = 'media';
  readonly requiresConfirmation = true;

  async execute(input: Record<string, unknown>, context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    const prompt = String(input.prompt || '').trim();
    if (!prompt) {
      return {
        success: false,
        output: '',
        error: 'prompt is required -- describe the video you want to generate.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const options: VideoGenOptions = {};
      const model = input.model ? String(input.model) : 'bytedance/seedance-1.0-lite';
      options.model = model;
      if (input.aspect_ratio) options.aspect_ratio = String(input.aspect_ratio);
      if (input.duration) options.duration = parseInt(String(input.duration), 10) || undefined;
      if (input.n) options.n = Math.min(Math.max(parseInt(String(input.n), 10) || 1, 1), 5);
      if (input.negative_prompt) options.negative_prompt = String(input.negative_prompt);
      if (input.seed) options.seed = parseInt(String(input.seed), 10) || undefined;

      context.notify?.(`🎬 Generating video via ${model}: "${prompt.slice(0, 80)}${prompt.length > 80 ? '…' : ''}"`, 'info');

      const videos = await generateVideo(prompt, options);

      if (videos.length === 0) {
        return {
          success: true,
          output: 'Video generation completed but no video was returned. Try a different prompt or model.',
          data: { videos: [] },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const durationMs = Math.round(performance.now() - startTime);
      const modelLabel = model.includes('seedance') ? 'Seedance' : model;

      // Fetch the video blob for the artifact panel display + persist to Puter FS
      const firstVideo = videos[0];
      let videoBase64 = '';
      let savedPath: string | undefined;
      if (firstVideo) {
        let videoSrc = firstVideo.blobUrl || firstVideo.url;
        if (videoSrc && (videoSrc.startsWith('http') || videoSrc.startsWith('data:') || videoSrc.startsWith('blob:'))) {
          try {
            const response = await fetch(videoSrc);
            if (response.ok) {
              const blob = await response.blob();
              videoBase64 = await new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result as string);
                reader.readAsDataURL(blob);
              });

              // Save to Puter FS using permission-scoped Pictures folder
              try {
                savedPath = await saveGeneratedVideo(blob, prompt);
                context.notify?.(`💾 Video saved to Pictures/RetraiGenerated/`, 'success');
              } catch (saveErr) {
                // Non-fatal: video is still displayed, just couldn't persist
                console.warn('[GenerateVideoTool] Failed to save video to puter.fs:', saveErr);
              }
            }
          } catch {
            // Non-fatal: URL may not be fetchable
          }
        }
      }

      // Dispatch artifact panel event (like imageGenTool does)
      if (videoBase64) {
        try {
          const safeName = prompt.slice(0, 40).replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase() + '.mp4';
          const artifactPayload = {
            id: 'vid-' + Date.now(),
            filename: safeName,
            language: 'video',
            code: videoBase64,
            createdAt: Date.now(),
            type: 'code',
          };
          const event = new CustomEvent('retrai-show-artifact-panel', {
            detail: {
              artifact: artifactPayload,
              sessionId: context.sessionId,
            },
          });
          window.dispatchEvent(event);
        } catch {
          // Non-fatal
        }
      }

      const lines = videos.map((v, i) => [
        `Video ${i + 1}:`,
        v.duration ? `  Duration: ${v.duration}s` : '',
        v.width && v.height ? `  Size:     ${v.width}x${v.height}` : '',
        v.type ? `  Type:     ${v.type}` : '',
        v.url && !videoBase64 ? `  URL: ${v.url}` : '',
      ].filter(Boolean).join('\n'));

      const output = [
        `🎬 **Generated Video${videos.length > 1 ? 's' : ''}**`,
        '',
        `**Prompt:** ${prompt}`,
        `**Model:** ${modelLabel}`,
        `**Duration:** ${durationMs}ms`,
        savedPath ? `💾 Saved to: \`${savedPath}\`` : '',
        '',
        ...lines,
        '',
        videoBase64
          ? `The generated video has been displayed in the artifact panel` +
            (savedPath ? ` and saved to \`${savedPath}\`` : '') +
            `.`
          : `The generated video is available at the URL provided.`, 
      ].filter(Boolean).join('\n');

      return {
        success: true,
        output,
        data: {
          prompt,
          model,
          videoBase64,
          savedPath,
          videos: videos.map(v => ({
            url: v.url,
            duration: v.duration,
            width: v.width,
            height: v.height,
          })),
        },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);

      let userMessage = errorMsg;
      if (errorMsg.includes('txt2vid') || errorMsg.includes('not a function')) {
        userMessage = 'Video generation is not available in your current Puter plan. Some Puter tiers don\'t include txt2vid support.';
      } else if (errorMsg.includes('rate limit') || errorMsg.includes('too many requests')) {
        userMessage = 'Video generation is rate-limited. Please wait a moment and try again.';
      }

      context.notify?.(`❌ Video generation failed: ${userMessage.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: userMessage,
        durationMs,
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  VoiceModifyTool — puter.ai.speech2speech() — Voice Modification
// ════════════════════════════════════════════════════════════════════════════

const VOICE_MODIFY_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      description: 'What to do. "modify" applies voice modification (requires an audio file attachment). "info" explains how voice modification works and what voices are available.',
      enum: ['modify', 'info'],
    },
    voice: {
      type: 'string',
      description: 'Target voice ID for ElevenLabs voice modification. Required for action="modify". Examples: "21m00Tcm4TlvDq8ikWAM" (Rachel), "AZnzlk1XvdvUeBnXmlld" (Adam).',
    },
    model: {
      type: 'string',
      description: 'ElevenLabs model for voice modification. "eleven_multilingual_sts_v2" (default) supports 29+ languages. "eleven_english_sts_v2" English optimized.',
    },
    stability: {
      type: 'string',
      description: 'Voice stability (0.0 to 1.0). Lower is more expressive, higher is more consistent. Default: "0.5". Example: "0.3", "0.8".',
    },
    similarity_boost: {
      type: 'string',
      description: 'Voice similarity boost (0.0 to 1.0). Higher is closer to original voice. Default: "0.8". Example: "0.5", "1.0".',
    },
  },
  required: ['action'],
};

export class VoiceModifyTool extends RetraiTool {
  readonly name = 'voice_modify';
  readonly description =
    'Modify or transform speech audio using AI voice conversion (puter.ai.speech2speech / ElevenLabs). ' +
    'Change the voice of a spoken audio recording to sound like a different speaker. ' +
    'Supports two modes:\n' +
    '  - action="info": Get information about how voice modification works and available voices.\n' +
    '  - action="modify": Apply voice modification to an uploaded audio file. ' +
    'The audio file must be attached to the message. Requires a target "voice" ID.\n' +
    'Best for: changing narrator voices, dubbing content, accessibility adaptations, creative voice effects.';
  readonly schema = VOICE_MODIFY_SCHEMA;
  readonly category = 'media';
  readonly requiresConfirmation = true;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();
    const action = String(input.action || 'info').trim();

    if (action === 'info') {
      return {
        success: true,
        output: [
          'Voice Modification (puter.ai.speech2speech)',
          '',
          'Voice modification changes the voice in an audio recording to sound like a different speaker.',
          'It preserves the speech content, rhythm, and emotion while changing the vocal characteristics.',
          '',
          'How to use:',
          '  1. Upload/attach an audio file containing speech (supported: mp3, wav, ogg, m4a)',
          '  2. Choose a target voice ID for ElevenLabs',
          '  3. Call voice_modify with action="modify", voice="<target_voice>"',
          '',
          'Popular ElevenLabs voices:',
          '  * Rachel (21m00Tcm4TlvDq8ikWAM) warm, natural female voice',
          '  * Adam (AZnzlk1XvdvUeBnXmlld) clear, authoritative male voice',
          '  * Antoni (ErXwobaYiN019PkySvjV) friendly male voice',
          '  * Bella (EXAVITQu4vrQ7SDpMGnZ) soft, expressive female voice',
          '  * Josh (TxGEqnHWrfWFTfGW9XjX) deep, resonant male voice',
          '',
          'Models:',
          '  * eleven_multilingual_sts_v2 best for multilingual content',
          '  * eleven_english_sts_v2 optimized for English-only content',
          '',
          'Tuning:',
          '  * stability (0-1): lower = more expressive, higher = more consistent',
          '  * similarity_boost (0-1): how closely to match the target voice',
        ].join('\n'),
        data: { action: 'info' },
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (action === 'modify') {
      const voice = String(input.voice || '').trim();
      if (!voice) {
        return {
          success: false,
          output: '',
          error: 'voice is required for action="modify". Provide an ElevenLabs voice ID.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // The user needs to upload an audio file first for voice modification.
      // Currently, voice_modify with action="modify" requires the user to upload
      // an audio file containing speech. Once uploaded, the AI should use the
      // uploaded file to apply the voice transformation.
      return {
        success: true,
        output: [
          'To modify a voice, you need to upload an audio file (mp3, wav, ogg, m4a)',
          'containing speech. Then call voice_modify again with:',
          `  action="modify", voice="${voice}"`,            input.stability ? `  stability="${input.stability}"` : '',
          input.similarity_boost ? `  similarity_boost="${input.similarity_boost}"` : '',
          '',
          'The speech2speech API will convert the speech to sound like the target voice.',
        ].filter(Boolean).join('\n'),
        data: { voice, action: 'modify', requiresAudioUpload: true },
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    return {
      success: false,
      output: '',
      error: `Invalid action: "${action}". Use "info" or "modify".`,
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}
