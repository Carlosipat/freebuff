/**
 * builtin/fileMkdirTool.ts — File Mkdir Tool
 *
 * Creates directories on Puter FS (user-scoped storage).
 * Supports dedupeName and createMissingParents options.
 * Uses puter.fs.mkdir via storageService.
 *
 * Tool name: file_mkdir
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getUid } from '@/services/authService';
import { fsMkdir, userFsPath } from '@/services/storageService';

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'Path of the directory to create relative to your Puter user storage (e.g. "retrai/projects/my-app")',
    },
    dedupeName: {
      type: 'boolean',
      description: 'If true and a directory with the same name already exists, Puter will automatically rename the new directory (e.g. "my-dir (2)"). Defaults to false.',
    },
    createMissingParents: {
      type: 'boolean',
      description: 'If true, Puter will automatically create any missing parent directories in the path. Defaults to false.',
    },
  },
  required: ['path'],
};

// ─── Tool ───

export class FileMkdirTool extends RetraiTool<
  { path: string; dedupeName?: boolean; createMissingParents?: boolean },
  { path: string }
> {
  readonly name = 'file_mkdir';
  readonly description =
    'Create a directory on Puter FS (cloud storage). ' +
    'Supports creating nested directories with createMissingParents and automatic rename on conflict with dedupeName. ' +
    'Use this to organize files into folders, create project directories, or prepare directory structures before writing files.';
  readonly schema = SCHEMA;
  readonly category = 'storage';
  readonly requiresConfirmation = true;

  async execute(
    input: { path: string; dedupeName?: boolean; createMissingParents?: boolean },
    context: ToolContext,
  ): Promise<ToolResult<{ path: string }>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to create directories on Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const dirPath = input.path.trim();
    if (!dirPath) {
      return {
        success: false,
        output: '',
        error: 'A directory path is required.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const dedupeStr = input.dedupeName ? ' (dedupe on)' : '';
    context.notify?.(`📁 Creating directory: ${dirPath}${dedupeStr}`, 'info');

    try {
      // Build options for puter.fs.mkdir
      const options: Record<string, unknown> = {};
      if (input.dedupeName) options.dedupeName = true;
      if (input.createMissingParents) options.createMissingParents = true;

      // Use the user-scoped path
      const fullPath = userFsPath(uid, dirPath);
      await fsMkdir(fullPath, options);
      const durationMs = Math.round(performance.now() - startTime);

      return {
        success: true,
        output: `✅ Created directory **${dirPath}** on Puter FS`,
        data: { path: dirPath },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);

      let userMessage = errorMsg;
      if (errorMsg.includes('already exists')) {
        userMessage = `Directory "${dirPath}" already exists. Use dedupeName:true to auto-rename, or choose a different name.`;
      }

      context.notify?.(`❌ Failed to create directory: ${userMessage.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: userMessage,
        durationMs,
      };
    }
  }
}
