/**
 * ocrService.ts — Shared OCR Service
 *
 * Single point of truth for OCR text extraction from images.
 * Used by both the AI tool (ocrTool.ts) and the standalone OCRPanel UI.
 *
 * Key features:
 *   - Single-image OCR with file type validation
 *   - Batch multi-image OCR with isolated per-file error handling
 *   - Results saved to app-scoped Puter FS storage
 *   - "No text found" is a valid result, not an error
 */

import { imgToText } from './aiService';
import { getPuter } from './puter';
import { APP_STORAGE_ROOT } from './puter';

// ─── Types ───

export interface OCRResult {
  /** Extracted text content (empty string if no text found) */
  text: string;
  /** Number of characters extracted */
  charCount: number;
  /** Whether text was actually found */
  hasText: boolean;
}

export interface OCRBatchItem {
  /** Original filename */
  filename: string;
  /** MIME type of the image */
  mimeType: string;
  /** File size in bytes */
  size: number;
  /** Processing status */
  status: 'pending' | 'processing' | 'done' | 'error';
  /** Extracted text (only when status === 'done') */
  text?: string;
  /** Character count (only when status === 'done') */
  charCount?: number;
  /** Error message (only when status === 'error') */
  error?: string;
  /** Internal: original index in the files array (used for duplicate-safe matching) */
  _idx?: number;
}

export interface OCRBatchResult {
  /** All items with their final statuses */
  items: OCRBatchItem[];
  /** Summary counts */
  summary: {
    total: number;
    succeeded: number;
    failed: number;
    empty: number;
  };
  /** ISO timestamp of when the batch completed */
  completedAt: string;
}

// ─── Constants ───

/** Maximum image size in bytes (20MB) before we show a warning */
const SIZE_WARN_THRESHOLD = 20 * 1024 * 1024;

// ─── Single Image OCR ───

/**
 * Extract text from a single image.
 *
 * Validates the file type before processing.
 * Returns a clean result — "No text found" is a valid outcome, not an error.
 *
 * @param file - The image File or Blob to process
 * @returns OCRResult with extracted text
 * @throws If the file is not an image type
 */
export async function extractTextFromImage(file: File | Blob): Promise<OCRResult> {
  // Validate file type
  if (file instanceof File && !file.type.startsWith('image/')) {
    throw new Error(
      `Unsupported file type: "${file.type || 'unknown'}". Only images are supported for OCR.`,
    );
  }

  // Optional size warning
  if (file.size > SIZE_WARN_THRESHOLD) {
    console.warn(
      `[ocrService] Large image (${(file.size / (1024 * 1024)).toFixed(1)}MB) — may take longer to process.`,
    );
  }

  const text = await imgToText(file);
  const trimmed = (text || '').trim();

  return {
    text: trimmed,
    charCount: trimmed.length,
    hasText: trimmed.length > 0,
  };
}

// ─── Batch OCR ───

/**
 * Process multiple images in parallel using Promise.allSettled, with
 * incremental per-file progress tracking.
 * One failure never blocks or drops results from others.
 *
 * @param files - Array of image File objects (matched by index, not by name
 *                — handles duplicate filenames correctly)
 * @param onProgress - Optional callback fired after each file completes
 * @returns OCRBatchResult with per-file statuses and summary
 */
