/**
 * builtin/fileListTool.ts — File List Tool
 *
 * Lists directory contents on Puter FS (user-scoped storage).
 * Uses puter.fs.readdir via storageService.
 *
 * Tool name: file_list
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getUid } from '@/services/authService';
import { fsListUserDirectory } from '@/services/storageService';
import type { FSItem } from '@/types';

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'Directory path to list relative to your Puter user storage (e.g. "retrai" or "" for root). Defaults to root if not provided.',
    },
  },
  required: [],
};

// ─── Tool ───

export class FileListTool extends RetraiTool<{ path?: string }, { entries: any[]; path: string }> {
  readonly name = 'file_list';
  readonly description =
    'List files and directories in a directory on Puter FS (cloud storage). ' +
    'Returns the names, types (file/directory), and sizes of entries. ' +
    'Use this to explore your Puter file structure, find previously saved files, or check directory contents.';
  readonly schema = SCHEMA;
  readonly category = 'storage';
  readonly requiresConfirmation = false;

  async execute(
    input: { path?: string },
    context: ToolContext,
  ): Promise<ToolResult<{ entries: any[]; path: string }>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to list files on Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const dirPath = input.path?.trim() || '';
    context.notify?.(`📂 Listing directory: ${dirPath || 'root'}`, 'info');

    try {
      const entries = await fsListUserDirectory(uid, dirPath || undefined);
      const durationMs = Math.round(performance.now() - startTime);

      if (!entries || entries.length === 0) {
        return {
          success: true,
          output: `📁 **${dirPath || 'root'}** — (empty directory)`,
          data: { entries: [], path: dirPath },
          durationMs,
        };
      }

      // Format the listing
      const lines = entries.map((entry: FSItem) => {
        const name = entry.name || entry.path || '?';
        const isDir = entry.is_dir;
        const icon = isDir ? '📁' : '📄';
        const size = entry.size != null ? ` (${formatSize(entry.size)})` : '';
        return `${icon} ${name}${size}`;
      });

      const output = [
        `📁 **${dirPath || 'root'}** — ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`,
        '',
        ...lines,
      ].join('\n');

      return {
        success: true,
        output,
        data: { entries, path: dirPath },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);

      context.notify?.(`❌ Failed to list directory: ${errorMsg.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: `Failed to list directory "${dirPath || 'root'}": ${errorMsg}`,
        durationMs,
      };
    }
  }
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}
