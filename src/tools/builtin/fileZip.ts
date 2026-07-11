/**
 * builtin/fileZip.ts — ZIP Creation Tool
 *
 * Creates ZIP archives from files on the Puter virtual filesystem.
 * The archive is saved to Puter FS at the specified output path.
 * Uses JSZip (already installed) for ZIP generation.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { fsRead, fsWrite, userFsPath } from '@/services/storageService';
import { getUid } from '@/services/authService';

// ─── Input/Output types ───

export type FileZipInput = {
  /**
   * Array of file paths on Puter FS to include in the archive.
   * Each entry can be:
   *   - A string path: "path/to/file.txt"
   *   - An object with path and optional custom name: { path: "file.txt", name: "renamed.txt" }
   */
  files: Array<string | { path: string; name?: string }>;

  /** Output path for the ZIP archive on Puter FS (e.g., "my-archive.zip") */
  outputPath: string;

  /**
   * If true, the ZIP will also be downloaded directly to the user's local machine
   * via the browser's download mechanism. The ZIP is always saved to Puter FS
   * regardless of this setting.
   */
  download?: boolean;
};

export type FileZipOutput = {
  /** Number of files added to the archive */
  fileCount: number;
  /** Output path where the ZIP was saved */
  outputPath: string;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    files: {
      type: 'array',
      description:
        'Array of files to include. Can be string paths ("path/to/file.txt") or ' +
        'objects with path and optional custom name ({ path: "file.txt", name: "renamed.txt" }).',
    },
    outputPath: {
      type: 'string',
      description:
        'Output path for the ZIP file on Puter FS (e.g., "projects/archive.zip", "backup.zip").',
    },
    download: {
      type: 'boolean',
      description:
        'Optional: if true, the generated ZIP is also downloaded directly to the user\'s local machine via browser download.',
    },
  },
  required: ['files', 'outputPath'],
};

// ─── Tool ───

export class FileZipTool extends RetraiTool<FileZipInput, FileZipOutput> {
  readonly name = 'file_zip';
  readonly description =
    'Create a ZIP archive from files in the Puter virtual filesystem. ' +
    'Specify an array of file paths and an output path for the ZIP. ' +
    'Files are read from Puter FS and packed into a standard ZIP archive saved to the output path. ' +
    'Supports renaming files within the archive by passing objects with path and name. ' +
    'Set download=true to also trigger a browser download to the user\'s local machine. ' +
    'Use for: bundling multiple files into a single archive, creating backups, packaging code for download.';
  readonly schema = SCHEMA;
  readonly category = 'filesystem';
  readonly requiresConfirmation = true;

  async execute(
    input: FileZipInput,
    context: ToolContext,
  ): Promise<ToolResult<FileZipOutput>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to create ZIP archives on Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!input.files || !Array.isArray(input.files) || input.files.length === 0) {
      return {
        success: false,
        output: '',
        error: 'Provide at least one file in the "files" array.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!input.outputPath || !input.outputPath.trim()) {
      return {
        success: false,
        output: '',
        error: 'Provide an "outputPath" for the ZIP file.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      // Dynamically import JSZip
      const JSZip = await import('jszip');
      const zip = new JSZip.default();

      const fileEntries: Array<{ sourcePath: string; archiveName: string }> = [];
      const errors: string[] = [];

      for (const entry of input.files) {
        if (typeof entry === 'string') {
          const name = entry.split('/').pop() || entry;
          fileEntries.push({ sourcePath: userFsPath(uid, entry), archiveName: name });
        } else if (entry && typeof entry === 'object') {
          const { path: sourcePath, name: customName } = entry as { path: string; name?: string };
          const archiveName = customName || sourcePath.split('/').pop() || sourcePath;
          if (sourcePath) {
            fileEntries.push({ sourcePath: userFsPath(uid, sourcePath), archiveName });
          } else {
            errors.push(`Skipping entry without a path: ${JSON.stringify(entry)}`);
          }
        }
      }

      if (fileEntries.length === 0) {
        return {
          success: false,
          output: '',
          error: 'No valid file entries to add to the archive.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // Read each file from Puter FS and add to ZIP
      let addedCount = 0;
      for (const { sourcePath, archiveName } of fileEntries) {
        try {
          const blob = await fsRead(sourcePath);
          const buffer = await blob.arrayBuffer();
          zip.file(archiveName, buffer, { binary: true });
          addedCount++;
        } catch (err: any) {
          errors.push(`Failed to read "${sourcePath}": ${err?.message || 'Unknown error'}`);
        }
      }

      if (addedCount === 0) {
        return {
          success: false,
          output: '',
          error: `Failed to read any of the ${fileEntries.length} file(s). ${errors.join('; ')}`,
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // Generate the ZIP blob
      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });

      // Save to Puter FS with user-scoped path
      const outputFullPath = userFsPath(uid, input.outputPath);
      await fsWrite(outputFullPath, zipBlob);

      // Optional: trigger browser download
      if (input.download) {
        try {
          const downloadUrl = URL.createObjectURL(zipBlob);
          const a = document.createElement('a');
          a.href = downloadUrl;
          a.download = input.outputPath.split('/').pop() || 'archive.zip';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(downloadUrl), 10_000);
        } catch (dlErr: any) {
          errors.push(`Download failed: ${dlErr?.message || 'Unknown error'}`);
        }
      }

      const durationMs = Math.round(performance.now() - startTime);
      const summary = [
        `📦 Created ZIP archive: ${input.outputPath}`,
        `   • ${addedCount} file(s) added`,
        `   • ${fileEntries.length - addedCount > 0 ? `${fileEntries.length - addedCount} file(s) skipped due to errors` : ''}`,
        errors.length > 0 ? `   • Warnings: ${errors.slice(0, 5).join('; ')}${errors.length > 5 ? ` (and ${errors.length - 5} more)` : ''}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      return {
        success: true,
        output: summary,
        data: {
          fileCount: addedCount,
          outputPath: input.outputPath,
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
