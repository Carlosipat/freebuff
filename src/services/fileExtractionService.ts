/**
 * fileExtractionService.ts — Unified File Extraction Service
 *
 * Provides text extraction from images (OCR), PDFs, DOCX files, and ZIP archives.
 * Used by the AI tools to convert any file into readable text.
 */

import { imgToText } from './aiService';

// Shell execution stub — shellExecutionService was removed
const shell = async (_cmd: string, _opts?: Record<string, unknown>): Promise<{ exitCode: number; stdout: string; stderr: string; durationMs: number }> =>
  ({ exitCode: 1, stdout: '', stderr: 'Shell server not available', durationMs: 0 });

// ─── Types ───

export type FileSource = 'puter' | 'local';

export interface ExtractionResult {
  /** The extracted text content */
  text: string;
  /** The method used for extraction */
  method: 'ocr' | 'pdf_text' | 'docx_text' | 'zip_listing' | 'zip_extract' | 'text_direct' | 'binary_skip';
  /** Total characters extracted */
  charCount: number;
  /** Any warnings or metadata */
  warnings?: string[];
  /** For zip files: list of entries found */
  entries?: string[];
}

const MAX_EXTRACTION_SIZE = 500_000; // 500KB max extracted text

// ─── Helpers ───

/** Check if a value is an ArrayBuffer using duck typing (avoids instanceof with union types) */
function isArrayBuffer(val: unknown): val is ArrayBuffer {
  return val !== null && typeof val === 'object' && (val as any).byteLength !== undefined && typeof (val as any).slice === 'function';
}

/** Check if a value is a Blob or File using duck typing */
function isBlobLike(val: unknown): val is Blob | File {
  return val !== null && typeof val === 'object' && typeof (val as any).arrayBuffer === 'function' && typeof (val as any).text === 'function';
}

/** Convert a data URL string to an ArrayBuffer */
async function dataUrlToArrayBuffer(dataUrl: string): Promise<ArrayBuffer> {
  const response = await fetch(dataUrl);
  return response.arrayBuffer();
}

/** Convert ArrayBuffer to Blob */
function arrayBufferToBlob(buf: ArrayBuffer, mimeType?: string): Blob {
  return new Blob([buf], { type: mimeType || 'application/octet-stream' });
}

// ─── Image OCR ───

/**
 * Extract text from an image using Puter's AI img2txt.
 * Accepts a File, Blob, or base64 data URL string.
 */
export async function extractTextFromImage(
  source: Blob | File | string,
  filename?: string,
): Promise<ExtractionResult> {
  try {
    let file: Blob;

    if (typeof source === 'string') {
      // Base64 data URL — convert to Blob
      const response = await fetch(source);
      file = await response.blob();
    } else {
      file = source;
    }

    const text = await imgToText(file);
    const trimmed = text.trim();

    return {
      text: trimmed || '(No text detected in image)',
      method: 'ocr',
      charCount: trimmed.length,
      warnings: filename ? [`OCR performed on ${filename}`] : undefined,
    };
  } catch (err: any) {
    return {
      text: '',
      method: 'ocr',
      charCount: 0,
      warnings: [`OCR failed: ${err?.message || 'Unknown error'}`],
    };
  }
}

// ─── PDF Text Extraction ───

/**
 * Extract text from a PDF file using pdfjs-dist.
 * Accepts a Blob, File, ArrayBuffer, or base64 data URL.
 */
export async function extractTextFromPdf(
  source: Blob | File | ArrayBuffer | string,
  filename?: string,
): Promise<ExtractionResult> {
  try {
    let data: ArrayBuffer;

    if (isArrayBuffer(source)) {
      data = source;
    } else if (typeof source === 'string' && source.startsWith('data:')) {
      data = await dataUrlToArrayBuffer(source);
    } else if (isBlobLike(source)) {
      data = await source.arrayBuffer();
    } else {
      return { text: '', method: 'pdf_text', charCount: 0, warnings: ['Unsupported PDF source type'] };
    }

    // Dynamically load pdfjs-dist
    const pdfjsLib = await import('pdfjs-dist');
    // Set the worker source
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

    const pdf = await pdfjsLib.getDocument({ data }).promise;
    const pageCount = pdf.numPages;
    const textParts: string[] = [];

    for (let i = 1; i <= pageCount; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item: any) => item.str || '')
        .join(' ');
      textParts.push(pageText);

      // Check size limit
      if (textParts.join('\n\n').length > MAX_EXTRACTION_SIZE) {
        textParts.push('...[truncated]');
        break;
      }
    }

    const fullText = textParts.join('\n\n').trim();

    return {
      text: fullText || '(No extractable text found in PDF)',
      method: 'pdf_text',
      charCount: fullText.length,
      warnings: [
        `PDF: ${pageCount} page(s)`,
        filename ? `File: ${filename}` : '',
      ].filter(Boolean),
    };
  } catch (err: any) {
    return {
      text: '',
      method: 'pdf_text',
      charCount: 0,
      warnings: [`PDF extraction failed: ${err?.message || 'Unknown error'}. The PDF may be scanned (image-based) — try OCR instead.`],
    };
  }
}

