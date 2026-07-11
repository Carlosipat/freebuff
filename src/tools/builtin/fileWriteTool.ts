/**
 * builtin/fileWriteTool.ts — File Write Tool
 *
 * Writes text content to files on Puter FS (user-scoped storage).
 * Creates parent directories automatically.
 * Uses puter.fs.write via storageService.
 *
 * Tool name: file_write
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getUid } from '@/services/authService';
import { fsWrite, fsWriteUserFile } from '@/services/storageService';

// ─── Path resolution helpers ───

/**
 * Normalize a Puter FS path for use with storageService.
 * Handles:
 *   - "puter_path::~/path" → resolves ~ to users/{uid}
 *   - "puter_path::/users/{uid}/path" → passes through
 *   - "~/path" → resolves ~ to users/{uid}
 *   - "path/relative" → wrapped in users/{uid} by fsWriteUserFile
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
      normalized: path.slice(1),
      isAbsolute: true,
    };
  }

  // Relative path — will be scoped by fsWriteUserFile
  return { normalized: path, isAbsolute: false };
}

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'Path where to save the file to your Puter storage. Use "Documents/file.txt" (relative), "~/_retrai_uploads/img.png" (tilde shorthand for home), or "puter_path::~/file.txt" (Puter tag format).',
    },
    content: {
      type: 'string',
      description: 'Text content to write to the file. For code files, include the full code with proper formatting.',
    },
    dedupeName: {
      type: 'boolean',
      description: 'If true and a file with the same name already exists, Puter will automatically rename the new file (e.g. "file (2).txt"). Defaults to false (overwrites).',
    },
    createMissingParents: {
      type: 'boolean',
      description: 'If true, Puter will automatically create any missing parent directories in the path. Defaults to false (parent dirs must exist or be created manually).',
    },
  },
  required: ['path', 'content'],
};

// ─── Tool ───

export class FileWriteTool extends RetraiTool<
  { path: string; content: string; dedupeName?: boolean; createMissingParents?: boolean },
  { path: string }
> {
  readonly name = 'file_write';
  readonly description =
    'Write text content to a file on Puter FS (cloud storage). ' +
    'Creates parent directories automatically by default. ' +
    'Supports automatic rename on conflict via dedupeName option. ' +
    'Use this to save notes, code files, configuration files, logs, or any text-based content to Puter storage. ' +
    'Files can later be read with file_read or listed with file_list.\n' +
    'You can use paths like: "Documents/report.txt" (relative to your home dir), ' +
    '"~/_retrai_uploads/image.png" (tilde shorthand for home), ' +
    'or "puter_path::~/file.txt" (Puter tag format).';
  readonly schema = SCHEMA;
  readonly category = 'storage';
  readonly requiresConfirmation = true;

  async execute(
    input: { path: string; content: string; dedupeName?: boolean; createMissingParents?: boolean },
    context: ToolContext,
  ): Promise<ToolResult<{ path: string }>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to write files to Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const filePath = input.path.trim();
    const content = input.content;

    if (!filePath) {
      return {
        success: false,
        output: '',
        error: 'A file path is required.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!content) {
      return {
        success: false,
        output: '',
        error: 'File content is required.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const dedupeStr = input.dedupeName ? ' (dedupe on)' : '';
    context.notify?.(`💾 Saving file: ${filePath} (${content.length} chars)${dedupeStr}`, 'info');

    try {
      const writeOptions: { dedupeName?: boolean; createMissingParents?: boolean } = {};
      if (input.dedupeName) writeOptions.dedupeName = true;
      if (input.createMissingParents) writeOptions.createMissingParents = true;

      // Normalize the path (handle puter_path:: prefix, ~ shorthand)
      const { normalized: resolvedPath, isAbsolute } = normalizePuterPath(filePath, uid);

      // For absolute paths (~/, /users/, puter_path::), write directly.
      // For relative paths, scope them through the user file helper.
      if (isAbsolute) {
        await fsWrite(resolvedPath, content, writeOptions);
      } else {
        await fsWriteUserFile(uid, resolvedPath, content, writeOptions);
      }
      const durationMs = Math.round(performance.now() - startTime);

      return {
        success: true,
        output: `✅ Saved **${filePath}** to Puter FS (${content.length} chars)`,
        data: { path: filePath },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);

      context.notify?.(`❌ Failed to save file: ${errorMsg.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: errorMsg,
        durationMs,
      };
    }
  }
}
