/**
 * builtin/fileStatTool.ts — File Stat Tool
 *
 * Gets information about a file or directory on Puter FS.
 * Uses puter.fs.stat via storageService.
 *
 * Tool name: file_stat
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getUid } from '@/services/authService';
import { fsStat, userFsPath } from '@/services/storageService';
import type { FSItem } from '@/types';

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'Path to the file or directory relative to your Puter user storage (e.g. "retrai/notes.txt")',
    },
    returnSize: {
      type: 'boolean',
      description: 'Whether to return size information for the item. Defaults to false.',
    },
    returnVersions: {
      type: 'boolean',
      description: 'Whether to return version information. Defaults to false.',
    },
  },
  required: ['path'],
};

// ─── Tool ───

export class FileStatTool extends RetraiTool<
  { path: string; returnSize?: boolean; returnVersions?: boolean },
  { path: string; stat: any }
> {
  readonly name = 'file_stat';
  readonly description =
    'Get information about a file or directory on Puter FS (cloud storage). ' +
    'Returns details like name, path, size, creation date, and modification date. ' +
    'Use this to check if a file exists, verify its size, or inspect a directory before operations.';
  readonly schema = SCHEMA;
  readonly category = 'storage';
  readonly requiresConfirmation = false;

  async execute(
    input: { path: string; returnSize?: boolean; returnVersions?: boolean },
    context: ToolContext,
  ): Promise<ToolResult<{ path: string; stat: any }>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to get file information on Puter FS.',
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

    context.notify?.(`ℹ️ Getting info: ${filePath}`, 'info');

    try {
      const fullPath = userFsPath(uid, filePath);
      const options: { returnSize?: boolean; returnVersions?: boolean } = {};
      if (input.returnSize) options.returnSize = true;
      if (input.returnVersions) options.returnVersions = true;
      const hasOptions = options.returnSize !== undefined || options.returnVersions !== undefined;

      const stat = await (hasOptions ? fsStat(fullPath, options) : fsStat(fullPath));
      const durationMs = Math.round(performance.now() - startTime);

      const lines: string[] = [
        `📄 **${filePath}**`,
        `  Name: ${stat.name || '?'}`,
        `  Path: ${stat.path || '?'}`,
        `  Type: ${stat.isDirectory || stat.is_dir || (stat as any).type === 'directory' ? 'Directory' : 'File'}`,
      ];

      if (stat.size !== undefined && stat.size !== null) lines.push(`  Size: ${formatSize(stat.size)}`);
      if (stat.created) lines.push(`  Created: ${new Date(stat.created).toLocaleString()}`);
      if (stat.modified) lines.push(`  Modified: ${new Date(stat.modified).toLocaleString()}`);
      if (stat.uid) lines.push(`  UID: ${stat.uid}`);

      return {
        success: true,
        output: lines.join('\n'),
        data: { path: filePath, stat },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);

      let userMessage = errorMsg;
      if (errorMsg.includes('not found') || errorMsg.includes('entry not found')) {
        userMessage = `"${filePath}" not found in Puter FS. Check the path and try again.`;
      }

      context.notify?.(`❌ Failed to get file info: ${userMessage.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: userMessage,
        durationMs,
      };
    }
  }
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
}