export async function batchExtractText(
  files: File[],
  onProgress?: (completed: number, total: number) => void,
): Promise<OCRBatchResult> {
  // Validate all files upfront — reject non-images early
  const validated: OCRBatchItem[] = files.map((f, idx) => ({
    filename: f.name,
    mimeType: f.type,
    size: f.size,
    _idx: idx,
    status: f.type.startsWith('image/') ? ('pending' as const) : ('error' as const),
    error: f.type.startsWith('image/')
      ? undefined
      : `"${f.name}" is not an image (${f.type || 'unknown type'}). Only images are supported.`,
  }));

  // Track completed count for incremental progress
  let completed = validated.filter((v) => v.status === 'done' || v.status === 'error').length;
  onProgress?.(completed, validated.length);

  // Process valid images in parallel — each sub-promise calls onProgress when done
  const promises = validated
    .filter((item) => item.status === 'pending')
    .map(async (item) => {
      const file = files[item._idx!];
      if (!file) {
        item.status = 'error';
        item.error = 'File reference not found';
        completed++;
        onProgress?.(completed, validated.length);
        return;
      }

      item.status = 'processing';
      try {
        const result = await extractTextFromImage(file);
        item.status = 'done';
        item.text = result.text;
        item.charCount = result.charCount;
      } catch (err: any) {
        item.status = 'error';
        item.error = err?.message || 'Unknown OCR error';
      }

      completed++;
      onProgress?.(completed, validated.length);
    });

  await Promise.allSettled(promises);

  // Build summary
  const succeeded = validated.filter((v) => v.status === 'done');
  const empty = succeeded.filter((v) => !v.charCount || v.charCount === 0);
  const failed = validated.filter((v) => v.status === 'error');

  // Strip internal _idx from output items before returning
  const cleanItems = validated.map(({ _idx, ...rest }) => rest);
  return {
    items: cleanItems,
    summary: {
      total: validated.length,
      succeeded: succeeded.length,
      failed: failed.length,
      empty: empty.length,
    },
    completedAt: new Date().toISOString(),
  };
}

// ─── Save Results to Puter FS ───

/**
 * Save OCR batch results to app-scoped Puter FS storage.
 * No permission dialogs — uses `RetraiUploads/` app-scoped path.
 *
 * @param sessionId - Current chat session ID for scoped storage
 * @param results - The batch results to save
 * @returns The Puter FS path where results were saved
 */
export async function saveOCRResults(
  sessionId: string,
  results: OCRBatchResult,
): Promise<string> {
  const p = getPuter();
  const timestamp = Date.now();
  const dir = `${APP_STORAGE_ROOT}/${sessionId}/ocr-results`;
  const filePath = `${dir}/${timestamp}.json`;

  // Ensure directory exists
  await p.fs.mkdir(dir, { createMissingParents: true }).catch(() => {});

  // Build a rich save payload with both machine-readable data and human-readable summary
  const payload = {
    version: 1,
    completedAt: results.completedAt,
    summary: results.summary,
    items: results.items.map(({ _idx, ...item }) => ({
      filename: item.filename,
      type: item.mimeType,
      size: item.size,
      status: item.status,
      text: item.text || null,
      charCount: item.charCount || 0,
      error: item.error || null,
    })),
    // Human-readable summary for easy preview
    _preview: buildHumanReadableSummary(results),
  };

  await p.fs.write(filePath, JSON.stringify(payload, null, 2));
  return filePath;
}

/**
 * Build a human-readable text summary from batch results.
 * Useful for AI consumption and file preview.
 */
export function buildHumanReadableSummary(results: OCRBatchResult): string {
  const lines: string[] = [];
  lines.push(`OCR Batch Results — ${results.completedAt}`);
  lines.push('');
  lines.push(
    `Processed ${results.summary.total} image(s): ` +
      `${results.summary.succeeded} succeeded, ` +
      `${results.summary.failed} failed, ` +
      `${results.summary.empty} had no detectable text.`,
  );
  lines.push('');

  for (const item of results.items) {
    if (item.status === 'error') {
      lines.push(`✖ ${item.filename} — ERROR: ${item.error}`);
    } else if (item.status === 'done') {
      if (item.text) {
        lines.push(`✓ ${item.filename} — ${item.charCount} chars`);
        // Show first 200 chars as preview
        const preview = item.text.slice(0, 200).replace(/\n/g, ' ');
        lines.push(`  "${preview}${item.text.length > 200 ? '…' : ''}"`);
      } else {
        lines.push(`○ ${item.filename} — No text found`);
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}