// ─── DOCX Text Extraction ───

/**
 * Extract text from a DOCX file using mammoth.js.
 * Accepts a Blob, File, ArrayBuffer, or base64 data URL.
 */
export async function extractTextFromDocx(
  source: Blob | File | ArrayBuffer | string,
  filename?: string,
): Promise<ExtractionResult> {
  try {
    let arrayBuffer: ArrayBuffer;

    if (isArrayBuffer(source)) {
      arrayBuffer = source;
    } else if (typeof source === 'string' && source.startsWith('data:')) {
      arrayBuffer = await dataUrlToArrayBuffer(source);
    } else if (isBlobLike(source)) {
      arrayBuffer = await source.arrayBuffer();
    } else {
      return { text: '', method: 'docx_text', charCount: 0, warnings: ['Unsupported DOCX source type'] };
    }

    // Check if mammoth is loaded on the global scope (from previewEngine's CDN)
    let mammoth: any;
    if (typeof (window as any).mammoth !== 'undefined') {
      mammoth = (window as any).mammoth;
    } else {
      // Load mammoth dynamically
      mammoth = await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js';
        script.onload = () => resolve((window as any).mammoth);
        script.onerror = () => reject(new Error('Failed to load mammoth.js'));
        document.head.appendChild(script);
      });
    }

    const result = await mammoth.extractRawText({ arrayBuffer });
    const text = (result.value || '').trim();

    return {
      text: text || '(No text found in DOCX)',
      method: 'docx_text',
      charCount: text.length,
      warnings: [
        filename ? `File: ${filename}` : '',
        result.messages?.filter((m: any) => m.type === 'warning').map((m: any) => m.message).join('; '),
      ].filter(Boolean),
    };
  } catch (err: any) {
    return {
      text: '',
      method: 'docx_text',
      charCount: 0,
      warnings: [`DOCX extraction failed: ${err?.message || 'Unknown error'}`],
    };
  }
}

// ─── ZIP Archive Inspection & Extraction ───

/**
 * List contents of a ZIP archive using JSZip.
 * Accepts a Blob, File, ArrayBuffer, or base64 data URL.
 */
