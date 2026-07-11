/**
 * builtin/downloadZip.ts — Direct ZIP Download Tool
 *
 * Creates a ZIP archive from content strings and triggers a browser download.
 * Unlike file_zip which reads from Puter FS, this tool accepts file content
 * directly — perfect for packaging AI-generated code, games, and websites.
 *
 * Tool name: download_zip
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getWellKnownDirs } from '@/utils/puterPathUtils';

// ─── Input/Output types ───

export interface ZipFileEntry {
  /** File path within the archive (e.g., "index.html", "src/main.js") */
  name: string;
  /** File content as a string */
  content: string;
}

export type DownloadZipInput = {
  /** Name of the ZIP archive (without .zip extension) */
  archiveName: string;
  /** Array of files to include in the ZIP */
  files: ZipFileEntry[];
  /** Whether to download directly to local machine. Default: true */
  download?: boolean;
  /** Whether to also save to Puter FS. Default: false */
  saveToPuterFS?: boolean;
};

export type DownloadZipOutput = {
  /** Number of files in the archive */
  fileCount: number;
  /** Total size in bytes */
  totalBytes: number;
  /** Whether a browser download was triggered */
  downloaded: boolean;
  /** Whether the archive was saved to Puter FS */
  savedToPuter: boolean;
  /** Puter FS path if saved */
  puterPath?: string;
  /** Blob URL for inline preview in chat (revoked on component unmount) */
  blobUrl?: string;
  /** The files that were added to the archive (for inline display) */
  files?: { name: string; content: string; size: number }[];
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    archiveName: {
      type: 'string',
      description:
        'Name for the ZIP archive (without .zip extension). Used as the download filename and Puter FS path. Examples: "my-game", "project-backup", "website-v2".',
    },
    files: {
      type: 'array',
      description:
        'Array of file entries to include in the ZIP. Each entry requires "name" (file path within archive) and "content" (file content as string). Supports nested directories with "/" in the name.',
    },
    download: {
      type: 'boolean',
      description:
        'Whether to trigger a direct browser download of the ZIP. Default: true. Set to false to only save to Puter FS.',
    },
    saveToPuterFS: {
      type: 'boolean',
      description:
        'Whether to also save the ZIP archive to Puter FS in a "downloads/" directory. Default: false.',
    },
  },
  required: ['archiveName', 'files'],
};

// ─── Tool ───

export class DownloadZipTool extends RetraiTool<DownloadZipInput, DownloadZipOutput> {
  readonly name = 'download_zip';
  readonly description =
    'Create a downloadable ZIP archive from file content strings. ' +
    'Use this to package AI-generated code, games, websites, or any multi-file project into a single downloadable ZIP file. ' +
    'Specify an archive name and an array of files with names and content. ' +
    'The ZIP is downloaded directly to the user\'s local machine via the browser. ' +
    'Optionally also saves to Puter FS for persistent storage. ' +
    'Perfect for: packaging generated HTML/JS/CSS games, bundling workspace projects, creating code samples for download, ' +
    'packaging PWAs with manifest.json and sw.js, and creating distributable ZIPs of any generated content. ' +
    'Differs from file_zip: this tool accepts content directly instead of reading from Puter FS.';
  readonly schema = SCHEMA;
  readonly category = 'downloads';
  readonly requiresConfirmation = false;

