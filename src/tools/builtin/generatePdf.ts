/**
 * builtin/generatePdf.ts — PDF File Generator Tool
 *
 * Creates PDF documents from text content, tables, and structured data
 * using the jsPDF library. Perfect for reports, invoices, certificates,
 * documentation, and any printable document generation.
 *
 * Tool name: generate_pdf
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { saveGeneratedFileAsArtifact } from './fileArtifactHelper';
import { getWellKnownDirs } from '@/utils/puterPathUtils';

// ─── Types ───

export type PdfTextBlock = {
  /** Text content */
  text: string;
  /** Font size in pt. Default: 12 */
  fontSize?: number;
  /** Whether to bold. Default: false */
  bold?: boolean;
  /** Alignment: "left" | "center" | "right". Default: "left" */
  align?: 'left' | 'center' | 'right';
  /** Space after block in pt. Default: 4 */
  marginBottom?: number;
};

export type PdfTableRow = {
  /** Cell values for the row */
  cells: string[];
};

export type GeneratePdfInput = {
  /** Name of the PDF file (without .pdf extension) */
  fileName: string;
  /** Document title (rendered at top in bold large font) */
  title?: string;
  /** Array of text blocks to render as paragraphs */
  content?: PdfTextBlock[];
  /** Optional table data */
  table?: {
    headers: string[];
    rows: PdfTableRow[];
  };
  /** Author metadata */
  author?: string;
  /** Subject metadata */
  subject?: string;
  /** Whether to download the file. Default: true */
  download?: boolean;
  /** Whether to also save to Puter FS. Default: false */
  saveToPuterFS?: boolean;
};

