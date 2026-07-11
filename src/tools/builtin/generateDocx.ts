/**
 * builtin/generateDocx.ts — Word (DOCX) File Generator Tool
 *
 * Creates Microsoft Word document files (.docx) from structured content
 * using the docx library. Supports formatted text, headings, lists,
 * and tables — compatible with Word, Google Docs, and LibreOffice.
 *
 * Tool name: generate_docx
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { saveGeneratedFileAsArtifact } from './fileArtifactHelper';
import { getWellKnownDirs } from '@/utils/puterPathUtils';

// ─── Types ───

export type DocxParagraph = {
  /** Text content */
  text: string;
  /** Style: "normal" | "heading1" | "heading2" | "heading3" | "title". Default: "normal" */
  style?: 'normal' | 'heading1' | 'heading2' | 'heading3' | 'title';
  /** Whether to bold. Default: false */
  bold?: boolean;
  /** Whether to italicize. Default: false */
  italic?: boolean;
  /** Font size in half-points (e.g., 24 = 12pt). Default: 24 */
  fontSize?: number;
  /** Alignment: "left" | "center" | "right". Default: "left" */
  align?: 'left' | 'center' | 'right';
  /** Bullet list level (0 = none). Set to 0-9 for list items */
  bulletLevel?: number;
};

export type DocxTable = {
  headers: string[];
  rows: { cells: string[] }[];
};

export type GenerateDocxInput = {
  /** Name of the DOCX file (without .docx extension) */
  fileName: string;
  /** Document title (rendered as centered heading) */
  title?: string;
  /** Paragraphs of content */
  paragraphs?: DocxParagraph[];
  /** Optional table */
  table?: DocxTable;
  /** Author metadata */
  author?: string;
  /** Whether to download the file. Default: true */
  download?: boolean;
  /** Whether to also save to Puter FS. Default: false */
  saveToPuterFS?: boolean;
};

export type GenerateDocxOutput = {
  /** Number of paragraphs */
  paragraphCount: number;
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
      description: 'Name for the DOCX file (without .docx extension). Example: "project-proposal", "meeting-notes".',
    },
    title: {
      type: 'string',
      description: 'Document title rendered as a centered heading at the top.',
    },
    paragraphs: {
      type: 'array',
      description: 'Array of paragraphs. Each has "text" (required), "style" ("normal"|"heading1"|"heading2"|"heading3"|"title"), "bold" (bool), "italic" (bool), "fontSize" (half-points, 24=12pt), "align" ("left"|"center"|"right"), "bulletLevel" (0-9 for list items).',
    },
    table: {
      type: 'object',
      description: 'Optional table. Has "headers" (string array) and "rows" (array of {cells: string[]}).',
    },
    author: {
      type: 'string',
      description: 'Author name for document metadata.',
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
  required: ['fileName'],
};

// ─── Tool ───

export class GenerateDocxTool extends RetraiTool<GenerateDocxInput, GenerateDocxOutput> {
  readonly name = 'generate_docx';
  readonly description =
    'Create a Microsoft Word (.docx) document from paragraphs, headings, lists, ' +
    'and tables. Perfect for generating reports, proposals, meeting notes, ' +
    'resumes, contracts, letters, and any formatted document. Supports styled ' +
    'text (bold, italic, headings), bullet lists, alignment, and professional ' +
    'tables. Fully compatible with Word, Google Docs, and LibreOffice. ' +
    'Downloads directly to the user\'s local machine or saves to Puter FS.';
  readonly schema = SCHEMA;
  readonly category = 'file_generation';
  readonly requiresConfirmation = false;

