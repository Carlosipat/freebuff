/**
 * diff.ts — Lightweight text diff utility
 *
 * Generates unified-format diffs between two text strings.
 * Used by FileEditTool to show a structured diff preview before applying edits.
 *
 * Handles:
 * - Line-by-line diff with context lines
 * - Unified diff format (+/- lines with @@ headers)
 * - Added, removed, and unchanged lines
 * - Empty files and single-line files
 */

// ─── Types ───

export interface DiffLine {
  type: 'add' | 'remove' | 'context';
  text: string;
  oldLineNum?: number;
  newLineNum?: number;
}

export interface DiffHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: DiffLine[];
}

export interface DiffResult {
  hunks: DiffHunk[];
  /** Number of added lines */
  additions: number;
  /** Number of removed lines */
  deletions: number;
  /** Whether the two texts are identical */
  unchanged: boolean;
}

// ─── LCS-based diff implementation ───

/**
 * Compute the longest common subsequence between two arrays of strings.
 * Returns a list of indices in `a` and `b` that form the LCS.
 */
function lcsIndices(a: string[], b: string[]): Array<[number, number]> {
  const m = a.length;
  const n = b.length;
  // Build DP table
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Backtrack to find LCS indices
  const indices: Array<[number, number]> = [];
  let i = m, j = n;
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      indices.unshift([i - 1, j - 1]);
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }

  return indices;
}

// ─── Public API ───

/**
 * Generate a structured diff between two text strings.
 * Returns hunks with line-by-line add/remove/context markers.
 *
 * @param oldText - The original text
 * @param newText - The modified text
 * @param contextLines - Number of context lines around changes (default: 3)
 */
export function diffText(
  oldText: string,
  newText: string,
  contextLines: number = 3,
): DiffResult {
  const oldLines = oldText.split('\n');
  const newLines = newText.split('\n');

  // Handle empty cases
  if (oldLines.length === 1 && oldLines[0] === '') oldLines.pop();
  if (newLines.length === 1 && newLines[0] === '') newLines.pop();

  // Fast path: identical
  if (oldText === newText) {
    return { hunks: [], additions: 0, deletions: 0, unchanged: true };
  }

  // Compute LCS
  const common = lcsIndices(oldLines, newLines);
  // Build operation map
  // -1 = removed, 0 = unchanged, 1 = added
  const oldOps = new Array(oldLines.length).fill(-1);
  const newOps = new Array(newLines.length).fill(1);

  for (const [oi, ni] of common) {
    oldOps[oi] = 0;
    newOps[ni] = 0;
  }

  // Build hunks from operation map
  const hunks: DiffHunk[] = [];
  let i = 0, j = 0;

  while (i < oldLines.length || j < newLines.length) {
    // Skip unchanged regions
    let startI = i, startJ = j;
    while (i < oldLines.length && j < newLines.length && oldOps[i] === 0 && newOps[j] === 0) {
      i++;
      j++;
    }

    if (i === oldLines.length && j === newLines.length) break;

    // We've found a change region. Walk back for context.
    const ctxBefore = Math.min(contextLines, i - startI);
    const hunkOldStart = i - ctxBefore + 1;
    const hunkNewStart = j - ctxBefore + 1;
    const hunkLines: DiffLine[] = [];

    // Context before
    for (let k = i - ctxBefore; k < i; k++) {
      hunkLines.push({ type: 'context', text: oldLines[k], oldLineNum: k + 1, newLineNum: k + 1 });
    }

    // Track changes
    let removedCount = 0;
    let addedCount = 0;

    while (i < oldLines.length || j < newLines.length) {
      const oldOp = i < oldLines.length ? oldOps[i] : 1; // only additions left
      const newOp = j < newLines.length ? newOps[j] : -1; // only removals left

      if (oldOp === 0 && newOp === 0) break; // back to unchanged

      if (oldOp === -1) {
        hunkLines.push({ type: 'remove', text: oldLines[i], oldLineNum: i + 1 });
        i++;
        removedCount++;
      }

      if (newOp === 1) {
        hunkLines.push({ type: 'add', text: newLines[j], newLineNum: j + 1 });
        j++;
        addedCount++;
      }
    }

    // Context after
    const ctxAfter = Math.min(contextLines, oldLines.length - i, newLines.length - j);
    for (let k = 0; k < ctxAfter && i + k < oldLines.length; k++) {
      hunkLines.push({
        type: 'context',
        text: oldLines[i + k],
        oldLineNum: i + k + 1,
        newLineNum: j + k + 1,
      });
    }

    // Move past the context after
    i += ctxAfter;
    j += ctxAfter;

    hunks.push({
      oldStart: hunkOldStart,
      oldLines: removedCount + ctxBefore + ctxAfter,
      newStart: hunkNewStart,
      newLines: addedCount + ctxBefore + ctxAfter,
      lines: hunkLines,
    });
  }

  // Count stats
  let additions = 0, deletions = 0;
  for (const hunk of hunks) {
    for (const line of hunk.lines) {
      if (line.type === 'add') additions++;
      if (line.type === 'remove') deletions++;
    }
  }

  return { hunks, additions, deletions, unchanged: false };
}

/**
 * Format a diff result as a unified-diff string (like `diff -u`).
 */
export function formatUnifiedDiff(
  result: DiffResult,
  oldLabel: string = 'a/file',
  newLabel: string = 'b/file',
): string {
  if (result.unchanged) return '(no changes)';

  const lines: string[] = [];

  for (const hunk of result.hunks) {
    // @@ header
    const oldRange = hunk.oldLines === 1 ? `${hunk.oldStart}` : `${hunk.oldStart},${hunk.oldLines}`;
    const newRange = hunk.newLines === 1 ? `${hunk.newStart}` : `${hunk.newStart},${hunk.newLines}`;
    lines.push(`@@ -${oldRange} +${newRange} @@`);

    for (const line of hunk.lines) {
      switch (line.type) {
        case 'add':
          lines.push(`+${line.text}`);
          break;
        case 'remove':
          lines.push(`-${line.text}`);
          break;
        case 'context':
          lines.push(` ${line.text}`);
          break;
      }
    }
  }

  return lines.join('\n');
}

/**
 * Format a diff as a human-readable summary with line numbers.
 * Example:
 *   ── src/file.ts ──────────────────────────────────────
 *   @@ -10,6 +10,8 @@
 *     unchanged line
 *   - removed line
 *   + added line
 */
export function formatDiffSummary(
  result: DiffResult,
  filename?: string,
): string {
  if (result.unchanged) return '(no changes)';

  const parts: string[] = [];

  if (filename) {
    parts.push(`── ${filename} ─${'─'.repeat(Math.max(1, 60 - filename.length))}`);
  }

  parts.push(formatUnifiedDiff(result));

  // Summary line
  const summaryParts: string[] = [];
  if (result.additions > 0) summaryParts.push(`${result.additions} addition(s)`);
  if (result.deletions > 0) summaryParts.push(`${result.deletions} deletion(s)`);
  if (summaryParts.length > 0) {
    parts.push(`\n📊 ${result.hunks.length} hunk(s), ${summaryParts.join(', ')}`);
  }

  return parts.join('\n');
}
