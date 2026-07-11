/**
 * builtin/imageGenTool.ts — Image Generation Tool
 *
 * Generates images from text descriptions using puter.ai.txt2img().
 * Supports premium engines:
 *   - black-forest-labs/flux-1.1-pro (FLUX Pro): best for photorealism, faces, cinematic art, landscapes
 *   - google/gemini-3-pro-image-preview (Nano Banana Pro): best for text rendering, infographics, posters, charts
 *   - qwen/qwen-image-2.0-pro (Qwen Image 2.0 Pro): best for high-end graphics, creation/editing, infographics, poster text
 *   - x-ai/grok-imagine-image (Grok Imagine): best for artistic, creative, imaginative, stylized art
 * Shows the generated image in an artifact panel and saves it to puter.fs.
 *
 * Tool name: image_generation
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { generateImage } from '@/services/aiService';
import type { ImageGenEngine } from '@/services/aiService';
import { getUid } from '@/services/authService';
import { saveGeneratedImage } from '@/services/puter';
import { saveArtifact } from '@/services/artifactService';

// ─── Engine presets ───

/** Map style presets to the best engine */
const STYLE_ENGINE_MAP: Record<string, ImageGenEngine> = {
  photorealistic: 'black-forest-labs/flux-1.1-pro',
  oil_painting: 'black-forest-labs/flux-1.1-pro',
  sketch: 'black-forest-labs/flux-1.1-pro',
  cinematic: 'black-forest-labs/flux-1.1-pro',
  digital_art: 'google/gemini-3-pro-image-preview',
  watercolor: 'google/gemini-3-pro-image-preview',
  pixel_art: 'google/gemini-3-pro-image-preview',
  anime: 'google/gemini-3-pro-image-preview',
};

/** Human labels for engines shown in the output */
const ENGINE_LABELS: Record<string, string> = {
  'black-forest-labs/flux-1.1-pro': 'FLUX Pro',
  'google/gemini-3-pro-image-preview': 'Nano Banana Pro',
  'qwen/qwen-image-2.0-pro': 'Qwen Image 2.0 Pro',
  'x-ai/grok-imagine-image': 'Grok Imagine',
};

// ─── Prompt-based auto-engine routing ───

/**
 * Keywords/phrases that indicate FLUX Pro (photorealism, humans, cinematic, nature).
 * Each keyword has a weight — higher = stronger signal for FLUX.
 */
const FLUX_KEYWORDS: [RegExp, number][] = [
  // Photorealism & humans
  [/\b(portrait|face|facial|headshot|selfie|profile photo)/i, 5],
  [/\b(person|people|human|woman|man|girl|boy|baby|child|actor|model)/i, 4],
  [/\b(skin|hair|eyes|beard|mustache|eyebrow|freckle|wrinkle)/i, 4],
  [/\b(photorealistic|hyper.?realistic|realistic photo|photograph|photography)/i, 5],
  // Nature & landscapes
  [/\b(landscape|mountain|ocean|beach|sunset|sunrise|forest|waterfall|river|lake)/i, 4],
  [/\b(nature|wildlife|animal|pet|cat|dog|horse|bird|fish|flower|tree|garden)/i, 3],
  // Cinematic & art
  [/\b(cinematic|movie|film|drama|epic|blockbuster)/i, 4],
  [/\b(dramatic lighting|moody|atmospheric|golden hour|film grain|bokeh)/i, 4],
  [/\b(oil painting|watercolor painting|sketch|drawing|pencil)/i, 2],
  // Architecture & urban
  [/\b(architecture|building|cityscape|skyline|interior|room|house)/i, 2],
  // Fashion & products
  [/\b(fashion|clothing|outfit|dress|jewelry|product shot|still life)/i, 3],
  // General photography terms
  [/\b(depth of field|shallow focus|macro|close.?up|wide.?angle|aperture)/i, 3],
];