  async execute(
    input: DownloadZipInput,
    context: ToolContext,
  ): Promise<ToolResult<DownloadZipOutput>> {
    const startTime = performance.now();

    if (!input.archiveName || !input.archiveName.trim()) {
      return {
        success: false,
        output: '',
        error: 'Provide an "archiveName" for the ZIP file.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!input.files || !Array.isArray(input.files) || input.files.length === 0) {
      return {
        success: false,
        output: '',
        error: 'Provide at least one file entry in the "files" array.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Validate all entries have name and content
    for (let i = 0; i < input.files.length; i++) {
      const entry = input.files[i];
      if (!entry.name || !entry.name.trim()) {
        return {
          success: false,
          output: '',
          error: `File entry at index ${i} is missing a "name".`,
          durationMs: Math.round(performance.now() - startTime),
        };
      }
      if (entry.content === undefined || entry.content === null) {
        return {
          success: false,
          output: '',
          error: `File "${entry.name}" has no content.`,
          durationMs: Math.round(performance.now() - startTime),
        };
      }
    }

    const download = input.download !== false;
    const saveToPuter = input.saveToPuterFS === true;

    try {
      context.notify?.(`📦 Creating ZIP: ${input.archiveName}.zip (${input.files.length} files)`, 'info');

      // Dynamically import JSZip
      const JSZip = await import('jszip');
      const zip = new JSZip.default();

      // Add each file to the ZIP
      for (const entry of input.files) {
        const fileName = entry.name.replace(/\\/g, '/');
        zip.file(fileName, entry.content);
      }

      // Generate the ZIP blob
      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const totalBytes = zipBlob.size;
      let downloaded = false;
      let savedToPuter = false;
      let puterPath: string | undefined;

      // Create blob URL for inline preview — kept alive for the artifact card to use
      const blobUrl = URL.createObjectURL(zipBlob.slice());

      // Trigger browser download
      if (download) {
        try {
          const downloadUrl = URL.createObjectURL(zipBlob);
          const a = document.createElement('a');
          a.href = downloadUrl;
          a.download = `${input.archiveName.replace(/[^a-zA-Z0-9-_]/g, '_')}.zip`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          // Keep the download URL alive for the triggered download
          setTimeout(() => URL.revokeObjectURL(downloadUrl), 10_000);
          downloaded = true;
        } catch (dlErr: any) {
          context.notify?.(`⚠️ Download failed: ${dlErr?.message || 'Unknown error'}`, 'error');
        }
      }

      // Save to user's Puter FS (user-scoped storage)
      if (saveToPuter) {
        try {
          const { fsWrite } = await import('@/services/storageService');
          const { getUid, getUser } = await import('@/services/authService');
          const uid = getUid();
          if (!uid) throw new Error('Not authenticated');
          const u = await getUser();
          const dirs = getWellKnownDirs(u?.username || uid);
          puterPath = `${dirs.documents}/${input.archiveName.replace(/[^a-zA-Z0-9-_]/g, '_')}.zip`;
          await fsWrite(puterPath, zipBlob, { createMissingParents: true });
          savedToPuter = true;
        } catch (fsErr: any) {
          context.notify?.(`⚠️ Puter FS save failed: ${fsErr?.message || 'Unknown error'}`, 'error');
        }
      }

      const durationMs = Math.round(performance.now() - startTime);

      // Build summary
      const summary = [
        `📦 Created ${input.archiveName}.zip`,
        `   • ${input.files.length} file(s)`,
        `   • ${totalBytes > 1024 ? `${(totalBytes / 1024).toFixed(1)} KB` : `${totalBytes} bytes`}`,
        downloaded ? `   • ✅ Download triggered` : download ? `   • ⚠️ Download failed (no browser context)` : `   • ⏭️ Download skipped`,
        savedToPuter && puterPath ? `   • 💾 Saved to Puter FS: ${puterPath}` : saveToPuter ? `   • ⚠️ Puter FS save failed` : '',
        '',
        'Files in archive:',
        ...input.files.map(f => `   • ${f.name} (${f.content.length} chars)`),
      ]
        .filter(Boolean)
        .join('\n');

      return {
        success: true,
        output: summary,
        data: {
          fileCount: input.files.length,
          totalBytes,
          downloaded,
          savedToPuter,
          puterPath,
          blobUrl,
          files: input.files.map(f => ({
            name: f.name,
            content: f.content,
            size: f.content.length,
          })),
        },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `ZIP creation failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
