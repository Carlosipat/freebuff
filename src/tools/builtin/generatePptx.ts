/**
 * builtin/generatePptx.ts — PowerPoint (PPTX) File Generator Tool
 *
 * Creates PowerPoint presentation files (.pptx) from structured slide data
 * using the PptxGenJS library. Supports titles, bullet lists, tables,
 * and professional slide layouts.
 *
 * Tool name: generate_pptx
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { saveGeneratedFileAsArtifact } from './fileArtifactHelper';
import { getWellKnownDirs } from '@/utils/puterPathUtils';

// ─── Types ───

export type PptxSlide = {
  /** Slide title */
  title: string;
  /** Bullet points for the slide */
  bullets?: string[];
  /** Optional table */
  table?: {
    headers: string[];
    rows: { cells: string[] }[];
  };
  /** Subtitle or additional text */
  subtitle?: string;
};

export type GeneratePptxInput = {
  /** Name of the PPTX file (without .pptx extension) */
  fileName: string;
  /** Presentation title (appears on slide 1) */
  title: string;
  /** Array of slide definitions */
  slides: PptxSlide[];
  /** Presenter/author name */
  author?: string;
  /** Whether to download the file. Default: true */
  download?: boolean;
  /** Whether to also save to Puter FS. Default: false */
  saveToPuterFS?: boolean;
};

export type GeneratePptxOutput = {
  /** Number of slides */
  slideCount: number;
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
      description: 'Name for the PPTX file (without .pptx extension). Example: "team-presentation", "pitch-deck".',
    },
    title: {
      type: 'string',
      description: 'Presentation title (appears on the title slide).',
    },
    slides: {
      type: 'array',
      description: 'Array of slide objects. Each slide has "title" (required), "bullets" (optional array of strings), "table" (optional {headers, rows}), and "subtitle" (optional string).',
    },
    author: {
      type: 'string',
      description: 'Presenter or author name for metadata.',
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
  required: ['fileName', 'title', 'slides'],
};

// ─── Tool ───

export class GeneratePptxTool extends RetraiTool<GeneratePptxInput, GeneratePptxOutput> {
  readonly name = 'generate_pptx';
  readonly description =
    'Create a PowerPoint (.pptx) presentation from slide content. ' +
    'Perfect for generating pitch decks, slide decks, training materials, ' +
    'project overviews, sales presentations, conference talks, and educational ' +
    'content. Supports title slides, bullet lists, subtitles, and structured ' +
    'tables on each slide. Downloads directly to the user\'s local machine ' +
    'or saves to Puter FS. Opens in PowerPoint, Google Slides, and Keynote.';
  readonly schema = SCHEMA;
  readonly category = 'file_generation';
  readonly requiresConfirmation = false;