/**
 * Keywords/phrases that indicate Nano Banana Pro (text, infographics, charts, layouts).
 * Each keyword has a weight — higher = stronger signal for Nano Banana.
 */
const NANO_BANANA_KEYWORDS: [RegExp, number][] = [
  // Text & typography
  [/\b(text|typography|font|lettering|calligraphy|words?|quote|slogan)/i, 5],
  [/\b(writing|label|title|heading|headline|caption|subtitle)/i, 4],
  // Data & charts
  [/\b(chart|graph|diagram|infographic|data visualization|plot|timeline)/i, 5],
  [/\b(spreadsheet|table|statistics|bar|pie|line|area).?(chart|graph)/i, 5],
  // Documents & forms
  [/\b(invoice|receipt|bill|statement|contract|agreement|certificate|diploma)/i, 5],
  [/\b(resume|CV|curriculum vitae|cover letter|form|application)/i, 4],
  [/\b(report|document|memo|newsletter|article|newspaper)/i, 4],
  // Marketing & ads
  [/\b(poster|flyer|banner|brochure|pamphlet|leaflet|billboard)/i, 5],
  [/\b(ad|advertisement|social media post|promo|promotion|campaign)/i, 4],
  [/\b(logo|brand|branding|icon|badge|emblem|seal|stamp)/i, 4],
  // Presentations & slides
  [/\b(slide|presentation|slideshow|powerpoint|keynote|deck)/i, 5],
  // UI & design
  [/\b(UI|user interface|mockup|wireframe|prototype|app design|website design)/i, 4],
  [/\b(layout|grid|composition|alignment|white.?space|margin)/i, 3],
  // Diagrams & flow
  [/\b(flowchart|flow.?chart|mind.?map|org.?chart|Venn|UML|ERD)/i, 5],
  [/(?:flow|process|workflow|pipeline).?(?:chart|diagram|map)/i, 4],
  // Educational & instructions
  [/\b(tutorial|guide|how.?to|step.?by.?step|instruction|manual)/i, 3],
  [/\b(map|floor.?plan|blueprint|schematic|technical drawing)/i, 4],
  // UI/UX specific
  [/\b(button|menu|navbar|sidebar|card|modal|dropdown|input field)/i, 3],
];

/**
 * Keywords/phrases that indicate Grok Imagine (artistic, creative, stylized, imaginative).
 * Each keyword has a weight — higher = stronger signal for Grok.
 */
const GROK_KEYWORDS: [RegExp, number][] = [
  // Creative & imaginative
  [/\b(imaginative|creative art|surreal|dreamlike|fantasy|whimsical)/i, 5],
  [/\b(imagination|creative vision|artistic interpretation|stylized art)/i, 4],
  // Sci-fi & futuristic
  [/\b(sci.?fi|science fiction|futuristic|cyberpunk|space|alien|robot|dystopian)/i, 4],
  [/\b(fantasy art|mythical|legendary|magical|enchanted|otherworldly)/i, 4],
  // Abstract & artistic
  [/\b(abstract art|modern art|contemporary|expressionist|impressionist)/i, 4],
  [/\b(concept art|character design|game art|rpg|video game|fantasy character)/i, 3],
  // Bold & vibrant
  [/\b(bold colors?vibrant|neon|psychedelic|pop art|graffiti|street art)/i, 3],
  // Editorial & illustration
  [/\b(editorial illustration|book cover|magazine cover|album art|poster art)/i, 3],
];

/**
 * Keywords/phrases that indicate Qwen Image 2.0 Pro (high-end graphics, creation/editing, mixed media).
 * Each keyword has a weight — higher = stronger signal for Qwen.
 */
