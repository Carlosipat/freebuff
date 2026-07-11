/**
 * builtin/fileGetReadUrlTool.ts — File Get Read URL Tool
 *
 * Generates a time-limited public URL to read a file on Puter FS.
 * Useful for sharing files via direct link or embedding media (images, audio, video).
 * Uses puter.fs.getReadURL via storageService.
 *
 * Tool name: file_get_read_url
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getUid } from '@/services/authService';
import { fsGetReadURL, userFsPath } from '@/services/storageService';

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'Path to the file relative to your Puter user storage (e.g. "retrai/images/photo.png")',
    },
    expiresIn: {
      type: 'number',
      description: 'Optional URL expiration time in milliseconds. Defaults to 24 hours (86400000 ms) if not provided. Set to a shorter duration for sensitive files.',
    },
  },
  required: ['path'],
};

// ─── Tool ───

export class FileGetReadUrlTool extends RetraiTool<
  { path: string; expiresIn?: number },
  { path: string; url: string }
> {
  readonly name = 'file_get_read_url';
  readonly description =
    'Generate a public, time-limited URL for a file on Puter FS (cloud storage). ' +
    'The URL provides direct read access without authentication — use for sharing files, embedding images in web pages, ' +
    'or providing download links. URLs expire automatically (default: 24 hours).';
  readonly schema = SCHEMA;
  readonly category = 'storage';
  readonly requiresConfirmation = false;

  async execute(
    input: { path: string; expiresIn?: number },
    context: ToolContext,
  ): Promise<ToolResult<{ path: string; url: string }>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to generate file URLs on Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const filePath = input.path.trim();
    if (!filePath) {
      return {
        success: false,
        output: '',
        error: 'A file path is required.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const expiryStr = input.expiresIn ? ` (expires in ${input.expiresIn}ms)` : '';
    context.notify?.(`🔗 Generating read URL: ${filePath}${expiryStr}`, 'info');

    try {
      const fullPath = userFsPath(uid, filePath);
      const url = input.expiresIn !== undefined
        ? await fsGetReadURL(fullPath, input.expiresIn)
        : await fsGetReadURL(fullPath);
      const durationMs = Math.round(performance.now() - startTime);

      return {
        success: true,
        output: `🔗 **${filePath}**\n\n\`${url}\`\n\n_This URL expires ${input.expiresIn ? `in ${formatDuration(input.expiresIn)}` : 'in 24 hours'}._`,
        data: { path: filePath, url },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);

      let userMessage = errorMsg;
      if (errorMsg.includes('not found') || errorMsg.includes('entry not found')) {
        userMessage = `File "${filePath}" not found in Puter FS. Check the path and try again.`;
      }

      context.notify?.(`❌ Failed to generate URL: ${userMessage.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: userMessage,
        durationMs,
      };
    }
  }
}

function formatDuration(ms: number): string {
  if (ms < 60000) return Math.round(ms / 1000) + ' seconds';
  if (ms < 3600000) return Math.round(ms / 60000) + ' minutes';
  if (ms < 86400000) return Math.round(ms / 3600000) + ' hours';
  return Math.round(ms / 86400000) + ' days';
}
