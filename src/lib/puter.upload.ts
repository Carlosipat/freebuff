/**
 * puter.upload.ts — File upload utilities for the attachment system.
 *
 * Handles: file kind detection, base64 conversion, puter.fs upload with
 * simulated progress, text file reading, and attachment block building
 * for AI message payloads.
 */

import type { Attachment, AttachmentKind } from '@/types/attachment';
import { generateId } from '@/utils/helpers';
import { saveUploadedBlob } from '@/services/puter';
import { getUid } from '@/services/authService';

// ─── Kind Detection ───

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico']);
const PDF_EXTENSION = 'pdf';
const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'csv', 'json', 'xml', 'yaml', 'yml',
  'html', 'htm', 'css', 'scss', 'less',
  'ts', 'tsx', 'js', 'jsx',
  'log', 'env', 'cfg', 'ini', 'conf', 'config', 'toml',
  'bat', 'ps1', 'psm1', 'cmd', 'vbs',
  'gradle', 'makefile', 'dockerfile', 'cmake',
]);
const CODE_EXTENSIONS = new Set([
  'py', 'go', 'rs', 'java', 'c', 'cpp', 'h', 'hpp',
  'rb', 'php', 'swift', 'kt', 'scala', 'dart', 'lua', 'r', 'pl',
  'sh', 'bash', 'sql',
  'vue', 'svelte', 'astro', 'jsx', 'tsx',
  'zig', 'nim', 'crystal', 'ex', 'exs', 'erl', 'hs',
  'clj', 'cljs', 'coffee', 'fs', 'fsx',
]);

export function detectKind(file: File): AttachmentKind {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';

  if (IMAGE_EXTENSIONS.has(ext) || file.type.startsWith('image/')) return 'image';
  if (ext === PDF_EXTENSION || file.type === 'application/pdf') return 'pdf';
  if (CODE_EXTENSIONS.has(ext)) return 'code';
  if (TEXT_EXTENSIONS.has(ext) || file.type.startsWith('text/')) return 'text';
  return 'other';
}

// ─── Image Resize/Compress ───

const DEFAULT_MAX_DIMENSION = 1920;
const DEFAULT_QUALITY = 0.82;

/**
 * Load an image from a Blob into an HTMLImageElement.
 */
function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Failed to load image')); };
    img.src = url;
  });
}

/**
 * Resize and compress an image to fit within the given max dimension.
 * Maintains aspect ratio. Outputs JPEG for efficient compression.
 * Skips SVG (vector) and GIF (animation) since those formats would be degraded.
 *
 * If the image is already smaller than maxDimension, it's still re-encoded as JPEG
 * at the given quality to strip unnecessary metadata and reduce payload size.
 *
 * @returns A new Blob of the resized/compressed image as JPEG.
 */
export async function resizeImage(
  blob: Blob,
  options?: { maxDimension?: number; quality?: number },
): Promise<Blob> {
  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = options?.quality ?? DEFAULT_QUALITY;

  // Skip SVG and GIF — vector art and animation would be lost in JPEG conversion
  if (blob.type === 'image/svg+xml' || blob.type === 'image/gif') {
    return blob;
  }

  let img: HTMLImageElement;
  try {
    img = await loadImage(blob);
  } catch {
    return blob; // Can't process — return original
  }

  let { naturalWidth: width, naturalHeight: height } = img;
  const needsResize = width > maxDimension || height > maxDimension;

  if (needsResize) {
    if (width > height) {
      height = Math.round((height / width) * maxDimension);
      width = maxDimension;
    } else {
      width = Math.round((width / height) * maxDimension);
      height = maxDimension;
    }
  }

  // Draw onto canvas to resize + re-encode
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return blob;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = needsResize ? 'high' : 'medium';
  ctx.drawImage(img, 0, 0, width, height);

  return new Promise((resolve) => {
    canvas.toBlob(
      (res) => {
        if (res) resolve(res);
        else resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });
}

// ─── Base64 Conversion ───

export function fileToBase64(blob: Blob, name?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error(`Failed to read ${name || 'file'}`));
    reader.readAsDataURL(blob);
  });
}

