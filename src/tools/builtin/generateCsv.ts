/**
 * builtin/generateCsv.ts — CSV File Generator Tool
 *
 * Creates CSV (Comma-Separated Values) files from structured data.
 * No external dependencies required — pure JS string building.
 *
 * Tool name: generate_csv
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { saveGeneratedFileAsArtifact } from './fileArtifactHelper';
import { getWellKnownDirs } from '@/utils/puterPathUtils';

// ─── Types ───

export interface CsvColumn {
  /** Column header name */
  header: string;
  /** Key to extract from each row object, or index for arrays */
  key: string;
}

export type GenerateCsvInput = {
  /** Name of the CSV file (without .csv extension) */
  fileName: string;
  /** Column definitions — specify headers and data keys */
  columns: CsvColumn[];
  /** Array of data rows. Each row is an object with keys matching column definitions */
  data: Record<string, unknown>[];
  /** CSV delimiter. Default: "," */
  delimiter?: string;
  /** Whether to download the file. Default: true */
  download?: boolean;
  /** Whether to also save to Puter FS. Default: false */
  saveToPuterFS?: boolean;
};

export type GenerateCsvOutput = {
  /** Number of rows (excluding header) */
  rowCount: number;
  /** Number of columns */
  columnCount: number;
  /** Total size in bytes */
  totalBytes: number;
  /** Whether download was triggered */
  downloaded: boolean;
  /** Whether saved to Puter FS */
  savedToPuter: boolean;
  /** Puter FS path if saved */
  puterPath?: string;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    fileName: {
      type: 'string',
      description: 'Name for the CSV file (without .csv extension). Used as the download filename. Example: "users-export", "inventory-report".',
    },
    columns: {
      type: 'array',
      description: 'Column definitions. Each entry has "header" (display name) and "key" (data field to extract from rows). Example: [{"header":"Name","key":"name"}, {"header":"Email","key":"email"}].',
    },
    data: {
      type: 'array',
      description: 'Array of data rows. Each row is an object with keys matching the column "key" values. Values are converted to strings automatically. Example: [{"name":"Alice","email":"alice@example.com"}].',
    },
    delimiter: {
      type: 'string',
      description: 'CSV field delimiter character. Default: "," (comma). Use "\\t" for TSV (tab-separated) or ";" for semicolon-delimited.',
    },
    download: {
      type: 'boolean',
      description: 'Whether to trigger a direct browser download. Default: true.',
    },
    saveToPuterFS: {
      type: 'boolean',
      description: 'Whether to also save to Puter FS in a "downloads/" directory. Default: false.',
    },
  },
  required: ['fileName', 'columns', 'data'],
};

// ─── Helpers ───

/** Escape a CSV field value: wrap in quotes if it contains delimiter, quotes, or newlines */
function escapeField(value: unknown, delimiter: string): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes('"') || str.includes(delimiter) || str.includes('\n') || str.includes('\r')) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

/** Build CSV content string from columns and data */
function buildCsv(columns: CsvColumn[], data: Record<string, unknown>[], delimiter: string): string {
  const rows: string[] = [];

  // Header row
  rows.push(columns.map((c) => escapeField(c.header, delimiter)).join(delimiter));

  // Data rows
  for (const row of data) {
    rows.push(columns.map((c) => escapeField(row[c.key], delimiter)).join(delimiter));
  }

  return rows.join('\n');
}

// ─── Tool ───

export class GenerateCsvTool extends RetraiTool<GenerateCsvInput, GenerateCsvOutput> {
  readonly name = 'generate_csv';
  readonly description =
    'Create a CSV (Comma-Separated Values) file from structured data. ' +
    'Perfect for exporting data tables, spreadsheets, reports, and datasets. ' +
    'Specify column headers and data rows, and the tool generates a formatted CSV file ' +
    'that can be opened in Excel, Google Sheets, or any spreadsheet application. ' +
    'Supports custom delimiters (comma, tab, semicolon) and proper field escaping. ' +
    'Downloads directly to the user\'s local machine or saves to Puter FS.';
  readonly schema = SCHEMA;
  readonly category = 'file_generation';
  readonly requiresConfirmation = false;

  async execute(
    input: GenerateCsvInput,
    context: ToolContext,
  ): Promise<ToolResult<GenerateCsvOutput>> {
    const startTime = performance.now();

    // Validate
    if (!input.fileName || !input.fileName.trim()) {
      return {
        success: false,
        output: '',
        error: 'Provide a "fileName" for the CSV file.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!input.columns || !Array.isArray(input.columns) || input.columns.length === 0) {
      return {
        success: false,
        output: '',
        error: 'Provide at least one column in the "columns" array.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!input.data || !Array.isArray(input.data)) {
      return {
        success: false,
        output: '',
        error: 'Provide a "data" array of row objects.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const delimiter = input.delimiter || ',';
    const download = input.download !== false;
    const saveToPuter = input.saveToPuterFS === true;

    try {
      context.notify?.(`📊 Generating CSV: ${input.fileName}.csv (${input.data.length} rows, ${input.columns.length} columns)`, 'info');

      // Build CSV content
      const csvContent = buildCsv(input.columns, input.data, delimiter);
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
      const totalBytes = blob.size;
      let downloaded = false;
      let savedToPuterValue = false;
      let puterPath: string | undefined;

      // Download
      if (download) {
        try {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${input.fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.csv`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 10_000);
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
          puterPath = `${dirs.documents}/${input.fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.csv`;
          await fsWrite(puterPath, blob, { createMissingParents: true });
          savedToPuterValue = true;
        } catch (fsErr: any) {
          context.notify?.(`⚠️ Puter FS save failed: ${fsErr?.message || 'Unknown error'}`, 'error');
        }
      }

      // Save as artifact for the artifact panel
      saveGeneratedFileAsArtifact(
        blob,
        `${input.fileName}.csv`,
        'csv',
        context.sessionId,
      );

      const durationMs = Math.round(performance.now() - startTime);

      const summary = [
        `📊 Created ${input.fileName}.csv`,
        `   • ${input.data.length} row(s), ${input.columns.length} column(s)`,
        `   • ${totalBytes > 1024 ? `${(totalBytes / 1024).toFixed(1)} KB` : `${totalBytes} bytes`}`,
        downloaded ? `   • ✅ Download triggered` : download ? `   • ⚠️ Download failed` : `   • ⏭️ Download skipped`,
        savedToPuterValue && puterPath ? `   • 💾 Saved to Puter FS: ${puterPath}` : saveToPuter ? `   • ⚠️ Puter FS save failed` : '',
      ].filter(Boolean).join('\n');

      return {
        success: true,
        output: summary,
        data: {
          rowCount: input.data.length,
          columnCount: input.columns.length,
          totalBytes,
          downloaded,
          savedToPuter: savedToPuterValue,
          puterPath,
        },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `CSV generation failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