const QWEN_KEYWORDS: [RegExp, number][] = [
  // High-end graphics & professional creation
  [/\b(high.?end graphics|premium graphic|professional design|masterpiece artwork)/i, 5],
  [/\b(graphic design|visual design|digital painting|concept art|illustration)/i, 4],
  [/\b(artwork|art piece|creative design|designer portfolio)/i, 3],
  // Image editing & manipulation (specific phrases, not general words)
  [/\b(photo editing|image editing|photo manipulation|image manipulation)/i, 5],
  [/\b(retouch|retouching|color grading|color correction|color balance)/i, 5],
  [/\b(photo composite|image composite|montage|collage|overlay effect)/i, 5],
  [/\b(background removal|background replace|cutout|extract subject|remove object)/i, 5],
  [/\b(colorize|recolor|recolorize|tint photo|filter effect|image filter)/i, 4],
  // Photo enhancement
  [/\b(upscale image|upscaling photo|enhance photo|enhance image|photo restoration)/i, 5],
  [/\b(resize image|crop photo|image crop|photo crop|image resize)/i, 4],
  // Mixed media & style transfer
  [/\b(style transfer|mixed media art|hybrid art|fusion style|multimedia art)/i, 5],
  [/\b(packaging design|product mockup|merchandise design|apparel graphic|t-shirt design)/i, 4],
  [/\b(business card design|letterhead|corporate identity|brand kit)/i, 4],
  // Web & social graphics (specific graphic design tasks)
  [/\b(hero image|og image|open graph|featured image|web banner)/i, 4],
  [/\b(thumbnail design|social media graphic|instagram post|facebook cover)/i, 3],
  // Resolution & quality enhancement
  [/\b(4K resolution|8K|HD quality|high resolution photo|ultra HD)/i, 4],
];

/**
 * Auto-select the best engine by analyzing the prompt content.
 * Uses keyword scoring across all 4 engines:
 *   - FLUX Pro (photorealism, faces, landscapes)
 *   - Nano Banana Pro (text, infographics, charts)
 *   - Qwen Image 2.0 Pro (high-end graphics, creation/editing, posters)
 *   - Grok Imagine (artistic, creative, imaginative, stylized)
 *
 * @returns The recommended engine and a reason string for display.
 */
function autoSelectEngine(prompt: string): { engine: ImageGenEngine; reason: string } {
  let fluxScore = 0;
  let nanoScore = 0;
  let qwenScore = 0;
  let grokScore = 0;

  // Score all engine keyword sets
  for (const [regex, weight] of FLUX_KEYWORDS) {
    const matches = prompt.match(regex);
    if (matches) fluxScore += weight * matches.length;
  }
  for (const [regex, weight] of NANO_BANANA_KEYWORDS) {
    const matches = prompt.match(regex);
    if (matches) nanoScore += weight * matches.length;
  }
  for (const [regex, weight] of QWEN_KEYWORDS) {
    const matches = prompt.match(regex);
    if (matches) qwenScore += weight * matches.length;
  }
  for (const [regex, weight] of GROK_KEYWORDS) {
    const matches = prompt.match(regex);
    if (matches) grokScore += weight * matches.length;
  }

  // Normalize by length: score per 100 characters
  const len = Math.max(prompt.length, 20);
  const fluxNorm = (fluxScore / len) * 100;
  const nanoNorm = (nanoScore / len) * 100;
  const qwenNorm = (qwenScore / len) * 100;
  const grokNorm = (grokScore / len) * 100;

  // JSDoc comment block
  /*
   * Auto-select the best engine by analyzing the prompt content.
   * Uses keyword scoring across all 4 engines:
   *   - FLUX Pro (photorealism, faces, landscapes)
   *   - Nano Banana Pro (text, infographics, charts)
   *   - Qwen Image 2.0 Pro (high-end graphics, creation/editing, posters)
   *   - Grok Imagine (artistic, creative, imaginative, stylized)
   */

  // Build a sorted list of all 4 engines
  const scores = [
    { engine: 'black-forest-labs/flux-1.1-pro' as ImageGenEngine, norm: fluxNorm, raw: fluxScore, label: 'FLUX Pro', key: 'photorealism' },
    { engine: 'google/gemini-3-pro-image-preview' as ImageGenEngine, norm: nanoNorm, raw: nanoScore, label: 'Nano Banana Pro', key: 'text/info' },
    { engine: 'qwen/qwen-image-2.0-pro' as ImageGenEngine, norm: qwenNorm, raw: qwenScore, label: 'Qwen Image 2.0 Pro', key: 'graphics/editing' },
    { engine: 'x-ai/grok-imagine-image' as ImageGenEngine, norm: grokNorm, raw: grokScore, label: 'Grok Imagine', key: 'artistic' },
  ].sort((a, b) => b.norm - a.norm);

  const top = scores[0];
  const second = scores[1];

  // If the top engine's score is at least 1.5x the second → decisive winner
  if (top.norm > 0 && top.norm > second.norm * 1.5) {
    return {
      engine: top.engine,
      reason: `${top.label} (${top.key} score ${top.norm.toFixed(1)} vs ${second.key} ${second.norm.toFixed(1)})`,
    };
  }

  // Close scores: use raw score tiebreaker (length-independent)
  const byRaw = [...scores].sort((a, b) => b.raw - a.raw);
  if (byRaw[0].raw > byRaw[1].raw) {
    return {
      engine: byRaw[0].engine,
      reason: `${byRaw[0].label} (stronger raw signals for ${byRaw[0].key})`,
    };
  }

  // Default to FLUX Pro for general image generation
  return {
    engine: 'black-forest-labs/flux-1.1-pro',
    reason: 'FLUX Pro (general purpose — default for mixed/ambiguous prompts)',
  };
}

