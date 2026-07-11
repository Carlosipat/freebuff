/**
 * builtin/fileRenameTool.ts — File Rename Tool
 *
 * Renames a file or directory on Puter FS (user-scoped storage).
 * Uses puter.fs.rename via storageService.
 *
 * Tool name: file_rename
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getUid } from '@/services/authService';
import { fsRenameUserFile } from '@/services/storageService';

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'Path to the file or directory to rename relative to your Puter user storage (e.g. "retrai/old-name.txt")',
    },
    newName: {
      type: 'string',
      description: 'The new name for the file or directory (just the name, not the full path). The file stays in the same directory.',
    },
  },
  required: ['path', 'newName'],
};

// ─── Tool ───

export class FileRenameTool extends RetraiTool<
  { path: string; newName: string },
  { oldPath: string; newPath: string }
> {
  readonly name = 'file_rename';
  readonly description =
    'Rename a file or directory on Puter FS (cloud storage). ' +
    'The file or directory stays in the same directory — only the name changes. ' +
    'Use this to fix typos in filenames, reorganize naming conventions, or rename directories.';
  readonly schema = SCHEMA;
  readonly category = 'storage';
  readonly requiresConfirmation = true;

  async execute(
    input: { path: string; newName: string },
    context: ToolContext,
  ): Promise<ToolResult<{ oldPath: string; newPath: string }>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to rename files on Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const oldPath = input.path.trim();
    const newName = input.newName.trim();

    if (!oldPath) {
      return {
        success: false,
        output: '',
        error: 'A file/directory path is required.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!newName) {
      return {
        success: false,
        output: '',
        error: 'A new name is required.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (newName.includes('/') || newName.includes('\\')) {
      return {
        success: false,
        output: '',
        error: 'newName should be just a name, not a path. The file stays in the same directory.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    context.notify?.(`✏️ Renaming: ${oldPath} → ${newName}`, 'info');

    try {
      await fsRenameUserFile(uid, oldPath, newName);
      const durationMs = Math.round(performance.now() - startTime);

      // Build the new relative path for display
      const dir = oldPath.includes('/') ? oldPath.split('/').slice(0, -1).join('/') + '/' : '';
      const newRelativePath = dir + newName;

      return {
        success: true,
        output: `✅ Renamed **${oldPath}** → **${newRelativePath}**`,
        data: { oldPath, newPath: newRelativePath },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);

      let userMessage = errorMsg;
      if (errorMsg.includes('not found')) {
        userMessage = `File or directory "${oldPath}" not found. Check the path and try again.`;
      }

      context.notify?.(`❌ Failed to rename: ${userMessage.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: userMessage,
        durationMs,
      };
    }
  }
}
