/**
 * builtin/fileUnzipTool.ts — ZIP Extraction Tool
 *
 * Extracts files from a ZIP archive on Puter FS into a target directory.
 * Uses JSZip (already installed) for decompression.
 * The inverse of file_zip — creates files on Puter FS from archive contents.
 *
 * Tool name: file_unzip
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { fsRead, fsWrite, fsEnsureDirectory, userFsPath } from '@/services/storageService';
import { getUid } from '@/services/authService';

// ─── Input/Output types ───

export type FileUnzipInput = {
  /** Path to the ZIP file on Puter FS (e.g., "backups/project.zip") */
  source: string;

  /** Target directory to extract files into (e.g., "restored/project/") */
  targetDir: string;

  /**
   * Optional: only extract files whose paths match these glob-like patterns.
   * Patterns use simple wildcard matching (e.g., "*.ts", "src/**\/*", "*.md").
   * If omitted, all files are extracted.
   */
  includePatterns?: string[];

  /** Whether to overwrite existing files. Default: false */
  overwrite?: boolean;

  /** Whether to preserve the directory structure inside the ZIP. Default: true */
  preserveStructure?: boolean;
};

export type FileUnzipOutput = {
  /** Number of files successfully extracted */
  extractedCount: number;
  /** Number of files skipped (existed + !overwrite, or matched no patterns) */
  skippedCount: number;
  /** Number of errors during extraction */
  errorCount: number;
  /** Full paths of all extracted files */
  extractedFiles: string[];
  /** Full paths of skipped files */
  skippedFiles: string[];
  /** List of directories inside the archive (if preserveStructure) */
  directories: string[];
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    source: {
      type: 'string',
      description:
        'Path to the ZIP file on Puter FS to extract (e.g., "backups/project.zip", "uploads/archive.zip").',
    },
    targetDir: {
      type: 'string',
      description:
        'Target directory on Puter FS to extract files into (e.g., "restored/my-project/", "output/files/"). Directories are created automatically.',
    },
    includePatterns: {
      type: 'array',
      description:
        'Optional: only extract files matching these patterns. Uses simple wildcard matching. Examples: ["*.ts", "*.md", "src/**"]. If omitted, all files are extracted.',
    },
    overwrite: {
      type: 'boolean',
      description:
        'Whether to overwrite existing files at the target. Default: false. When false, files that already exist are skipped.',
    },
    preserveStructure: {
      type: 'boolean',
      description:
        'Whether to preserve the directory structure from inside the ZIP. Default: true. When false, all files go directly into the target directory (filename conflicts resolved by skipping).',
    },
  },
  required: ['source', 'targetDir'],
};

// ─── Pattern matching ───

/**
 * Simple wildcard-to-regex conversion.
 * Supports: *, ?, ** (matches any number of segments including slashes)
 */