export type GeneratePdfOutput = {
  /** Number of pages in the PDF */
  pageCount: number;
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
      description: 'Name for the PDF file (without .pdf extension). Example: "quarterly-report", "certificate-of-completion".',
    },
    title: {
      type: 'string',
      description: 'Document title rendered at top in bold large font. Optional.',
    },
    content: {
      type: 'array',
      description: 'Array of text blocks. Each block has "text" (required), "fontSize" (optional, default 12), "bold" (optional, default false), "align" (optional: "left"|"center"|"right", default "left"), and "marginBottom" (optional, default 4).',
    },
    table: {
      type: 'object',
      description: 'Optional table to render. Has "headers" (array of column header strings) and "rows" (array of {cells: string[]}).',
    },
    author: {
      type: 'string',
      description: 'Author name for PDF metadata. Optional.',
    },
    subject: {
      type: 'string',
      description: 'Subject for PDF metadata. Optional.',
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

export class GeneratePdfTool extends RetraiTool<GeneratePdfInput, GeneratePdfOutput> {
  readonly name = 'generate_pdf';
  readonly description =
    'Create a PDF document from text content, titles, and optional tables. ' +
    'Perfect for generating reports, invoices, certificates, documentation, ' +
    'resumes, proposals, and any printable document. Supports styled text blocks ' +
    '(font size, bold, alignment), document metadata (author, subject), and ' +
    'structured tables with headers. Downloads directly to the user\'s local machine ' +
    'or saves to Puter FS. Uses jsPDF library for professional PDF output.';
  readonly schema = SCHEMA;
  readonly category = 'file_generation';
  readonly requiresConfirmation = false;

  async execute(
    input: GeneratePdfInput,
    context: ToolContext,
  ): Promise<ToolResult<GeneratePdfOutput>> {
    const startTime = performance.now();

    // Validate
    if (!input.fileName || !input.fileName.trim()) {
      return {
        success: false,
        output: '',
        error: 'Provide a "fileName" for the PDF file.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const download = input.download !== false;
    const saveToPuter = input.saveToPuterFS === true;

    try {
      context.notify?.(`📄 Generating PDF: ${input.fileName}.pdf`, 'info');

      // Dynamically import jsPDF
      const jsPdfModule = await import('jspdf');
      const { jsPDF } = jsPdfModule;

      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'pt',
        format: 'a4',
      });

      // Metadata
      const props: Record<string, string> = {};
      if (input.author) props.creator = input.author;
      if (input.subject) props.subject = input.subject;
      if (Object.keys(props).length > 0) (doc as any).setProperties(props);

      const pageWidth = doc.internal.pageSize.getWidth();
      const marginLeft = 50;
      const marginRight = 50;
      const contentWidth = pageWidth - marginLeft - marginRight;
      let y = 50;

      // Title
      if (input.title) {
        doc.setFontSize(24);
        doc.setFont('helvetica', 'bold');
        const lines = doc.splitTextToSize(input.title, contentWidth);
        for (const line of lines) {
          if (y > 780) {
            doc.addPage();
            y = 50;
          }
          doc.text(line, marginLeft, y);
          y += 30;
        }
        y += 10;
      }

      // Content blocks
      if (input.content) {
        for (const block of input.content) {
          if (!block.text) continue;

          const fontSize = block.fontSize || 12;
          const isBold = block.bold === true;
          const align = block.align || 'left';
          const marginBottom = block.marginBottom ?? 4;

          doc.setFontSize(fontSize);
          doc.setFont('helvetica', isBold ? 'bold' : 'normal');

          const textAlign = align === 'center' ? 'center' : align === 'right' ? 'right' : 'left';
          const xPos = textAlign === 'left' ? marginLeft : textAlign === 'center' ? pageWidth / 2 : pageWidth - marginRight;

          const lines = doc.splitTextToSize(block.text, contentWidth);
          for (const line of lines) {
            if (y > 780) {
              doc.addPage();
              y = 50;
            }
            doc.text(line, xPos, y, { align: textAlign });
            y += fontSize * 1.4;
          }
          y += marginBottom;
        }
      }

      // Table
      if (input.table && input.table.headers && input.table.rows) {
        // Add space before table
        y += 10;

        const cellPadding = 6;
        const headerColor: [number, number, number] = [41, 98, 255]; // Blue
        const altRowColor: [number, number, number] = [245, 247, 250];
        const borderColor: [number, number, number] = [200, 200, 200];

        // Calculate column widths
        const numCols = input.table.headers.length;
        const colWidth = contentWidth / numCols;

        // Helper: draw a row
        const drawRow = (
          row: string[],
          yPos: number,
          isHeader: boolean,
          isAlt: boolean,
        ): number => {
          const rowHeight = 24;

          // Check if we need a new page
          if (yPos + rowHeight > 780) {
            doc.addPage();
            yPos = 50;
            // Redraw header on new page
            drawRow(input.table!.headers, yPos, true, false);
            yPos += rowHeight;
          }

          // Background
          if (isHeader) {
            doc.setFillColor(...headerColor);
            doc.setTextColor(255, 255, 255);
          } else if (isAlt) {
            doc.setFillColor(...altRowColor);
            doc.setTextColor(50, 50, 50);
          } else {
            doc.setFillColor(255, 255, 255);
            doc.setTextColor(50, 50, 50);
          }

          doc.rect(marginLeft, yPos - cellPadding, contentWidth, rowHeight, 'F');

          // Border bottom
          doc.setDrawColor(...borderColor);
          doc.line(marginLeft, yPos + rowHeight - cellPadding, marginLeft + contentWidth, yPos + rowHeight - cellPadding);

          // Text
          doc.setFontSize(isHeader ? 10 : 9);
          doc.setFont('helvetica', isHeader ? 'bold' : 'normal');

          for (let i = 0; i < row.length; i++) {
            const cellText = String(row[i] ?? '');
            const x = marginLeft + i * colWidth + cellPadding;
            doc.text(cellText, x, yPos + 2, { align: 'left' });
          }

          return rowHeight;
        };

        // Header
        doc.setDrawColor(...borderColor);
        drawRow(input.table.headers, y, true, false);
        y += 24;

        // Data rows
        for (let i = 0; i < input.table.rows.length; i++) {
          const row = input.table.rows[i];
          const rowHeight = drawRow(row.cells, y, false, i % 2 === 1);
          y += rowHeight;
        }

        // Reset text color
        doc.setTextColor(0, 0, 0);
      }

      // Generate PDF blob
      const pdfData = doc.output('arraybuffer');
      const blob = new Blob([pdfData], { type: 'application/pdf' });
      const totalBytes = blob.size;
      const pageCount = doc.getNumberOfPages();
      let downloaded = false;
      let savedToPuterValue = false;
      let puterPath: string | undefined;

      // Download
      if (download) {
        try {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${input.fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.pdf`;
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
          puterPath = `${dirs.documents}/${input.fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.pdf`;
          await fsWrite(puterPath, blob, { createMissingParents: true });
          savedToPuterValue = true;
        } catch (fsErr: any) {
          context.notify?.(`⚠️ Puter FS save failed: ${fsErr?.message || 'Unknown error'}`, 'error');
        }
      }

      // Save as artifact for the artifact panel
      saveGeneratedFileAsArtifact(
        blob,
        `${input.fileName}.pdf`,
        'pdf',
        context.sessionId,
      );

      const durationMs = Math.round(performance.now() - startTime);

      const summary = [
        `📄 Created ${input.fileName}.pdf`,
        `   • ${pageCount} page(s)`,
        `   • ${totalBytes > 1024 ? `${(totalBytes / 1024).toFixed(1)} KB` : `${totalBytes} bytes`}`,
        input.title ? `   • Title: "${input.title}"` : '',
        input.content ? `   • ${input.content.length} text block(s)` : '',
        input.table ? `   • ${input.table.rows.length} table row(s)` : '',
        downloaded ? `   • ✅ Download triggered` : download ? `   • ⚠️ Download failed` : `   • ⏭️ Download skipped`,
        savedToPuterValue && puterPath ? `   • 💾 Saved to Puter FS: ${puterPath}` : saveToPuter ? `   • ⚠️ Puter FS save failed` : '',
      ].filter(Boolean).join('\n');

      return {
        success: true,
        output: summary,
        data: {
          pageCount,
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
        error: `PDF generation failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