// ─── Input/Output types ───

export type ImageGenInput = {
  prompt: string;
  /** Optional: style preset */
  style?: string;
  /** Optional: premium txt2img engine.
   *  'black-forest-labs/flux-1.1-pro' — FLUX Pro: best for photorealism, faces, humans, cinematic art, landscapes.
   *  'google/gemini-3-pro-image-preview' — Nano Banana Pro: best for text rendering, infographics, posters, charts, layouts.
   *  'qwen/qwen-image-2.0-pro' — Qwen Image 2.0 Pro: best for high-end graphics, creation/editing, photo manipulation, poster text.
   *  'x-ai/grok-imagine-image' — Grok Imagine: best for artistic, creative, imaginative, stylized art.
   *  If omitted, the engine is AUTO-SELECTED by analyzing your prompt content. */
  engine?: ImageGenEngine;
  /** Optional: input image URL or base64 data URL for image-to-image generation */
  inputImage?: string;
  /** Optional: MIME type of the input image (e.g. 'image/png') */
  inputImageMimeType?: string;
};

export type ImageGenOutput = {
  /** Base64 data URL of the generated image */
  imageBase64: string;
  /** Path in puter.fs where the image was saved */
  savedPath?: string;
  /** Prompt used to generate */
  prompt: string;
  /** Engine used for generation */
  engine: string;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    prompt: {
      type: 'string',
      description: 'A detailed text description of the image to generate. Include subject, style, mood, colors, lighting, and composition details for best results.',
    },
    style: {
      type: 'string',
      description: 'Optional style preset for the generated image.',
      enum: ['photorealistic', 'oil_painting', 'watercolor', 'sketch', 'digital_art', 'pixel_art', 'anime', 'cinematic'],
    },
    engine: {
      type: 'string',
      description: 'Premium txt2img engine. black-forest-labs/flux-1.1-pro (FLUX Pro) for photorealism, faces, humans, cinematic art. google/gemini-3-pro-image-preview (Nano Banana Pro) for text, infographics, posters, charts. qwen/qwen-image-2.0-pro (Qwen Image 2.0 Pro) for high-end graphics, creation/editing, photo manipulation. x-ai/grok-imagine-image (Grok Imagine) for artistic, creative, imaginative, stylized art. When omitted, the engine is AUTO-SELECTED by analyzing your prompt content.',
      enum: ['black-forest-labs/flux-1.1-pro', 'google/gemini-3-pro-image-preview', 'qwen/qwen-image-2.0-pro', 'x-ai/grok-imagine-image'],
    },
    inputImage: {
      type: 'string',
      description: 'Optional input image URL or base64 data URL for image-to-image generation. When provided, the AI generates a variation of the input image guided by the prompt.',
    },
    inputImageMimeType: {
      type: 'string',
      description: 'Optional MIME type of the input image (e.g. "image/png"). Used with Gemini image-to-image.',
    },
  },
  required: ['prompt'],
};

