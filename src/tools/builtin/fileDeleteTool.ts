/**
 * builtin/fileDeleteTool.ts — File Delete Tool
 *
 * Deletes files or directories on Puter FS (user-scoped storage).
 * Supports recursive deletion and descendants-only options.
 * Uses puter.fs.delete via storageService.
 *
 * Tool name: file_delete
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getUid } from '@/services/authService';
import { fsDelete, userFsPath } from '@/services/storageService';

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'Path to the file or directory to delete relative to your Puter user storage (e.g. "retrai/old-notes.txt")',
    },
    recursive: {
      type: 'boolean',
      description: 'Whether to delete directories recursively (delete all contents). Defaults to true for directories, ignored for files.',
    },
    descendantsOnly: {
      type: 'boolean',
      description: 'If true and path is a directory, deletes only the contents (descendants) and keeps the directory itself. Defaults to false.',
    },
  },
  required: ['path'],
};

// ─── Tool ───

export class FileDeleteTool extends RetraiTool<
  { path: string; recursive?: boolean; descendantsOnly?: boolean },
  { path: string }
> {
  readonly name = 'file_delete';
  readonly description =
    'Delete a file or directory on Puter FS (cloud storage). ' +
    'Supports recursive deletion of directories (default: recursive=true) and descendants-only mode to clear contents without removing the directory itself. ' +
    'Use this to remove unwanted files, clean up temporary data, or delete old projects.';
  readonly schema = SCHEMA;
  readonly category = 'storage';
  readonly requiresConfirmation = true;

  async execute(
    input: { path: string; recursive?: boolean; descendantsOnly?: boolean },
    context: ToolContext,
  ): Promise<ToolResult<{ path: string }>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to delete files on Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const filePath = input.path.trim();
    if (!filePath) {
      return {
        success: false,
        output: '',
        error: 'A file or directory path is required.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const opts = [];
    if (input.descendantsOnly) opts.push('descendants-only');
    const optStr = opts.length > 0 ? ` (${opts.join(', ')})` : '';

    context.notify?.(`🗑️ Deleting: ${filePath}${optStr}`, 'info');

    try {
      const fullPath = userFsPath(uid, filePath);

      const options: { recursive?: boolean; descendantsOnly?: boolean } = {};
      // Default recursive to true for directories (Puter's default is also true)
      if (input.recursive !== undefined) options.recursive = input.recursive;
      if (input.descendantsOnly) options.descendantsOnly = true;

      const hasOptions = options.recursive !== undefined || options.descendantsOnly !== undefined;
      await (hasOptions ? fsDelete(fullPath, options) : fsDelete(fullPath));

      const durationMs = Math.round(performance.now() - startTime);

      return {
        success: true,
        output: `✅ Deleted **${filePath}**`,
        data: { path: filePath },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);

      let userMessage = errorMsg;
      if (errorMsg.includes('not found') || errorMsg.includes('entry not found')) {
        userMessage = `"${filePath}" not found in Puter FS. Check the path and try again.`;
      }

      context.notify?.(`❌ Failed to delete: ${userMessage.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: userMessage,
        durationMs,
      };
    }
  }
}