  async execute(
    input: GenerateDocxInput,
    context: ToolContext,
  ): Promise<ToolResult<GenerateDocxOutput>> {
    const startTime = performance.now();

    // Validate
    if (!input.fileName || !input.fileName.trim()) {
      return {
        success: false,
        output: '',
        error: 'Provide a "fileName" for the DOCX file.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const download = input.download !== false;
    const saveToPuter = input.saveToPuterFS === true;

    try {
      context.notify?.(`📝 Generating DOCX: ${input.fileName}.docx`, 'info');

      // Dynamically import docx library
      const docx = await import('docx');

      const children: any[] = [];

      // Title
      if (input.title) {
        children.push(
          new docx.Paragraph({
            text: input.title,
            heading: 'Title',
            alignment: docx.AlignmentType.CENTER,
            spacing: { after: 300 },
          }),
        );
      }

      // Paragraphs
      if (input.paragraphs) {
        for (const p of input.paragraphs) {
          if (!p.text) continue;

          const alignmentMap: Record<string, any> = {
            left: docx.AlignmentType.LEFT,
            center: docx.AlignmentType.CENTER,
            right: docx.AlignmentType.RIGHT,
          };

          const headingMap: Record<string, any> = {
            title: 'Title',
            heading1: 'Heading1',
            heading2: 'Heading2',
            heading3: 'Heading3',
          };

          children.push(
            new docx.Paragraph({
              children: [new docx.TextRun({
                text: p.text,
                bold: p.bold,
                italics: p.italic,
                size: p.fontSize || undefined,
              })],
              heading: headingMap[p.style || ''] || undefined,
              alignment: p.align ? alignmentMap[p.align] : undefined,
              bullet: (p.bulletLevel !== undefined && p.bulletLevel >= 0)
                ? { level: Math.min(p.bulletLevel, 9) }
                : undefined,
              spacing: { after: 120 },
            }),
          );
        }
      }

      // Table
      if (input.table && input.table.headers && input.table.rows) {
        // Add spacing before table
        children.push(
          new docx.Paragraph({ spacing: { before: 200, after: 100 }, children: [] }),
        );

        const headerRow = input.table.headers.map((h) =>
          new docx.TableCell({
            children: [new docx.Paragraph({
              children: [new docx.TextRun({ text: h, bold: true })],
              alignment: docx.AlignmentType.CENTER,
            })],
            shading: { fill: '2962FF', type: docx.ShadingType.CLEAR },
          }),
        );

        const dataRows = input.table.rows.map((row) =>
          row.cells.map(
            (cell) =>
              new docx.TableCell({
                children: [new docx.Paragraph({ text: cell || '' })],
              }),
          ),
        );

        children.push(
          new docx.Table({
            rows: [
              new docx.TableRow({ children: headerRow }),
              ...dataRows.map((cells) => new docx.TableRow({ children: cells })),
            ],
          }),
        );
      }

      // Create document
      const doc = new docx.Document({
        creator: input.author || 'Retrai AI',
        title: input.title || input.fileName,
        description: `Generated document: ${input.fileName}`,
        styles: {
          default: {
            document: {
              run: {
                font: 'Calibri',
                size: 24, // 12pt in half-points
              },
            },
          },
        },
        sections: [{ children }],
      });

      // Generate blob
      const buffer = await docx.Packer.toBlob(doc);
      const blob = buffer as Blob;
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
          a.download = `${input.fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.docx`;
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
          puterPath = `${dirs.documents}/${input.fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.docx`;
          await fsWrite(puterPath, blob, { createMissingParents: true });
          savedToPuterValue = true;
        } catch (fsErr: any) {
          context.notify?.(`⚠️ Puter FS save failed: ${fsErr?.message || 'Unknown error'}`, 'error');
        }
      }

      // Save as artifact for the artifact panel
      saveGeneratedFileAsArtifact(
        blob,
        `${input.fileName}.docx`,
        'docx',
        context.sessionId,
      );

      const durationMs = Math.round(performance.now() - startTime);

      const summary = [
        `📝 Created ${input.fileName}.docx`,
        `   • ${input.paragraphs?.length || 0} paragraph(s)`,
        input.table ? `   • ${input.table.rows.length} table row(s)` : '',
        `   • ${totalBytes > 1024 ? `${(totalBytes / 1024).toFixed(1)} KB` : `${totalBytes} bytes`}`,
        downloaded ? `   • ✅ Download triggered` : download ? `   • ⚠️ Download failed` : `   • ⏭️ Download skipped`,
        savedToPuterValue && puterPath ? `   • 💾 Saved to Puter FS: ${puterPath}` : saveToPuter ? `   • ⚠️ Puter FS save failed` : '',
      ].filter(Boolean).join('\n');

      return {
        success: true,
        output: summary,
        data: {
          paragraphCount: input.paragraphs?.length || 0,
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
        error: `DOCX generation failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
