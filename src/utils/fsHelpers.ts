/**
 * fsHelpers.ts — Shared filesystem helper functions
 *
 * Extracted from fileTools.ts for reuse across file-related tools.
 * Provides path sanitization, size formatting, and other FS utilities.
 */

// ─── Constants ───

export const MAX_READ_SIZE = 500_000; // 500KB max read
export const MAX_WRITE_SIZE = 1_000_000; // 1MB max write per file
export const MAX_EDIT_SIZE = 500_000; // 500KB max for edited file

// ─── Path Sanitization ───

export type SanitizedPath =
  | { valid: true; path: string }
  | { valid: false; error: string };

/**
 * Sanitize a file path:
 * - Reject path traversal (containing '..')
 * - Reject absolute paths (starting with '/')
 * - Normalize forward slashes
 * - Trim whitespace
 */
export function sanitizePath(path: string): SanitizedPath {
  const trimmed = path.trim();
  if (!trimmed) {
    return { valid: false, error: 'Path cannot be empty' };
  }

  // Normalize to forward slashes
  const normalized = trimmed.replace(/\\\\/g, '/');

  // Reject absolute paths
  if (normalized.startsWith('/')) {
    return { valid: false, error: 'Absolute paths are not supported. Use a relative path (e.g., "myproject/file.txt").' };
  }

  // Prevent path traversal
  const parts = normalized.split('/');
  for (const part of parts) {
    if (part === '..') {
      return { valid: false, error: 'Path traversal (..) is not allowed. Use paths within your Puter drive.' };
    }
  }

  return { valid: true, path: normalized };
}

// ─── Path Utilities ───

/**
 * Get the parent directory of a file path.
 */
export function getDirPath(filePath: string): string {
  const parts = filePath.split('/');
  parts.pop();
  return parts.join('/') || '.';
}

/**
 * Get the file name from a path.
 */
export function getFileName(filePath: string): string {
  const parts = filePath.split('/');
  return parts[parts.length - 1] || filePath;
}

/**
 * Get the file extension from a path.
 */
export function getFileExtension(filePath: string): string {
  const name = getFileName(filePath);
  const idx = name.lastIndexOf('.');
  return idx === -1 ? '' : name.slice(idx + 1).toLowerCase();
}

// ─── Size Formatting ───

/**
 * Format bytes to a human-readable string (e.g., "1.5 KB", "3.2 MB").
 */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

/**
 * Format a line count summary.
 */
export function formatLineCount(lines: number): string {
  if (lines === 0) return 'empty';
  return `${lines} line${lines === 1 ? '' : 's'}`;
}