export async function inspectZip(
  source: Blob | File | ArrayBuffer | string,
  filename?: string,
): Promise<ExtractionResult> {
  try {
    let data: ArrayBuffer;

    if (isArrayBuffer(source)) {
      data = source;
    } else if (typeof source === 'string' && source.startsWith('data:')) {
      data = await dataUrlToArrayBuffer(source);
    } else if (isBlobLike(source)) {
      data = await source.arrayBuffer();
    } else {
      return { text: '', method: 'zip_listing', charCount: 0, warnings: ['Unsupported ZIP source type'] };
    }

    // Dynamically load JSZip
    const JSZip = await import('jszip');
    const zip = await JSZip.default.loadAsync(data);

    const entries = Object.keys(zip.files).filter(name => !name.endsWith('/'));
    const ignoredPaths = /(^|\/)(node_modules|\.git|dist|__pycache__)(\/|$)/i;
    const codeExtensions = new Set(['js', 'ts', 'tsx', 'jsx', 'py', 'java', 'go', 'rs', 'php', 'css', 'scss', 'html', 'md', 'json', 'yaml', 'yml', 'xml', 'sh', 'bash', 'rb', 'swift', 'kt', 'dart', 'sql', 'r', 'lua', 'pl', 'c', 'cpp', 'h', 'cs', 'txt']);

    const filtered = entries.filter(e => !ignoredPaths.test(e));
    const sourceFiles = filtered.filter(e => {
      const ext = e.split('.').pop()?.toLowerCase() || '';
      return codeExtensions.has(ext) || e.endsWith('package.json') || e.endsWith('requirements.txt');
    });

    const displayEntries = sourceFiles.length > 0 ? sourceFiles : filtered;

    const lines: string[] = [
      `ZIP archive: ${filename || 'unknown'} (${entries.length} files total)`,
      '',
    ];

    if (entries.length - filtered.length > 0) {
      lines.push(`(Filtered out ${entries.length - filtered.length} ignored path(s): node_modules, .git, dist, __pycache__)`);
      lines.push('');
    }

    if (displayEntries.length === 0) {
      lines.push('No code or source files found in the archive.');
    } else {
      lines.push(`Contents (${displayEntries.length} file(s)):`);
      const dirs = new Map<string, string[]>();
      for (const entry of displayEntries) {
        const parts = entry.split('/');
        const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : '(root)';
        if (!dirs.has(dir)) dirs.set(dir, []);
        dirs.get(dir)!.push(parts[parts.length - 1]);
      }
      for (const [dir, files] of dirs) {
        lines.push(`  ${dir}/`);
        for (const file of files.slice(0, 20)) {
          lines.push(`    ${file}`);
        }
        if (files.length > 20) lines.push(`    ... and ${files.length - 20} more`);
      }
    }

    lines.push('');
    lines.push('Use zip_extract with a specific file path to read individual files from this archive.');

    const text = lines.join('\n');

    return {
      text,
      method: 'zip_listing',
      charCount: text.length,
      entries: entries,
    };
  } catch (err: any) {
    return {
      text: '',
      method: 'zip_listing',
      charCount: 0,
      warnings: [`ZIP inspection failed: ${err?.message || 'Unknown error'}`],
    };
  }
}

/**
 * Extract a specific file from within a ZIP archive and read its content as text.
 * Accepts a Blob, File, ArrayBuffer, or base64 data URL.
 */
export async function extractFromZip(
  source: Blob | File | ArrayBuffer | string,
  targetPath: string,
): Promise<ExtractionResult> {
  try {
    let data: ArrayBuffer;

    if (isArrayBuffer(source)) {
      data = source;
    } else if (typeof source === 'string' && source.startsWith('data:')) {
      data = await dataUrlToArrayBuffer(source);
    } else if (isBlobLike(source)) {
      data = await source.arrayBuffer();
    } else {
      return { text: '', method: 'zip_extract', charCount: 0, warnings: ['Unsupported ZIP source type'] };
    }

    const JSZip = await import('jszip');
    const zip = await JSZip.default.loadAsync(data);

    const file = zip.files[targetPath];
    if (!file || file.dir) {
      return {
        text: '',
        method: 'zip_extract',
        charCount: 0,
        warnings: [`File "${targetPath}" not found in archive. Use zip_inspect to list available files.`],
      };
    }

    const content = await file.async('string');
    const truncated = content.length > MAX_EXTRACTION_SIZE;
    const text = truncated ? content.slice(0, MAX_EXTRACTION_SIZE) + '\n\n...[truncated]' : content;

    return {
      text,
      method: 'zip_extract',
      charCount: text.length,
      warnings: [
        `Extracted: ${targetPath} (${content.length} chars)`,
        truncated ? 'Content truncated at 500KB' : '',
      ].filter(Boolean),
    };
  } catch (err: any) {
    return {
      text: '',
      method: 'zip_extract',
      charCount: 0,
      warnings: [`ZIP extraction failed: ${err?.message || 'Unknown error'}`],
    };
  }
}

// ─── Local machine file reading via shell server ───

/**
 * Read a file from the local machine using the shell server.
 * Supports any text file type. Binary files return a descriptive message.
 */