function wildcardToRegex(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const regexStr = escaped
    .replace(/\*\*/g, '___DOUBLESTAR___')
    .replace(/\*/g, '[^/]*')
    .replace(/___DOUBLESTAR___/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${regexStr}$`);
}

function matchesAny(name: string, patterns: string[]): boolean {
  if (!patterns || patterns.length === 0) return true;
  return patterns.some(p => wildcardToRegex(p).test(name));
}

// ─── Tool ───

export class FileUnzipTool extends RetraiTool<FileUnzipInput, FileUnzipOutput> {
  readonly name = 'file_unzip';
  readonly description =
    'Extract files from a ZIP archive on Puter FS into a target directory. ' +
    'The inverse of file_zip. Reads a ZIP from Puter FS, decompresses it using JSZip, ' +
    'and writes each file to the specified target directory. ' +
    'Supports optional include patterns to filter which files to extract. ' +
    'Can preserve or flatten the directory structure. ' +
    'Skips existing files unless overwrite=true. ' +
    'Use for: restoring backups, unpacking uploaded archives, expanding downloaded code packages.';
  readonly schema = SCHEMA;
  readonly category = 'filesystem';
  readonly requiresConfirmation = true;

  async execute(
    input: FileUnzipInput,
    context: ToolContext,
  ): Promise<ToolResult<FileUnzipOutput>> {
    const startTime = performance.now();

    const uid = getUid();
    if (!uid) {
      return {
        success: false,
        output: '',
        error: 'You must be signed in to extract ZIP archives on Puter FS.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!input.source || !input.source.trim()) {
      return {
        success: false,
        output: '',
        error: 'Provide a "source" path to the ZIP file.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!input.targetDir || !input.targetDir.trim()) {
      return {
        success: false,
        output: '',
        error: 'Provide a "targetDir" to extract files into.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const preserveStructure = input.preserveStructure !== false;
    const overwrite = input.overwrite === true;
    const patterns = input.includePatterns;

    context.notify?.(`📂 Extracting ${input.source} → ${input.targetDir}`, 'info');

    try {
      // Read the ZIP archive from Puter FS
      const zipBlob = await fsRead(userFsPath(uid, input.source));

      // Dynamically import JSZip for decompression
      const JSZip = await import('jszip');
      const zip = await JSZip.default.loadAsync(await zipBlob.arrayBuffer());

      // Collect all file entries from the ZIP
      const entries: { path: string; dir: boolean }[] = [];
      zip.forEach((relPath, entry) => {
        entries.push({ path: relPath, dir: entry.dir });
      });

      // Separate into directories and files
      const dirs = entries.filter(e => e.dir).map(e => e.path);
      const fileEntries = entries.filter(e => !e.dir && e.path);

      // Apply include patterns
      const matchedFiles = patterns && patterns.length > 0
        ? fileEntries.filter(e => matchesAny(e.path, patterns))
        : fileEntries;

      const skippedByPattern = fileEntries.length - matchedFiles.length;

      // Compute target paths
      const resolvedFiles: string[] = [];
      const skippedFiles: string[] = [];
      let extracted = 0;
      let skipped = 0;
      let errors = 0;
      const directoriesCreated = new Set<string>();

      // Ensure the target directory and subdirectories exist
      const targetBase = input.targetDir.replace(/\/+$/, '');
      const matchedPaths = matchedFiles.map(e => e.path);
      const allDirs = preserveStructure
        ? [...new Set([...dirs, ...matchedPaths.map(p => {
            const idx = p.lastIndexOf('/');
            return idx >= 0 ? p.substring(0, idx) : '';
          }).filter(Boolean)])]
        : [];

      // Create required directories (fire-and-forget for simplicity, but we need them before writing files)
      if (preserveStructure && allDirs.length > 0) {
        for (const dir of allDirs) {
          const fullDir = `${targetBase}/${dir}`;
          try {
            await fsEnsureDirectory(userFsPath(uid, fullDir));
            directoriesCreated.add(fullDir);
          } catch {
            // Non-fatal — file write will create parent dirs if needed
          }
        }
      }

      // Ensure the root target directory exists
      try {
        await fsEnsureDirectory(userFsPath(uid, targetBase));
        directoriesCreated.add(targetBase);
      } catch {
        // Non-fatal
      }

      // Extract each matched file
      for (const entry of matchedFiles) {
        const relativePath = preserveStructure ? entry.path : entry.path.split('/').pop() || entry.path;
        const fullTargetPath = `${targetBase}/${relativePath}`;
        const userScopedPath = userFsPath(uid, fullTargetPath);

        try {
          // Use Puter's native overwrite option — fsWrite supports it.
          // When overwrite=false (default), Puter may reject the write if the
          // file exists. We catch that gracefully below.
          const fileData = await zip.files[entry.path].async('arraybuffer');
          await fsWrite(userScopedPath, fileData, { overwrite });
          extracted++;
          resolvedFiles.push(fullTargetPath);
        } catch (err: any) {
          // Check if failure was due to existing file (not overwrite)
          const errMsg = (err?.message || '').toLowerCase();
          if (!overwrite && (errMsg.includes('exists') || errMsg.includes('already') || errMsg.includes('eexists'))) {
            skipped++;
            skippedFiles.push(fullTargetPath);
          } else {
            errors++;
            skippedFiles.push(fullTargetPath);
          }
        }
      }

      const durationMs = Math.round(performance.now() - startTime);
      const totalSkipped = skipped + skippedByPattern;

      const summary = [
        `📂 Extracted ${extracted} file(s) from ${input.source} → ${input.targetDir}`,
        totalSkipped > 0 ? `   • ${totalSkipped} skipped (${skipped} existing, ${skippedByPattern} filtered out)` : '',
        errors > 0 ? `   • ${errors} error(s)` : '',
        directoriesCreated.size > 0 ? `   • ${directoriesCreated.size} director${directoriesCreated.size === 1 ? 'y' : 'ies'} created` : '',
        extracted > 0 ? `   • Files: ${resolvedFiles.slice(0, 10).map(f => f.split('/').pop()).join(', ')}${resolvedFiles.length > 10 ? ` (and ${resolvedFiles.length - 10} more)` : ''}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const success = extracted > 0 || (fileEntries.length === 0 && extracted === 0);

      context.notify?.(
        success
          ? `✅ Extracted ${extracted} file(s) from ${input.source}`
          : `❌ No files extracted from ${input.source}`,
        success && errors === 0 ? 'success' : errors > 0 ? 'error' : 'info',
      );

      return {
        success,
        output: summary,
        data: {
          extractedCount: extracted,
          skippedCount: totalSkipped,
          errorCount: errors,
          extractedFiles: resolvedFiles,
          skippedFiles,
          directories: Array.from(directoriesCreated),
        },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      return {
        success: false,
        output: '',
        error: `ZIP extraction failed: ${err?.message || String(err)}`,
        durationMs,
      };
    }
  }

  canExecute(input: FileUnzipInput): { allowed: boolean; reason?: string } {
    if (!input.source || !input.source.trim()) {
      return { allowed: false, reason: 'A source ZIP path is required.' };
    }
    if (!input.targetDir || !input.targetDir.trim()) {
      return { allowed: false, reason: 'A target directory is required.' };
    }
    return { allowed: true };
  }
}
