/**
 * builtin/fileReadTool.ts — File Read Tool
 *
 * Reads text files from Puter FS (user-scoped storage).
 * Uses puter.fs.read via storageService.
 *
 * Tool name: file_read
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getUid } from '@/services/authService';
import { fsReadText, fsReadTextUserFile } from '@/services/storageService';

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'Path to the file relative to your Puter user storage (e.g. "retrai/notes.txt")',
    },
    offset: {
      type: 'number',
      description: 'Optional byte offset to start reading from. Useful for reading specific portions of a file without loading the entire content.',
    },
    byte_count: {
      type: 'number',
      description: 'Number of bytes to read from the offset. Required if offset is provided. Use to read a fixed-size chunk from a specific position in the file.',
    },
  },
  required: ['path'],
};

// ─── Path resolution helpers ───

/**
 * Normalize a Puter FS path for use with storageService.
 * Handles:
 *   - "puter_path::~/path" → resolves ~ to users/{uid}
 *   - "puter_path::/users/{uid}/path" → passes through
 *   - "~/path" → resolves ~ to users/{uid}
 *   - "path/relative" → wrapped in users/{uid} by fsReadTextUserFile
 */
function normalizePuterPath(rawPath: string, uid: string): { normalized: string; isAbsolute: boolean } {
  let path = rawPath.trim();

  // Strip puter_path:: prefix if present
  const PUTER_PATH_PREFIX = 'puter_path::';
  if (path.startsWith(PUTER_PATH_PREFIX)) {
    path = path.slice(PUTER_PATH_PREFIX.length);
  }

  // Handle ~ shorthand — resolves to user's home directory
  if (path.startsWith('~/') || path === '~') {
    return {
      normalized: path.replace('~', `users/${uid}`),
      isAbsolute: true,
    };
  }

  // Already an absolute path (starts with /users/ or /AppData/)
  if (path.startsWith('/')) {
    return {
      normalized: path.startsWith('/') ? path.slice(1) : path,
      isAbsolute: true,
    };
  }

  // Relative path — will be scoped by fsReadTextUserFile
  return { normalized: path, isAbsolute: false };
}

// ─── Tool ───

export class FileReadTool extends RetraiTool<
  { path: string; offset?: number; byte_count?: number },
  { content: string; path: string }
> {
  readonly name = 'file_read';
  readonly description =
    'Read a text file from Puter FS (cloud storage). Returns the file contents as text. ' +
    'Use this to read configuration files, notes, logs, code files, or any text-based file stored on Puter. ' +
    'Supports reading specific byte ranges via offset and byte_count for large files. ' +
    'Works with files previously saved via file_write or uploaded through the Puter interface.\n' +
    'You can use paths like: "Documents/report.pdf" (relative to your home dir), ' +
    '"~/_retrai_uploads/image.jpg" (tilde shorthand for home), ' +
    'or "puter_path::~/file.txt" (Puter tag format).';
  readonly schema = SCHEMA;
  readonly category = 'storage';
  readonly requiresConfirmation = false;

  async execute(
    input: { path: string; offset?: number; byte_count?: number },
    context: ToolContext,
  ): Promise<ToolResult<{ content: string; path: string }>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to read files from Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const rawPath = input.path.trim();
    if (!rawPath) {
      return {
        success: false,
        output: '',
        error: 'A file path is required.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const readOptions: { offset?: number; byte_count?: number } = {};
    if (input.offset !== undefined) readOptions.offset = input.offset;
    if (input.byte_count !== undefined) readOptions.byte_count = input.byte_count;
    const hasRange = input.offset !== undefined || input.byte_count !== undefined;

    // Normalize the path (handle puter_path:: prefix, ~ shorthand)
    const { normalized: resolvedPath, isAbsolute } = normalizePuterPath(rawPath, uid);

    const rangeInfo = hasRange
      ? ` (bytes ${input.offset ?? 0}${input.byte_count !== undefined ? `-${(input.offset ?? 0) + input.byte_count}` : '-end'})`
      : '';
    context.notify?.(`📖 Reading file: ${resolvedPath}${rangeInfo}`, 'info');

    try {
      // For absolute paths (~/, /users/, puter_path::), read directly.
      // For relative paths, scope them through the user file helper.
      const content = isAbsolute
        ? await fsReadText(resolvedPath, readOptions)
        : await fsReadTextUserFile(uid, resolvedPath, readOptions);

      const durationMs = Math.round(performance.now() - startTime);

      const preview = content.length > 500
        ? content.slice(0, 500) + '\n... (truncated, full length: ' + content.length + ' chars)'
        : content;

      return {
        success: true,
        output: `📄 **${rawPath}** (${content.length} chars)${rangeInfo}\n\n\`\`\`\n${preview}\n\`\`\``,
        data: { content, path: rawPath },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);

      let userMessage = errorMsg;
      if (errorMsg.includes('not found') || errorMsg.includes('entry not found')) {
        userMessage = `File "${rawPath}" not found in Puter FS. Check the path and try again.`;
      }

      context.notify?.(`❌ Failed to read file: ${userMessage.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: userMessage,
        durationMs,
      };
    }
  }
}
