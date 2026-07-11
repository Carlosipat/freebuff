/**
 * builtin/docxReaderTool.ts — DOCX Text Extraction Tool
 *
 * Extracts text from Word (.docx) files using mammoth.js.
 * Supports DOCX from Puter FS or local machine paths.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { fsRead } from '@/services/storageService';
import { extractTextFromDocx } from '@/services/fileExtractionService';

// ─── Input/Output types ───

export type DocxReaderInput = {
  /** Path to the DOCX file in Puter FS (e.g., "documents/report.docx") */
  path?: string;
};

export type DocxReaderOutput = {
  /** Extracted text content */
  text: string;
  /** Total characters extracted */
  charCount: number;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'Path to a .docx file in Puter virtual filesystem (e.g., "documents/report.docx").',
    },
  },
  required: ['path'],
};

// ─── Tool ───

export class DocxReaderTool extends RetraiTool<DocxReaderInput, DocxReaderOutput> {
  readonly name = 'docx_read';
  readonly description =
    'Extract text content from Microsoft Word (.docx) files. ' +
    'Uses mammoth.js to convert the document to readable text. ' +
    'Supports DOCX files stored in Puter FS. ' +
    'Use this to read the text content of Word documents, reports, and formatted text files.';
  readonly schema = SCHEMA;
  readonly category = 'filesystem';
  readonly requiresConfirmation = false;

  async execute(
    input: DocxReaderInput,
    context: ToolContext,
  ): Promise<ToolResult<DocxReaderOutput>> {
    const startTime = performance.now();

    if (!input.path) {
      return {
        success: false,
        output: '',
        error: 'Provide "path" to the DOCX file in Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const blob = await fsRead(input.path);
      const buffer = await blob.arrayBuffer();
      const result = await extractTextFromDocx(buffer, input.path);

      const durationMs = Math.round(performance.now() - startTime);

      if (!result.text && result.warnings?.some(w => w.includes('failed'))) {
        return {
          success: false,
          output: '',
          error: result.warnings.join('\n'),
          durationMs,
        };
      }

      const maxOutputLen = 10000;
      const displayText = result.text.slice(0, maxOutputLen);
      const truncated = result.text.length > maxOutputLen;

      return {
        success: true,
        output: `📝 DOCX Text (${result.charCount} chars)${truncated ? ' — showing first ' + maxOutputLen + ' chars' : ''}:\n\n${displayText}${truncated ? '\n\n...[truncated]' : ''}`,
        data: {
          text: result.text,
          charCount: result.charCount,
        },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `DOCX reading failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