// ─── Text File Reader ───

export async function readTextFile(file: File): Promise<string> {
  return file.text();
}

// ─── Upload to puter.fs ───

/**
 * Upload a single file to puter.fs with progress simulation.
 *
 * puter.fs.write itself doesn't report progress, so we simulate:
 *   - 0% → instant
 *   - Fake tick every 200ms: +15% until 85%
 *   - Hold at 85% until puter resolves
 *   - Jump to 100% on resolve
 */
export async function uploadFile(
  file: File,
  conversationId: string,
  onProgress: (pct: number) => void,
): Promise<{ puterPath: string; base64?: string }> {
  const uid = getUid();
  if (!uid) throw new Error('User must be authenticated to upload files');

  // Simulate progress (puter.fs.write doesn't report progress)
  let progress = 0;
  const simulateProgress = () => {
    const interval = setInterval(() => {
      if (progress >= 85) {
        clearInterval(interval);
        return;
      }
      progress = Math.min(progress + 15, 85);
      onProgress(progress);
    }, 200);
    return interval;
  };

  const progressInterval = simulateProgress();

  try {
    // Start progress at 5%
    onProgress(5);

    // For images, resize/compress before upload + base64 generation
    let uploadBlob: Blob = file;
    const isImage = detectKind(file) === 'image';
    if (isImage) {
      uploadBlob = await resizeImage(file);
    }

    // Upload to app-scoped Puter storage under RetraiUploads/{conversationId}/
    const puterPath = await saveUploadedBlob(uploadBlob, file.name, conversationId);

    // Jump to 100%
    clearInterval(progressInterval);
    onProgress(100);

    // For images, also return base64 for the AI payload (from resized version)
    let base64: string | undefined;
    if (isImage) {
      base64 = await fileToBase64(uploadBlob, file.name);
    }

    return { puterPath, base64 };
  } catch (err) {
    clearInterval(progressInterval);
    throw err;
  }
}

// ─── Build Attachment Content Blocks for AI ───

/**
 * Maximum file size (1 MB) to try reading as text in attachment blocks.
 * Larger files are summarized instead to avoid blowing the context window.
 */
const MAX_TEXT_READ_BYTES = 1 * 1024 * 1024;

/**
 * File extensions we try to read as text even when not in the known sets.
 */
const COMMON_TEXT_LIKE_EXTENSIONS = new Set([
  'tex', 'sty', 'cls', 'bib',
  'nix', 'dhall', 'hcl', 'terraform', 'tf',
  'prisma', 'graphql', 'gql', 'proto',
  'patch', 'diff',
  'lock',
  'procfile', 'editorconfig', 'gitignore', 'gitattributes',
  'hosts', 'resolv',
]);

/**
 * Build the content blocks array to send to puter.ai.chat for attachments.
 *
 * - Images → { type: 'image_url', image_url: { url: base64 } }
 * - Text/code → { type: 'text', text: '```filename\n{content}\n```' }
 * - PDF → { type: 'text', text: '[PDF: filename.pdf — content]' } with extracted text
 * - ZIP → { type: 'text', text: '```zip-contents\n{file listing}\n```' }
 * - Other readable → try reading as text, fall back to metadata
 * - Binary → metadata summary
 */
function getExtension(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() || '';
}

function isZipFile(filename: string): boolean {
  return getExtension(filename) === 'zip';
}

async function tryReadText(file: File, maxBytes = MAX_TEXT_READ_BYTES): Promise<string | null> {
  try {
    if (file.size > maxBytes) return null;
    return await file.text();
  } catch {
    return null;
  }
}

function formatFileSize(size: number): string {
  const sizeKB = Math.round(size / 1024);
  if (size >= 1024 * 1024) {
    return (size / (1024 * 1024)).toFixed(1) + ' MB';
  }
  return sizeKB + ' KB';
}

/**
 * Attempt to list the contents of a ZIP file using the File's internal structure.
 * Since JSZip is a runtime dependency, we use a simple heuristic: if the file
 * starts with PK signature, we read a chunk and try to list entries via JSZip.
 */
