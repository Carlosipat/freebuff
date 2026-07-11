/**
 * utils/longTextCompressor.ts — Compresses long pasted text for AI readability
 *
 * When a user pastes a large block of text into the input bar, this utility
 * replaces it with a compressed representation that preserves the beginning
 * (context/setup) and end (conclusion/request) while summarizing what was
 * removed. The AI gets enough context to understand the full text without
 * consuming excessive token budget on boilerplate.
 *
 * Threshold: 2,000 characters — anything under this passes through unchanged.
 */

// ─── Constants ───

/**
 * Text shorter than this is passed through without compression.
 * Set high enough to avoid the overhead case where compressed output
 * (head + tail + metadata ≈ 2,100 chars) exceeds a short original input.
 */
const COMPRESS_THRESHOLD = 4_000;

/** Characters to keep from the start of the text */
const HEAD_CHARS = 1_500;

/** Characters to keep from the end of the text */
const TAIL_CHARS = 1_000;

/** Max preview characters shown inline (head + tail + overhead) ~2,700 total, meaningful savings for >4k inputs */
const TARGET_OUTPUT_CHARS = HEAD_CHARS + TAIL_CHARS + 200;

// ─── Helpers ───

/**
 * Estimate token count from character count.
 * Rough heuristic: ~4 chars per token for most languages.
 */
function estimateTokens(chars: number): number {
  return Math.round(chars / 4);
}

/**
 * Count lines in text.
 */
function countLines(text: string): number {
  return text.split('\n').length;
}

/**
 * Count words in text.
 */
function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

// ─── Compression ───

/**
 * Format for the compressed output:
 *
 *   [📄 Long text compressed: 15,432 chars → 2,500 chars]
 *
 *   ### Beginning (first 1,200 chars):
 *   {text start}
 *
 *   [... 12,900 chars compressed — middle section omitted ...]
 *
 *   ### End (last 800 chars):
 *   {text end}
 *
 *   ---
 *   Original: 15,432 chars · 87 lines · 3,858 est. tokens
 */
export interface CompressedTextResult {
  /** The compressed/replacement text to send to the AI */
  compressed: string;
  /** Whether compression was actually applied */
  wasCompressed: boolean;
  /** Original character count */
  originalChars: number;
  /** Original line count */
  originalLines: number;
  /** Original estimated tokens */
  originalTokens: number;
  /** Compressed character count */
  compressedChars: number;
}

/**
 * Compress long pasted text for AI consumption.
 *
 * For text <= 2,000 chars, returns the original text unchanged.
 * For longer text, produces an inline-compressed version that preserves
 * the beginning and end with a clear note about what was omitted.
 *
 * @param text - The raw text from the user's input
 * @returns CompressedTextResult with the compressed text and metadata
 */
export function compressLongText(text: string): CompressedTextResult {
  if (!text || text.length <= COMPRESS_THRESHOLD) {
    return {
      compressed: text,
      wasCompressed: false,
      originalChars: text?.length || 0,
      originalLines: text ? countLines(text) : 0,
      originalTokens: text ? estimateTokens(text.length) : 0,
      compressedChars: text?.length || 0,
    };
  }

  const originalChars = text.length;
  const originalLines = countLines(text);
  const originalTokens = estimateTokens(originalChars);

  // Extract head portion
  const head = text.slice(0, HEAD_CHARS);
  // Extract tail portion
  const tail = text.slice(-TAIL_CHARS);

  // Calculate how many chars were compressed in the middle
  const middleChars = originalChars - HEAD_CHARS - TAIL_CHARS;

  // Build the compressed representation
  const parts: string[] = [];

  parts.push(`[📄 Long text compressed: ${originalChars.toLocaleString()} → ~${TARGET_OUTPUT_CHARS.toLocaleString()} chars]`);
  parts.push('');

  parts.push('### Beginning:');
  parts.push(head);
  parts.push('');

  parts.push(`[... ${middleChars.toLocaleString()} chars compressed — middle section omitted ...]`);
  parts.push('');

  parts.push('### End:');
  parts.push(tail);
  parts.push('');

  parts.push('---');
  parts.push(`Original: ${originalChars.toLocaleString()} chars · ${originalLines.toLocaleString()} lines · ${originalTokens.toLocaleString()} est. tokens`);

  const compressed = parts.join('\n');
  const compressedChars = compressed.length;

  return {
    compressed,
    wasCompressed: true,
    originalChars,
    originalLines,
    originalTokens,
    compressedChars,
  };
}
