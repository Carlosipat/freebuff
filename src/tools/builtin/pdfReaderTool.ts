/**
 * builtin/pdfReaderTool.ts — PDF Text Extraction Tool
 *
 * Extracts text from PDF files using pdfjs-dist.
 * Supports PDFs from Puter FS or local machine paths.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { fsRead } from '@/services/storageService';
import { extractTextFromPdf } from '@/services/fileExtractionService';

// ─── Input/Output types ───

export type PdfReaderInput = {
  /** Path to the PDF in Puter FS (e.g., "documents/report.pdf") */
  path?: string;
  /** Local machine file path (e.g., "C:\\Users\\me\\report.pdf") — requires shell server */
  localPath?: string;
  /** Whether to extract all pages or just a summary (default: full text) */
  mode?: 'full' | 'summary';
  /** Max pages to extract (default: all) */
  maxPages?: number;
};

export type PdfReaderOutput = {
  /** Extracted text content */
  text: string;
  /** Number of pages in the PDF */
  pageCount: number;
  /** Number of pages actually extracted */
  pagesExtracted: number;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'Path to a PDF file in Puter virtual filesystem (e.g., "documents/report.pdf").',
    },
    localPath: {
      type: 'string',
      description: 'Path to a PDF file on the local machine (e.g., "C:/Users/me/report.pdf"). Requires the shell server to be running.',
    },
    mode: {
      type: 'string',
      description: '"full" extracts all text; "summary" extracts first page + page count. Default: "full".',
      enum: ['full', 'summary'],
    },
    maxPages: {
      type: 'string',
      description: 'Maximum number of pages to extract (e.g., "5"). Default: all pages.',
    },
  },
  required: [],
};

// ─── Tool ───

export class PdfReaderTool extends RetraiTool<PdfReaderInput, PdfReaderOutput> {
  readonly name = 'pdf_read';
  readonly description =
    'Extract text content from PDF files. Uses pdf.js to parse the PDF and return readable text. ' +
    'Supports PDFs stored in Puter FS or on your local machine. ' +
    'Use "summary" mode for a quick overview of document structure, or "full" for complete text extraction. ' +
    'For scanned/image-based PDFs, the text may be empty — use the ocr tool on individual pages instead.';
  readonly schema = SCHEMA;
  readonly category = 'filesystem';
  readonly requiresConfirmation = false;

  requiresConfirmationForInput(input: PdfReaderInput): boolean {
    return !!input.localPath;
  }

  async execute(
    input: PdfReaderInput,
    context: ToolContext,
  ): Promise<ToolResult<PdfReaderOutput>> {
    const startTime = performance.now();

    if (!input.path && !input.localPath) {
      return {
        success: false,
        output: '',
        error: 'Provide either "path" (Puter FS) or "localPath" (local machine) to the PDF file.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      let result;

      if (input.path) {
        const blob = await fsRead(input.path);
        const buffer = await blob.arrayBuffer();
        result = await extractTextFromPdf(buffer, input.path);
      } else if (input.localPath) {
        // Local file reading via shell server is no longer available — shell execution was removed
        throw new Error('localPath is not supported: shell execution has been removed');
      } else {
        throw new Error('No valid PDF source provided');
      }

      const durationMs = Math.round(performance.now() - startTime);

      if (!result.text && result.warnings?.some(w => w.includes('failed'))) {
        return {
          success: false,
          output: '',
          error: result.warnings.join('\n'),
          durationMs,
        };
      }

      // Truncate for output
      const maxOutputLen = input.mode === 'summary' ? 2000 : 10000;
      const displayText = result.text.slice(0, maxOutputLen);
      const truncated = result.text.length > maxOutputLen;

      return {
        success: true,
        output: `PDF Text (${result.charCount} chars)${truncated ? ' — showing first ' + maxOutputLen + ' chars' : ''}:\n\n${displayText}${truncated ? '\n\n...[truncated]' : ''}`,
        data: {
          text: result.text,
          pageCount: parseInt(result.warnings?.[0]?.match(/\d+/)?.[0] || '0', 10),
          pagesExtracted: parseInt(result.warnings?.[0]?.match(/\d+/)?.[0] || '0', 10),
        },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `PDF reading failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
