/**
 * builtin/fileCopyTool.ts — File Copy Tool
 *
 * Copies a file or directory on Puter FS (user-scoped storage).
 * Supports overwrite, dedupeName, and newName options.
 * Uses puter.fs.copy via storageService.
 *
 * Tool name: file_copy
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getUid } from '@/services/authService';
import { fsCopy, userFsPath } from '@/services/storageService';

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    source: {
      type: 'string',
      description: 'Path to the file or directory to copy relative to your Puter user storage (e.g. "retrai/notes.txt")',
    },
    destination: {
      type: 'string',
      description: 'Destination path relative to your Puter user storage. If a directory, the file is copied inside. Can include a new filename at the destination.',
    },
    overwrite: {
      type: 'boolean',
      description: 'Whether to overwrite the destination if it already exists. Defaults to false.',
    },
    dedupeName: {
      type: 'boolean',
      description: 'If true and destination already exists, Puter will auto-rename (e.g. "file (2).txt"). Defaults to false.',
    },
    newName: {
      type: 'string',
      description: 'Optional new name for the copied file or directory at the destination. Overrides the source name.',
    },
  },
  required: ['source', 'destination'],
};

// ─── Tool ───

export class FileCopyTool extends RetraiTool<
  { source: string; destination: string; overwrite?: boolean; dedupeName?: boolean; newName?: string },
  { source: string; destination: string }
> {
  readonly name = 'file_copy';
  readonly description =
    'Copy a file or directory on Puter FS (cloud storage). ' +
    'Copies from source path to destination path. Supports overwrite and auto-rename options. ' +
    'Use this to duplicate files, backup documents, or copy templates to new locations.';
  readonly schema = SCHEMA;
  readonly category = 'storage';
  readonly requiresConfirmation = true;

  async execute(
    input: { source: string; destination: string; overwrite?: boolean; dedupeName?: boolean; newName?: string },
    context: ToolContext,
  ): Promise<ToolResult<{ source: string; destination: string }>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to copy files on Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const source = input.source.trim();
    const destination = input.destination.trim();

    if (!source) {
      return {
        success: false,
        output: '',
        error: 'A source path is required.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!destination) {
      return {
        success: false,
        output: '',
        error: 'A destination path is required.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const opts = [];
    if (input.overwrite) opts.push('overwrite');
    if (input.dedupeName) opts.push('dedupe');
    if (input.newName) opts.push(`rename:${input.newName}`);
    const optStr = opts.length > 0 ? ` (${opts.join(', ')})` : '';

    context.notify?.(`📋 Copying: ${source} → ${destination}${optStr}`, 'info');

    try {
      // Build the full Puter FS paths (user-scoped)
      const sourceFull = userFsPath(uid, source);
      const destFull = userFsPath(uid, destination);

      // Build options for puter.fs.copy
      const options: { overwrite?: boolean; dedupeName?: boolean; newName?: string } = {};
      if (input.overwrite) options.overwrite = true;
      if (input.dedupeName) options.dedupeName = true;
      if (input.newName) options.newName = input.newName;

      const hasOptions = options.overwrite !== undefined || options.dedupeName !== undefined || options.newName !== undefined;
      await (hasOptions ? fsCopy(sourceFull, destFull, options) : fsCopy(sourceFull, destFull));

      const durationMs = Math.round(performance.now() - startTime);

      return {
        success: true,
        output: `✅ Copied **${source}** → **${destination}**`,
        data: { source, destination },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);

      let userMessage = errorMsg;
      if (errorMsg.includes('not found')) {
        userMessage = `Source "${source}" not found. Check the path and try again.`;
      }

      context.notify?.(`❌ Failed to copy: ${userMessage.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: userMessage,
        durationMs,
      };
    }
  }
}