async function inspectZipFile(file: File): Promise<string> {
  try {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(file);
    const entries: string[] = [];
    zip.forEach((relPath, entry) => {
      const sizeStr = entry.dir ? '[dir]' : `(${formatFileSize((entry as any)._data?.uncompressedSize || 0)})`;
      entries.push(`  ${relPath}  ${sizeStr}`);
    });
    if (entries.length === 0) return '(empty archive)';
    return `ZIP Archive Contents (${entries.length} entries):\n` + entries.join('\n');
  } catch {
    // JSZip may not be available or file may not be a valid ZIP
    return `[ZIP archive: ${file.name} — ${formatFileSize(file.size)}]`;
  }
}

export async function buildAttachmentBlocks(
  attachments: Attachment[],
): Promise<Array<{ type: string; text?: string; image_url?: { url: string }; filename?: string }>> {
  const blocks: Array<{ type: string; text?: string; image_url?: { url: string }; filename?: string }> = [];

  for (const attachment of attachments) {
    if (attachment.kind === 'image' && attachment.base64) {
      blocks.push({
        type: 'image_url',
        image_url: { url: attachment.base64 },
      });
    } else if (attachment.kind === 'text' || attachment.kind === 'code') {
      let content: string;
      try {
        content = await readTextFile(attachment.file);
      } catch {
        content = `[Unable to read file content: ${attachment.name}]`;
      }
      blocks.push({
        type: 'text',
        text: `\`\`\`${attachment.name}\n${content}\n\`\`\``,
        filename: attachment.name,
      });
    } else if (attachment.kind === 'pdf') {
      // For PDFs, include metadata and attempt text extraction
      const ext = getExtension(attachment.name);
      let textContent = '';
      if (ext === 'pdf') {
        try {
          const pdfText = await tryReadText(attachment.file, MAX_TEXT_READ_BYTES);
          if (pdfText) {
            // PDFs contain raw content that may have readable text interspersed
            // We cap at 50KB of readable text to be useful without overwhelming
            const readable = pdfText
              .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
              .replace(/\([^)]*\)/g, '') // strip PDF objects
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 50000);
            if (readable.length > 10) {
              textContent = `\n\nExtracted text preview:\n\`\`\`\n${readable}\n\`\`\``;
            }
          }
        } catch {
          // Ignore — just show metadata
        }
      }
      blocks.push({
        type: 'text',
        text: `[PDF: ${attachment.name} — ${formatFileSize(attachment.size)}]${textContent}`,
      });
    } else if (isZipFile(attachment.name)) {
      // Inspect ZIP archive contents
      const zipInfo = await inspectZipFile(attachment.file);
      blocks.push({
        type: 'text',
        text: `[ZIP Archive: ${attachment.name} — ${formatFileSize(attachment.size)}]\n\n${zipInfo}`,
      });
    } else {
      // For 'other' files, try reading as text (many file types are text-based)
      const ext = getExtension(attachment.name);
      const isProbablyText = COMMON_TEXT_LIKE_EXTENSIONS.has(ext);
      
      if (isProbablyText) {
        const content = await tryReadText(attachment.file, MAX_TEXT_READ_BYTES);
        if (content !== null) {
          blocks.push({
            type: 'text',
            text: `\`\`\`${attachment.name}\n${content}\n\`\`\``,
            filename: attachment.name,
          });
        } else {
          blocks.push({
            type: 'text',
            text: `[${attachment.name} — ${formatFileSize(attachment.size)} — file too large to inline]`,
          });
        }
      } else {
        // Unknown file type — try reading as text anyway, fall back to metadata
        const content = await tryReadText(attachment.file, MAX_TEXT_READ_BYTES);
        if (content !== null && content.length > 10 && !content.includes('\0')) {
          // Content looks like text — include it
          blocks.push({
            type: 'text',
            text: `\`\`\`${attachment.name}\n${content}\n\`\`\``,
            filename: attachment.name,
          });
        } else {
          // Binary/unreadable — show metadata
          blocks.push({
            type: 'text',
            text: `[Attached file: ${attachment.name} — ${formatFileSize(attachment.size)}]`,
          });
        }
      }
    }
  }

  return blocks;
}
