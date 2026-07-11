/**
 * builtin/ocrTool.ts — Image OCR Tool
 *
 * Extracts text from images using Puter's AI img2txt capability.
 * Supports images from Puter FS paths, local file paths, or base64 data URLs.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { fsRead } from '@/services/storageService';
import { extractTextFromImage } from '@/services/ocrService';

// ─── Input/Output types ───

export type OcrInput = {
  /** Path to the image file in Puter FS (e.g., "myproject/screenshot.png") */
  path?: string;
  /** Local machine file path (e.g., "C:\\Users\\me\\screenshot.png") — requires shell server */
  localPath?: string;
  /** Base64 data URL of the image */
  dataUrl?: string;
};

export type OcrOutput = {
  /** The extracted text */
  text: string;
  /** Source of the image */
  source: string;
  /** Method used */
  method: string;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'FULL Puter FS path to an image file (e.g., "RetraiUploads/{sessionId}/filename.png"). This MUST be the full path returned by a previous file upload, not just a bare filename. Supports PNG, JPG, GIF, WebP, BMP.',
    },
    localPath: {
      type: 'string',
      description: '[NOT SUPPORTED] Local file paths are not currently supported — this field will always fail. Use "path" (Puter FS) or "dataUrl" instead.',
    },
    dataUrl: {
      type: 'string',
      description: 'Base64 data URL of an image (e.g., "data:image/png;base64,...").',
    },
  },
  required: [],
};

// ─── Tool ───

export class OcrTool extends RetraiTool<OcrInput, OcrOutput> {
  readonly name = 'ocr';
  readonly description =
    'Extract text from images using AI-powered OCR (Optical Character Recognition). ' +
    'Supports PNG, JPG, GIF, WebP, BMP images from Puter FS or data URLs. ' +
    'NOTE: localPath is NOT supported — it will always fail. Use "path" or "dataUrl" instead. ' +
    'Returns the text content detected in the image. ' +
    'Use this when you need to read text from screenshots, photos of documents, scanned pages, or any image containing text. ' +
    'IMPORTANT: The "path" parameter must be the FULL Puter FS path (e.g., "RetraiUploads/{sessionId}/filename.png"), ' +
    'not a bare filename. If you only have a base64 data URL or a File object, use "dataUrl" instead.';
  readonly schema = SCHEMA;
  readonly category = 'filesystem';
  readonly requiresConfirmation = false;

  requiresConfirmationForInput(input: OcrInput): boolean {
    return !!input.localPath;
  }

  async execute(
    input: OcrInput,
    context: ToolContext,
  ): Promise<ToolResult<OcrOutput>> {
    const startTime = performance.now();

    if (!input.path && !input.localPath && !input.dataUrl) {
      return {
        success: false,
        output: '',
        error: 'Provide one of: "path" (Puter FS), "localPath" (local machine), or "dataUrl" (base64 image).',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      let result;

      if (input.path) {
        // Read from Puter FS
        const blob = await fsRead(input.path);
        const ocrResult = await extractTextFromImage(blob);
        result = {
          text: ocrResult.text,
          charCount: ocrResult.charCount,
          method: 'ocr' as const,
          warnings: [`OCR performed on ${input.path}`],
        };
      } else if (input.localPath) {
        // Local file reading via shell server is no longer available — shell execution was removed
        throw new Error('localPath is not supported: shell execution has been removed');
      } else if (input.dataUrl) {
        // Convert data URL to Blob
        const response = await fetch(input.dataUrl);
        const blob = await response.blob();
        const ocrResult = await extractTextFromImage(blob);
        result = {
          text: ocrResult.text,
          charCount: ocrResult.charCount,
          method: 'ocr' as const,
        };
      } else {
        throw new Error('No valid image source provided');
      }

      const durationMs = Math.round(performance.now() - startTime);

      if (result.text) {
        return {
          success: true,
          output: `OCR Result (${result.charCount} chars):\n\n${result.text.slice(0, 5000)}${result.text.length > 5000 ? '\n\n...[truncated]' : ''}`,
          data: {
            text: result.text,
            source: input.path || input.localPath || 'data URL',
            method: result.method,
          },
          durationMs,
        };
      }

      return {
        success: true,
        output: `No text detected in the image.${result.warnings?.length ? `\n${result.warnings.join('\n')}` : ''}`,
        data: { text: '', source: input.path || input.localPath || 'data URL', method: result.method },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `OCR failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
