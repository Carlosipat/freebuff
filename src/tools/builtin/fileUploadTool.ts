/**
 * builtin/fileUploadTool.ts — File Upload Tool
 *
 * Uploads files to Puter FS as new file entries.
 * Unlike file_write (which writes text to a specific path), this tool uses
 * puter.fs.upload() to create files with proper metadata and MIME types.
 * Supports overwrite, dedupeName, and createMissingParents options.
 *
 * Tool name: file_upload
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getUid } from '@/services/authService';
import { fsUpload, fsEnsureDirectory, userFsPath } from '@/services/storageService';

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    content: {
      type: 'string',
      description: 'Text content of the file to upload. For code files, include the full code. For binary content, provide as text (e.g. base64).',
    },
    filename: {
      type: 'string',
      description: 'Name of the file to create (e.g. "index.html", "script.js", "notes.txt"). The file extension determines the MIME type.',
    },
    dirPath: {
      type: 'string',
      description: 'Optional directory path relative to your Puter user storage to upload into (e.g. "retrai/projects"). If not provided, uploads to your user root.',
    },
    dedupeName: {
      type: 'boolean',
      description: 'If true and a file with the same name already exists, Puter will auto-rename (e.g. "file (2).txt"). Defaults to false (overwrites existing).',
    },
    createMissingParents: {
      type: 'boolean',
      description: 'If true, Puter will automatically create any missing parent directories at the destination. Defaults to false.',
    },
  },
  required: ['content', 'filename'],
};

// ─── Tool ───

export class FileUploadTool extends RetraiTool<
  { content: string; filename: string; dirPath?: string; dedupeName?: boolean; createMissingParents?: boolean },
  { filename: string; path: string }
> {
  readonly name = 'file_upload';
  readonly description =
    'Upload a file to Puter FS (cloud storage). Creates a new file entry with proper metadata and MIME type based on the filename extension. ' +
    'Use this when you want to create files that need proper MIME types (HTML pages, JavaScript files, CSS, JSON configs, etc.). ' +
    'Supports dedupeName to auto-rename on conflict and createMissingParents for nested directories.';
  readonly schema = SCHEMA;
  readonly category = 'storage';
  readonly requiresConfirmation = true;

  async execute(
    input: { content: string; filename: string; dirPath?: string; dedupeName?: boolean; createMissingParents?: boolean },
    context: ToolContext,
  ): Promise<ToolResult<{ filename: string; path: string }>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to upload files to Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const content = input.content;
    const filename = input.filename.trim();
    const dirPath = input.dirPath?.trim() || '';

    if (!content) {
      return {
        success: false,
        output: '',
        error: 'File content is required.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!filename) {
      return {
        success: false,
        output: '',
        error: 'A filename is required.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const destStr = dirPath ? `${dirPath}/${filename}` : filename;
    const opts = [];
    if (input.dedupeName) opts.push('dedupe');
    if (input.createMissingParents) opts.push('create-parents');
    const optStr = opts.length > 0 ? ` (${opts.join(', ')})` : '';

    context.notify?.(`📤 Uploading: ${destStr}${optStr}`, 'info');

    try {
      // Determine MIME type from extension
      const ext = filename.includes('.') ? filename.split('.').pop()?.toLowerCase() : '';
      const mimeType = getMimeType(ext || '');

      // Create a File object from the text content
      const file = new File([content], filename, { type: mimeType });

      // If dirPath is provided, ensure it exists first (or use createMissingParents)
      let resolvedDir = '';
      if (dirPath) {
        if (input.createMissingParents) {
          resolvedDir = userFsPath(uid, dirPath);
        } else {
          const fullDir = userFsPath(uid, dirPath);
          await fsEnsureDirectory(fullDir);
          resolvedDir = fullDir;
        }
      }

      // Upload to Puter FS
      const options: { dedupeName?: boolean; createMissingParents?: boolean } = {};
      if (input.dedupeName) options.dedupeName = true;
      if (input.createMissingParents) options.createMissingParents = true;

      const result = await fsUpload(file, resolvedDir || undefined, options);

      const durationMs = Math.round(performance.now() - startTime);
      const uploadedPath = result?.path || result?.name || destStr;

      return {
        success: true,
        output: `✅ Uploaded **${destStr}** (${content.length} chars, ${mimeType})`,
        data: { filename, path: uploadedPath },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);

      context.notify?.(`❌ Failed to upload: ${errorMsg.slice(0, 150)}`, 'error');

      return {
        success: false,
        output: '',
        error: errorMsg,
        durationMs,
      };
    }
  }
}

function getMimeType(ext: string): string {
  const mimeMap: Record<string, string> = {
    txt: 'text/plain',
    html: 'text/html',
    htm: 'text/html',
    css: 'text/css',
    js: 'application/javascript',
    mjs: 'application/javascript',
    ts: 'application/typescript',
    tsx: 'application/typescript',
    jsx: 'application/javascript',
    json: 'application/json',
    xml: 'application/xml',
    csv: 'text/csv',
    md: 'text/markdown',
    py: 'text/x-python',
    rb: 'text/x-ruby',
    java: 'text/x-java',
    cpp: 'text/x-c++',
    c: 'text/x-c',
    h: 'text/x-c-header',
    go: 'text/x-go',
    rs: 'text/x-rust',
    sql: 'text/x-sql',
    yaml: 'text/x-yaml',
    yml: 'text/x-yaml',
    toml: 'text/x-toml',
    sh: 'application/x-sh',
    bash: 'application/x-sh',
    bat: 'application/bat',
    ps1: 'application/x-powershell',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    webp: 'image/webp',
    ico: 'image/x-icon',
    pdf: 'application/pdf',
    zip: 'application/zip',
    gz: 'application/gzip',
    tar: 'application/x-tar',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    ogg: 'audio/ogg',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    avi: 'video/x-msvideo',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  };
  return mimeMap[ext] || 'application/octet-stream';
}
