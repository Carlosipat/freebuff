/**
 * builtin/fileMoveTool.ts — File Move Tool
 *
 * Moves a file or directory on Puter FS (user-scoped storage).
 * Supports overwrite, dedupeName, and createMissingParents options.
 * Uses puter.fs.move via storageService.
 *
 * Tool name: file_move
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getUid } from '@/services/authService';
import { fsMove, userFsPath } from '@/services/storageService';

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    source: {
      type: 'string',
      description: 'Path to the file or directory to move relative to your Puter user storage (e.g. "retrai/notes.txt")',
    },
    destination: {
      type: 'string',
      description: 'Destination path relative to your Puter user storage. If a directory, the file is moved inside. Can include a new filename at the destination.',
    },
    overwrite: {
      type: 'boolean',
      description: 'Whether to overwrite the destination if it already exists. Defaults to false.',
    },
    dedupeName: {
      type: 'boolean',
      description: 'If true and destination already exists, Puter will auto-rename (e.g. "file (2).txt"). Defaults to false.',
    },
    createMissingParents: {
      type: 'boolean',
      description: 'If true, Puter will automatically create any missing parent directories at the destination. Defaults to false.',
    },
  },
  required: ['source', 'destination'],
};

// ─── Tool ───

export class FileMoveTool extends RetraiTool<
  { source: string; destination: string; overwrite?: boolean; dedupeName?: boolean; createMissingParents?: boolean },
  { source: string; destination: string }
> {
  readonly name = 'file_move';
  readonly description =
    'Move a file or directory on Puter FS (cloud storage) to a new location. ' +
    'Unlike rename (which changes the name in the same directory), move transfers the item to a different directory. ' +
    'Supports overwrite, auto-rename on conflict, and automatic parent directory creation. ' +
    'Use this to reorganize files, move completed work to archives, or restructure directories.';
  readonly schema = SCHEMA;
  readonly category = 'storage';
  readonly requiresConfirmation = true;

  async execute(
    input: { source: string; destination: string; overwrite?: boolean; dedupeName?: boolean; createMissingParents?: boolean },
    context: ToolContext,
  ): Promise<ToolResult<{ source: string; destination: string }>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to move files on Puter FS.',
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
    if (input.createMissingParents) opts.push('create-parents');
    const optStr = opts.length > 0 ? ` (${opts.join(', ')})` : '';

    context.notify?.(`📦 Moving: ${source} → ${destination}${optStr}`, 'info');

    try {
      const sourceFull = userFsPath(uid, source);
      const destFull = userFsPath(uid, destination);

      const options: { overwrite?: boolean; dedupeName?: boolean; createMissingParents?: boolean } = {};
      if (input.overwrite) options.overwrite = true;
      if (input.dedupeName) options.dedupeName = true;
      if (input.createMissingParents) options.createMissingParents = true;

      const hasOptions = options.overwrite !== undefined || options.dedupeName !== undefined || options.createMissingParents !== undefined;
      await (hasOptions ? fsMove(sourceFull, destFull, options) : fsMove(sourceFull, destFull));

      const durationMs = Math.round(performance.now() - startTime);

      return {
        success: true,
        output: `✅ Moved **${source}** → **${destination}**`,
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

      context.notify?.(`❌ Failed to move: ${userMessage.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: userMessage,
        durationMs,
      };
    }
  }
}