  async execute(
    input: GeneratePptxInput,
    context: ToolContext,
  ): Promise<ToolResult<GeneratePptxOutput>> {
    const startTime = performance.now();

    // Validate
    if (!input.fileName || !input.fileName.trim()) {
      return {
        success: false,
        output: '',
        error: 'Provide a "fileName" for the PPTX file.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!input.title || !input.title.trim()) {
      return {
        success: false,
        output: '',
        error: 'Provide a "title" for the presentation.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!input.slides || !Array.isArray(input.slides) || input.slides.length === 0) {
      return {
        success: false,
        output: '',
        error: 'Provide at least one slide in the "slides" array.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const download = input.download !== false;
    const saveToPuter = input.saveToPuterFS === true;

    try {
      context.notify?.(`📊 Generating PPTX: ${input.fileName}.pptx (${input.slides.length} slides)`, 'info');

      // Dynamically import PptxGenJS
      const PptxGenJS = await import('pptxgenjs');
      const pptx = new PptxGenJS.default();

      // Presentation metadata
      pptx.author = input.author || 'Retrai AI';
      pptx.title = input.title;
      pptx.subject = input.fileName;

      // Color theme
      const primaryColor = '2962FF'; // Blue
      const darkColor = '1A1A2E';
      const whiteText = 'FFFFFF';

      // Title slide
      const titleSlide = pptx.addSlide();
      titleSlide.background = { fill: primaryColor };
      titleSlide.addText(input.title, {
        x: 1,
        y: 2.5,
        w: 8,
        h: 1.5,
        fontSize: 36,
        fontFace: 'Arial',
        color: whiteText,
        bold: true,
        align: 'center',
      });
      titleSlide.addText(input.slides.length + ' slides', {
        x: 1,
        y: 4.2,
        w: 8,
        h: 0.5,
        fontSize: 16,
        fontFace: 'Arial',
        color: 'CCDDFF',
        align: 'center',
      });

      // Content slides
      for (let i = 0; i < input.slides.length; i++) {
        const slideDef = input.slides[i];
        const slide = pptx.addSlide();
        slide.background = { fill: 'FFFFFF' };

        // Slide title
        slide.addText(slideDef.title, {
          x: 0.5,
          y: 0.3,
          w: 9,
          h: 0.7,
          fontSize: 28,
          fontFace: 'Arial',
          color: darkColor,
          bold: true,
          align: 'left',
        });

        // Accent line under title
        slide.addShape(pptx.ShapeType.rect, {
          x: 0.5,
          y: 1.0,
          w: 1.5,
          h: 0.06,
          fill: { color: primaryColor },
        });

        let currentY = 1.3;

        // Subtitle
        if (slideDef.subtitle) {
          slide.addText(slideDef.subtitle, {
            x: 0.5,
            y: currentY,
            w: 9,
            h: 0.5,
            fontSize: 14,
            fontFace: 'Arial',
            color: '666666',
            align: 'left',
          });
          currentY += 0.6;
        }

        // Bullet points
        if (slideDef.bullets && slideDef.bullets.length > 0) {
          const bulletText = slideDef.bullets.map((b) => ({
            text: b,
            options: {
              fontSize: 16,
              fontFace: 'Arial',
              color: '333333',
              bullet: { code: '2022' },
              paraSpaceAfter: 6,
            },
          }));

          slide.addText(bulletText, {
            x: 0.5,
            y: currentY,
            w: 9,
            h: Math.min(slideDef.bullets.length * 0.5 + 0.3, 4.5),
            valign: 'top',
            align: 'left',
          });

          currentY += Math.min(slideDef.bullets.length * 0.5 + 0.3, 4.5) + 0.2;
        }

        // Table
        if (slideDef.table && slideDef.table.headers && slideDef.table.rows) {
          const tbl = slideDef.table;
          const headerRow = tbl.headers.map((h) => ({
            text: h,
            options: {
              bold: true,
              color: whiteText,
              fill: { color: primaryColor },
              fontSize: 12,
              fontFace: 'Arial',
              align: 'center' as const,
            },
          }));

          const dataRows = tbl.rows.map((r) =>
            r.cells.map((c) => ({
              text: c || '',
              options: {
                fontSize: 11,
                fontFace: 'Arial',
                color: '333333',
                align: 'left' as const,
              },
            })),
          );

          slide.addTable(
            [headerRow, ...dataRows],
            {
              x: 0.5,
              y: currentY,
              w: 9,
              colW: tbl.headers.map(() => 9 / tbl.headers.length),
              border: { type: 'solid', pt: 0.5, color: 'CCCCCC' },
              rowH: 0.4,
              autoPage: false,
            },
          );
        }

        // Slide number
        slide.addText('' + (i + 2), {
          x: 9,
          y: 5.3,
          w: 0.5,
          h: 0.4,
          fontSize: 10,
          fontFace: 'Arial',
          color: 'AAAAAA',
          align: 'right',
        });
      }

      // Generate the PPTX
      const buffer = await pptx.write({ outputType: 'arraybuffer' }) as ArrayBuffer;
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      });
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
          a.download = `${input.fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.pptx`;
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
          puterPath = `${dirs.documents}/${input.fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.pptx`;
          await fsWrite(puterPath, blob, { createMissingParents: true });
          savedToPuterValue = true;
        } catch (fsErr: any) {
          context.notify?.(`⚠️ Puter FS save failed: ${fsErr?.message || 'Unknown error'}`, 'error');
        }
      }

      // Save as artifact for the artifact panel
      saveGeneratedFileAsArtifact(
        blob,
        `${input.fileName}.pptx`,
        'pptx',
        context.sessionId,
      );

      const durationMs = Math.round(performance.now() - startTime);

      const summary = [
        `📊 Created ${input.fileName}.pptx`,
        `   • ${input.slides.length + 1} slide(s) (1 title + ${input.slides.length} content)`,
        `   • ${totalBytes > 1024 ? `${(totalBytes / 1024).toFixed(1)} KB` : `${totalBytes} bytes`}`,
        downloaded ? `   • ✅ Download triggered` : download ? `   • ⚠️ Download failed` : `   • ⏭️ Download skipped`,
        savedToPuterValue && puterPath ? `   • 💾 Saved to Puter FS: ${puterPath}` : saveToPuter ? `   • ⚠️ Puter FS save failed` : '',
      ].filter(Boolean).join('\n');

      return {
        success: true,
        output: summary,
        data: {
          slideCount: input.slides.length + 1,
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
        error: `PPTX generation failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