// ─── Blob to base64 ───

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to convert image blob to base64'));
    reader.readAsDataURL(blob);
  });
}

// ─── Tool ───

export class ImageGenerationTool extends RetraiTool<ImageGenInput, ImageGenOutput> {
  readonly name = 'image_generation';
  readonly description =
    'Generate images from text descriptions using AI premium engines. ' +
    'FLUX Pro (black-forest-labs/flux-1.1-pro) for photorealism, faces, cinematic art. ' +
    'Nano Banana Pro (google/gemini-3-pro-image-preview) for text, infographics, posters, charts. ' +
    'Qwen Image 2.0 Pro (qwen/qwen-image-2.0-pro) for high-end graphics, creation/editing, photo manipulation. ' +
    'Grok Imagine (x-ai/grok-imagine-image) for artistic, creative, imaginative, stylized art. ' +
    'The engine is automatically selected by analyzing your prompt content. ' +
    'Supports image-to-image via the inputImage field. ' +
    'The generated image is displayed in the conversation and saved to Puter storage.';
  readonly schema = SCHEMA;
  readonly category = 'creation';
  readonly requiresConfirmation = false;

  async execute(
    input: ImageGenInput,
    context: ToolContext,
  ): Promise<ToolResult<ImageGenOutput>> {
    const startTime = performance.now();

    // Validate prompt
    if (!input.prompt || !input.prompt.trim()) {
      return {
        success: false,
        output: '',
        error: 'A prompt is required to generate an image. Describe what you want to see.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const prompt = input.prompt.trim();

    // Resolve engine: explicit > prompt-based auto-route (if no style preset) > style-based default > flux-1.1-pro
    let engine: string;
    let autoReason: string | undefined;

    if (input.engine) {
      // User explicitly specified an engine
      engine = input.engine;
    } else if (input.style) {
      // Style preset maps to a known engine
      engine = STYLE_ENGINE_MAP[input.style] || 'black-forest-labs/flux-1.1-pro';
    } else {
      // No style preset — auto-route based on prompt content
      const auto = autoSelectEngine(prompt);
      engine = auto.engine;
      autoReason = auto.reason;
    }

    const engineLabel = ENGINE_LABELS[engine] || engine;

    // Build enhanced prompt with style
    let enhancedPrompt = prompt;
    if (input.style) {
      const styleLabels: Record<string, string> = {
        photorealistic: 'Photorealistic style, highly detailed, lifelike textures and lighting',
        oil_painting: 'Oil painting style, rich textures, visible brushstrokes, artistic',
        watercolor: 'Watercolor style, soft washes of color, flowing, delicate',
        sketch: 'Pencil sketch style, black and white, hand-drawn look',
        digital_art: 'Digital art style, crisp lines, vibrant colors, modern',
        pixel_art: 'Pixel art style, retro 8-bit aesthetic, blocky pixels',
        anime: 'Anime style, cel-shaded, expressive, Japanese animation aesthetic',
        cinematic: 'Cinematic style, dramatic lighting, film grain, movie-like quality',
      };
      if (styleLabels[input.style]) {
        enhancedPrompt = `${prompt}. Style: ${styleLabels[input.style]}`;
      }
    }

    const img2imgSuffix = input.inputImage ? ' (image-to-image)' : '';
    const autoNote = autoReason ? ` [auto: ${autoReason}]` : '';
    context.notify?.(
      `🎨 Generating image${img2imgSuffix} via ${engineLabel}${autoNote}: "${prompt.slice(0, 80)}${prompt.length > 80 ? '…' : ''}"`,
      'info',
    );

    try {
      // Generate the image using puter.ai.txt2img() with the specified engine
      const blob = await generateImage(enhancedPrompt, {
        model: engine,
        input_image: input.inputImage,
        input_image_mime_type: input.inputImageMimeType,
      });
      const durationMs = Math.round(performance.now() - startTime);

      // Convert blob to base64 data URL for display
      const base64 = await blobToBase64(blob);

      // Save to puter.fs using permission-scoped Pictures folder
      let savedPath: string | undefined;
      try {
        savedPath = await saveGeneratedImage(blob, prompt);
        context.notify?.(`💾 Image saved to RetraiUploads/Generated/Images/`, 'success');
      } catch (saveErr) {
        // Non-fatal: image is still generated, just couldn't save to puter.fs
        console.warn('[ImageGenTool] Failed to save image to puter.fs:', saveErr);
      }

      // Show the generated image in the artifact panel + save to persistent artifact index
      try {
        const uid = getUid();
        const safeName = prompt.slice(0, 40).replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase() + '.png';
        const artifactPayload = {
          id: 'img-' + Date.now(),
          filename: safeName,
          language: 'image',
          code: base64,
          createdAt: Date.now(),
          type: 'image',
        };
        // Open artifact panel
        const event = new CustomEvent('retrai-show-artifact-panel', {
          detail: {
            artifact: artifactPayload,
            sessionId: context.sessionId,
          },
        });
        window.dispatchEvent(event);
        // Save to persistent artifact index (fire-and-forget)
        if (uid) {
          saveArtifact({
            language: 'image',
            code: base64,
            filename: safeName,
            sessionId: context.sessionId,
          }, uid).catch((err) => {
            console.warn('[ImageGenTool] Failed to save image artifact:', err);
          });
        }
      } catch {
        // Non-fatal: if event dispatch fails, the image is still available in the output
      }

      const output = [
        `🎨 **Generated Image${img2imgSuffix}**`,
        ``,
        `**Prompt:** ${prompt}`,
        input.style ? `**Style:** ${input.style}` : '',
        `**Engine:** ${engineLabel}`,
        input.inputImage ? `**Source:** Input image provided for variation` : '',
        `**Duration:** ${durationMs}ms`,
        savedPath ? `💾 Saved to: \`${savedPath}\`` : '',
        ``,
        `The generated image has been displayed in the artifact panel` +
        (savedPath ? ` and saved to \`${savedPath}\`` : '') +
        `.`,
      ]
        .filter(Boolean)
        .join('\n');

      return {
        success: true,
        output,
        data: {
          imageBase64: base64,
          savedPath,
          prompt,
          engine,
        },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);

      // Provide helpful error messages
      let userMessage = errorMsg;
      if (errorMsg.includes('txt2img') || errorMsg.includes('not a function')) {
        userMessage = 'Image generation is not available in your current Puter plan. Some Puter tiers don\'t include txt2img support.';
      } else if (errorMsg.includes('rate limit') || errorMsg.includes('too many requests')) {
        userMessage = 'Image generation is rate-limited. Please wait a moment and try again.';
      } else if (errorMsg.includes('flux') || errorMsg.includes('nano-banana') || errorMsg.includes('qwen') || errorMsg.includes('grok-imagine') || errorMsg.includes('black-forest-labs') || errorMsg.includes('gemini')) {
        userMessage = `The "${engineLabel}" engine is not available on your current Puter plan. Try a different engine or check your Puter subscription.`;
      }

      context.notify?.(`❌ Image generation failed: ${userMessage.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: userMessage,
        durationMs,
      };
    }
  }

  canExecute(input: ImageGenInput): { allowed: boolean; reason?: string } {
    if (input.prompt && input.prompt.length > 4000) {
      return {
        allowed: false,
        reason: 'Prompt is too long (max 4000 characters). Please provide a shorter description.',
      };
    }
    return { allowed: true };
  }
}
