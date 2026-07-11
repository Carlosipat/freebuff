/**
 * builtin/generateXlsx.ts — Excel (XLSX) File Generator Tool
 *
 * Creates Excel spreadsheet files (.xlsx) from structured data
 * using the SheetJS library (xlsx). Supports multiple sheets,
 * column formatting, and styled headers.
 *
 * Tool name: generate_xlsx
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { saveGeneratedFileAsArtifact } from './fileArtifactHelper';
import { getWellKnownDirs } from '@/utils/puterPathUtils';

// ─── Types ───

export interface XlsxSheet {
  /** Sheet name (max 31 chars) */
  name: string;
  /** Column definitions */
  columns: { header: string; key: string; width?: number }[];
  /** Data rows */
  data: Record<string, unknown>[];
}

export type GenerateXlsxInput = {
  /** Name of the Excel file (without .xlsx extension) */
  fileName: string;
  /** Array of sheet definitions */
  sheets: XlsxSheet[];
  /** Whether to download the file. Default: true */
  download?: boolean;
  /** Whether to also save to Puter FS. Default: false */
  saveToPuterFS?: boolean;
};

export type GenerateXlsxOutput = {
  /** Number of sheets */
  sheetCount: number;
  /** Total rows across all sheets */
  totalRows: number;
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
      description: 'Name for the Excel file (without .xlsx extension). Example: "financial-report", "user-database".',
    },
    sheets: {
      type: 'array',
      description: 'Array of sheet definitions. Each sheet has "name" (string), "columns" (array of {header, key, width?}), and "data" (array of row objects). Example: [{"name":"Users","columns":[{"header":"Name","key":"name"},{"header":"Email","key":"email"}],"data":[{"name":"Alice","email":"alice@test.com"}]}].',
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
  required: ['fileName', 'sheets'],
};

// ─── Tool ───

export class GenerateXlsxTool extends RetraiTool<GenerateXlsxInput, GenerateXlsxOutput> {
  readonly name = 'generate_xlsx';
  readonly description =
    'Create an Excel (.xlsx) spreadsheet file from structured data. ' +
    'Supports multiple sheets, custom column headers, and auto-sized columns. ' +
    'Perfect for financial reports, data exports, inventories, budgets, ' +
    'project timelines, contact lists, and any tabular data that needs ' +
    'professional spreadsheet formatting. Downloads directly to the user\'s ' +
    'local machine or saves to Puter FS. Uses the SheetJS library for ' +
    'full Excel compatibility — opens in Excel, Google Sheets, and LibreOffice.';
  readonly schema = SCHEMA;
  readonly category = 'file_generation';
  readonly requiresConfirmation = false;

  async execute(
    input: GenerateXlsxInput,
    context: ToolContext,
  ): Promise<ToolResult<GenerateXlsxOutput>> {
    const startTime = performance.now();

    // Validate
    if (!input.fileName || !input.fileName.trim()) {
      return {
        success: false,
        output: '',
        error: 'Provide a "fileName" for the Excel file.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!input.sheets || !Array.isArray(input.sheets) || input.sheets.length === 0) {
      return {
        success: false,
        output: '',
        error: 'Provide at least one sheet in the "sheets" array.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const download = input.download !== false;
    const saveToPuter = input.saveToPuterFS === true;

    try {
      const totalRows = input.sheets.reduce((sum, s) => sum + (s.data?.length || 0), 0);
      context.notify?.(`📗 Generating Excel: ${input.fileName}.xlsx (${input.sheets.length} sheet(s), ~${totalRows} rows)`, 'info');

      // Dynamically import SheetJS
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      for (const sheet of input.sheets) {
        if (!sheet.columns || !sheet.data) continue;

        // Build header + data as 2D array
        const headers = sheet.columns.map((c) => c.header);
        const rows = sheet.data.map((row) =>
          sheet.columns.map((c) => {
            const val = row[c.key];
            return val === null || val === undefined ? '' : val;
          }),
        );

        const wsData = [headers, ...rows];
        const ws = XLSX.utils.aoa_to_sheet(wsData);

        // Auto-size column widths if not specified
        const colWidths = sheet.columns.map((c, i) => {
          if (c.width) return { wch: c.width };
          const maxLen = Math.max(
            c.header.length,
            ...sheet.data.map((r) => String(r[c.key] ?? '').length),
          );
          return { wch: Math.min(Math.max(maxLen + 2, 10), 60) };
        });
        ws['!cols'] = colWidths;

        // Add to workbook (truncate name to 31 chars for Excel compatibility)
        XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
      }

      // Generate buffer
      const wbData = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([wbData], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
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
          a.download = `${input.fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.xlsx`;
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
          puterPath = `${dirs.documents}/${input.fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.xlsx`;
          await fsWrite(puterPath, blob, { createMissingParents: true });
          savedToPuterValue = true;
        } catch (fsErr: any) {
          context.notify?.(`⚠️ Puter FS save failed: ${fsErr?.message || 'Unknown error'}`, 'error');
        }
      }

      // Save as artifact for the artifact panel
      saveGeneratedFileAsArtifact(
        blob,
        `${input.fileName}.xlsx`,
        'xlsx',
        context.sessionId,
      );

      const durationMs = Math.round(performance.now() - startTime);

      const summary = [
        `📗 Created ${input.fileName}.xlsx`,
        `   • ${input.sheets.length} sheet(s), ~${totalRows} total rows`,
        `   • ${totalBytes > 1024 ? `${(totalBytes / 1024).toFixed(1)} KB` : `${totalBytes} bytes`}`,
        downloaded ? `   • ✅ Download triggered` : download ? `   • ⚠️ Download failed` : `   • ⏭️ Download skipped`,
        savedToPuterValue && puterPath ? `   • 💾 Saved to Puter FS: ${puterPath}` : saveToPuter ? `   • ⚠️ Puter FS save failed` : '',
      ].filter(Boolean).join('\n');

      return {
        success: true,
        output: summary,
        data: {
          sheetCount: input.sheets.length,
          totalRows,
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
        error: `Excel generation failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