export async function readLocalFile(filePath: string): Promise<{ content: string; isBinary: boolean }> {
  // Try Unix cat first, then Windows type as fallback (avoids platform detection issues)
  const attempts = [
    { cmd: `cat "${filePath}" 2>&1`, timeout: 10000 },
    { cmd: `type "${filePath}" 2>&1`, timeout: 10000 },
  ];

  for (const attempt of attempts) {
    try {
      const result = await shell(attempt.cmd, { timeout: attempt.timeout });
      if (result.exitCode === 0 && result.stdout) {
        const isBinary = result.stdout.includes('\x00') || /[\x00-\x08\x0E-\x1F]/.test(result.stdout.slice(0, 4096));
        return {
          content: result.stdout,
          isBinary,
        };
      }
    } catch {
      // Try next command
    }
  }

  // Fallback: try to get file size
  try {
    const sizeResult = await shell(
      `wc -c "${filePath}" 2>/dev/null | awk '{print $1}'`,
      { timeout: 5000 },
    );
    const size = parseInt(sizeResult.stdout.trim(), 10);
    return {
      content: isNaN(size)
        ? `[File not found or empty: ${filePath}]`
        : `[Binary file: ${filePath}, ${size} bytes. Use OCR or PDF extraction for content.]`,
      isBinary: true,
    };
  } catch {
    return {
      content: `[Failed to read local file: ${filePath}]`,
      isBinary: false,
    };
  }
}

/**
 * Get directory listing from the local machine via shell server.
 */
export async function listLocalDirectory(dirPath: string): Promise<string> {
  // Try Unix ls first, then Windows dir as fallback
  const attempts = [
    { cmd: `ls -la "${dirPath}" 2>&1`, timeout: 10000 },
    { cmd: `dir "${dirPath}" /B 2>&1`, timeout: 10000 },
  ];

  for (const attempt of attempts) {
    try {
      const result = await shell(attempt.cmd, { timeout: attempt.timeout });
      if (result.exitCode === 0 && result.stdout) {
        return result.stdout;
      }
    } catch {
      // Try next command
    }
  }

  return `[Failed to list directory: ${dirPath}]`;
}

// ─── Auto-detect and extract ───

/**
 * Detect the file type from filename/MIME and extract text using the appropriate method.
 * This is the unified entry point used by the enhanced file_read tool.
 */
export async function extractTextFromAny(
  source: Blob | File | ArrayBuffer | string,
  options: {
    filename?: string;
    mimeType?: string;
    /** For ZIP archives: optional specific file to extract */
    zipTargetPath?: string;
  } = {},
): Promise<ExtractionResult> {
  const { filename, mimeType, zipTargetPath } = options;
  const ext = (filename || '').split('.').pop()?.toLowerCase() || '';

  const mime = (mimeType || '').toLowerCase();

  // Image files → OCR
  if (
    mime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'tiff', 'ico'].includes(ext)
  ) {
    const blobSource = isArrayBuffer(source) ? arrayBufferToBlob(source, mimeType) : source;
    return extractTextFromImage(blobSource as Blob | File | string, filename);
  }

  // PDF files → PDF text extraction
  if (mime === 'application/pdf' || ext === 'pdf') {
    return extractTextFromPdf(source, filename);
  }

  // DOCX files → DOCX text extraction
  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ext === 'docx'
  ) {
    return extractTextFromDocx(source, filename);
  }

  // ZIP archives → list or extract
  if (mime === 'application/zip' || mime === 'application/x-zip-compressed' || ext === 'zip') {
    if (zipTargetPath) {
      return extractFromZip(source, zipTargetPath);
    }
    return inspectZip(source, filename);
  }

  // For everything else, try as plain text
  try {
    let text: string;

    if (isArrayBuffer(source)) {
      text = new TextDecoder('utf-8').decode(source);
    } else if (typeof source === 'string' && source.startsWith('data:')) {
      const response = await fetch(source);
      const buf = await response.arrayBuffer();
      text = new TextDecoder('utf-8').decode(buf);
    } else if (isBlobLike(source)) {
      text = await source.text();
    } else if (typeof source === 'string') {
      text = source;
    } else {
      text = '';
    }

    // Check for binary content
    const isBinary = text.includes('\x00') || /[\x00-\x08\x0E-\x1F]/.test(text.slice(0, 4096));

    if (isBinary) {
      return {
        text: '',
        method: 'binary_skip',
        charCount: 0,
        warnings: [`File "${filename || 'unknown'}" appears to be a binary file and cannot be read as text.`],
      };
    }

    return {
      text,
      method: 'text_direct',
      charCount: text.length,
    };
  } catch (err: any) {
    return {
      text: '',
      method: 'text_direct',
      charCount: 0,
      warnings: [`Failed to read file as text: ${err?.message || 'Unknown error'}`],
    };
  }
}
