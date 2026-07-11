/**
 * builtin/zipExtractorTool.ts — ZIP Archive Tool
 *
 * Inspects ZIP archives and extracts individual files from them.
 * Supports ZIP files from Puter FS or data URLs.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { fsRead, userFsPath } from '@/services/storageService';
import { getUid } from '@/services/authService';
import { inspectZip, extractFromZip } from '@/services/fileExtractionService';

// ─── Input/Output types ───

export type ZipExtractorInput = {
  /** Path to the ZIP file in Puter FS (e.g., "projects/codebase.zip") */
  path?: string;
  /** Specific file to extract from within the archive. If omitted, lists contents. */
  extractPath?: string;
};

export type ZipExtractorOutput = {
  /** Text content (manifest listing or extracted file content) */
  text: string;
  /** Number of entries in the archive */
  entryCount: number;
  /** Whether this was a listing or an extraction */
  action: 'listed' | 'extracted';
  /** Name of the extracted file (if applicable) */
  extractedFile?: string;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'Path to a ZIP file in Puter virtual filesystem (e.g., "projects/codebase.zip").',
    },
    extractPath: {
      type: 'string',
      description: 'Optional: specific file path within the ZIP to extract and read (e.g., "src/index.ts"). If omitted, lists the archive contents.',
    },
  },
  required: ['path'],
};

// ─── Tool ───

export class ZipExtractorTool extends RetraiTool<ZipExtractorInput, ZipExtractorOutput> {
  readonly name = 'zip_extract';
  readonly description =
    'Inspect ZIP archives and extract files from them. ' +
    'Without extractPath, lists the archive contents (filtered to show source/code files). ' +
    'With extractPath, reads the specified file from within the archive and returns its text content. ' +
    'Use zip_inspect first to see what files are available, then zip_extract with extractPath to read a specific file. ' +
    'Automatically filters out node_modules/, .git/, dist/, __pycache__/ from listings.';
  readonly schema = SCHEMA;
  readonly category = 'filesystem';
  readonly requiresConfirmation = false;

  async execute(
    input: ZipExtractorInput,
    context: ToolContext,
  ): Promise<ToolResult<ZipExtractorOutput>> {
    const startTime = performance.now();

    if (!input.path) {
      return {
        success: false,
        output: '',
        error: 'Provide "path" to the ZIP file in Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      // Scope the path to the current user's Puter account storage
      const uid = getUid();
      const resolvedPath = uid ? userFsPath(uid, input.path) : input.path;
      const blob = await fsRead(resolvedPath);

      if (input.extractPath) {
        // Extract a specific file from the archive
        const buffer = await blob.arrayBuffer();
        const result = await extractFromZip(buffer, input.extractPath);

        const durationMs = Math.round(performance.now() - startTime);

        if (!result.text && result.warnings?.some(w => w.includes('not found'))) {
          return {
            success: false,
            output: '',
            error: result.warnings.join('\n'),
            durationMs,
          };
        }

        return {
          success: true,
          output: `📂 Extracted "${input.extractPath}" from ${input.path}:\n\n${result.text}`,
          data: {
            text: result.text,
            entryCount: 0,
            action: 'extracted',
            extractedFile: input.extractPath,
          },
          durationMs,
        };
      } else {
        // List archive contents
        const buffer = await blob.arrayBuffer();
        const result = await inspectZip(buffer, input.path);

        const durationMs = Math.round(performance.now() - startTime);

        return {
          success: true,
          output: result.text,
          data: {
            text: result.text,
            entryCount: result.entries?.length || 0,
            action: 'listed',
          },
          durationMs,
        };
      }
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `ZIP operation failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
