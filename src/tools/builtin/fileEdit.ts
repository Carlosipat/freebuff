/**
 * builtin/fileEdit.ts — Diff-Based File Edit Tool
 *
 * Provides precise surgical edits to files — insert, replace, and delete
 * at exact locations — with a generated unified diff preview.
 *
 * Operations:
 *   str_replace — Find an exact string match and replace it with new text.
 *                 Fails if the string is not found or appears multiple times.
 *   insert      — Insert text at a specific line number (before or after).
 *   delete      — Delete a range of lines by line number.
 *
 * Preview mode (dryRun=true):
 *   Generates and returns the diff WITHOUT writing to disk.
 *   Use this first to verify the change, then call again with dryRun=false (or omit).
 *
 * Unlike FileWriteTool (full overwrite), this tool:
 * - Makes minimal, targeted changes
 * - Returns a structured diff preview showing exactly what changed
 * - Validates preconditions (e.g., exact string uniqueness)
 * - Supports dry-run mode to preview before applying
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { fsReadText, fsWrite, fsExists, fsMkdir } from '@/services/storageService';
import { diffText, formatDiffSummary } from '@/utils/diff';
import { sanitizePath, getDirPath, MAX_EDIT_SIZE, formatSize } from '@/utils/fsHelpers';
import { isWorktreeMode, isTracked, saveSnapshot, markFileModified, getWorktreeFiles } from '@/services/snapshotService';

// ─── Input & Output Types ───

export type FileEditOperation = 'str_replace' | 'insert' | 'delete';

export type FileEditInput = {
  /** Path to the file, relative to the Puter drive root */
  path: string;
  /** The edit operation to perform */
  operation: FileEditOperation;
  // str_replace fields
  /** (str_replace) The exact string to find and replace */
  oldString?: string;
  /** (str_replace/insert) The replacement/insertion text */
  newString?: string;
  // insert fields
  /** (insert) Line number to insert at (1-indexed) */
  insertLine?: number;
  /** (insert) Whether to insert before or after the line */
  insertPosition?: 'before' | 'after';
  // delete fields
  /** (delete) Start line (1-indexed, inclusive) */
  startLine?: number;
  /** (delete) End line (1-indexed, inclusive) */
  endLine?: number;
  /** If true, preview the diff without writing to disk */
  dryRun?: boolean;
};

export type FileEditOutput = {
  /** The path of the edited file */
  path: string;
  /** The operation performed */
  operation: FileEditOperation;
  /** Unified diff string showing the change */
  diff: string;
  /** Number of additions */
  additions: number;
  /** Number of deletions */
  deletions: number;
  /** Number of characters in the final file */
  finalSize: number;
  /** Whether the file existed before the edit */
  existed: boolean;
  /** Whether this was a dry run (preview only) */
  wasDryRun: boolean;
  /** Stats about the edit */
  stats: {
    oldSize: number;
    newSize: number;
    oldLines: number;
    newLines: number;
    hunks: number;
  };
};

// ─── Edit operations ───

interface EditResult {
  newContent: string;
  diff: string;
  additions: number;
  deletions: number;
  stats: {
    oldSize: number;
    newSize: number;
    oldLines: number;
    newLines: number;
    hunks: number;
  };
}

function applyStrReplace(
  content: string,
  path: string,
  oldString: string,
  newString: string,
): EditResult {
  const oldContent = content;

  // Check if the old string exists
  if (!content.includes(oldString)) {
    throw new EditError(
      `String not found in "${path}".\n` +
      `The exact text:\n\`\`\`\n${oldString.slice(0, 200)}${oldString.length > 200 ? '\n...[truncated]' : ''}\n\`\`\`\n` +
      `was not found in the file. Check for:\n` +
      `  - Whitespace differences (tabs vs spaces, trailing spaces)\n` +
      `  - The file may have been modified since it was last read\n` +
      `  - The string may be split across multiple lines differently than expected`,
    );
  }

  // Check for multiple occurrences
  const firstIndex = content.indexOf(oldString);
  const secondIndex = content.indexOf(oldString, firstIndex + 1);

  if (secondIndex !== -1) {
    // String appears multiple times — count them and surface context
    let count = 0;
    const positions: number[] = [];
    let idx = -1;
    while ((idx = content.indexOf(oldString, idx + 1)) !== -1) {
      count++;
      positions.push(idx);
    }

    const contextLines = positions.map((pos, i) => {
      const before = content.slice(Math.max(0, pos - 40), pos);
      const after = content.slice(pos + oldString.length, pos + oldString.length + 40);
      return `  Occurrence ${i + 1}: ...${before}[MATCH]${after}...`;
    }).join('\n');

    throw new EditError(
      `String found ${count} times in "${path}". Use more context to uniquely identify the target.\n\n` +
      `Match locations:\n${contextLines}\n\n` +
      `Tip: Include more surrounding lines (before and after) to make the match unique.`,
    );
  }

  // Apply the replacement
  const newContent = content.replace(oldString, newString);

  // Generate diff
  const diffResult = diffText(oldContent, newContent);
  const diffString = formatDiffSummary(diffResult, path);

  return {
    newContent,
    diff: diffString,
    additions: diffResult.additions,
    deletions: diffResult.deletions,
    stats: {
      oldSize: oldContent.length,
      newSize: newContent.length,
      oldLines: oldContent.split('\n').length,
      newLines: newContent.split('\n').length,
      hunks: diffResult.hunks.length,
    },
  };
}

function applyInsert(
  content: string,
  path: string,
  insertLine: number,
  newString: string,
  position: 'before' | 'after',
): EditResult {
  const oldContent = content;
  const lines = content.split('\n');

  // Validate line number (1-indexed)
  if (insertLine < 1 || insertLine > lines.length + 1) {
    throw new EditError(
      `Line ${insertLine} is out of range. The file "${path}" has ${lines.length} line(s) ` +
      `(valid range: 1-${lines.length}).`,
    );
  }

  // Determine the insertion point
  const insertIndex = position === 'before' ? insertLine - 1 : insertLine;

  // Apply the insert
  lines.splice(insertIndex, 0, newString);
  const newContent = lines.join('\n');

  // Generate diff
  const diffResult = diffText(oldContent, newContent);
  const diffString = formatDiffSummary(diffResult, path);

  return {
    newContent,
    diff: diffString,
    additions: diffResult.additions,
    deletions: diffResult.deletions,
    stats: {
      oldSize: oldContent.length,
      newSize: newContent.length,
      oldLines: oldContent.split('\n').length,
      newLines: newContent.split('\n').length,
      hunks: diffResult.hunks.length,
    },
  };
}

function applyDelete(
  content: string,
  path: string,
  startLine: number,
  endLine: number,
): EditResult {
  const oldContent = content;
  const lines = content.split('\n');

  // Validate line range
  if (startLine < 1) {
    throw new EditError(`startLine must be >= 1, got ${startLine}.`);
  }
  if (endLine > lines.length) {
    throw new EditError(
      `endLine ${endLine} exceeds file length. The file "${path}" has ${lines.length} line(s).`,
    );
  }
  if (startLine > endLine) {
    throw new EditError(
      `startLine (${startLine}) must be <= endLine (${endLine}).`,
    );
  }

  // Apply the delete
  lines.splice(startLine - 1, endLine - startLine + 1);
  const newContent = lines.join('\n');

  // Generate diff
  const diffResult = diffText(oldContent, newContent);
  const diffString = formatDiffSummary(diffResult, path);

  return {
    newContent,
    diff: diffString,
    additions: diffResult.additions,
    deletions: diffResult.deletions,
    stats: {
      oldSize: oldContent.length,
      newSize: newContent.length,
      oldLines: oldContent.split('\n').length,
      newLines: newContent.split('\n').length,
      hunks: diffResult.hunks.length,
    },
  };
}

// ─── Custom Error ───

class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditError';
  }
}

// ─── Schema ───

const FILE_EDIT_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: 'Path to the file relative to your Puter drive root (e.g., "myproject/src/index.ts").',
    },
    operation: {
      type: 'string',
      description: 'The edit operation: "str_replace" (replace exact text), "insert" (insert at a line), or "delete" (delete lines).',
      enum: ['str_replace', 'insert', 'delete'],
    },
    oldString: {
      type: 'string',
      description: '(str_replace) The EXACT text to find and replace. Must match character-for-character including whitespace. Include surrounding context lines for uniqueness.',
    },
    newString: {
      type: 'string',
      description: '(str_replace) The replacement text; OR (insert) the text to insert.',
    },
    insertLine: {
      type: 'string',
      description: '(insert) Line number to insert at (1-indexed).',
    },
    insertPosition: {
      type: 'string',
      description: '(insert) Insert "before" or "after" the target line. Default: "before".',
      enum: ['before', 'after'],
    },
    startLine: {
      type: 'string',
      description: '(delete) Start line number (1-indexed, inclusive).',
    },
    endLine: {
      type: 'string',
      description: '(delete) End line number (1-indexed, inclusive).',
    },
    dryRun: {
      type: 'string',
      description: 'If "true", preview the diff without writing to disk. Use this to verify the change before applying.',
    },
  },
  required: ['path', 'operation'],
};

// ─── Tool ───

export class FileEditTool extends RetraiTool<FileEditInput, FileEditOutput> {
  readonly name = 'file_edit';
  readonly description =
    'Make precise surgical edits to files: insert, replace, or delete text at exact locations. ' +
    'Returns a unified diff preview showing exactly what changed. ' +
    'Use dryRun=true to preview without applying. ' +
    'Unlike file_write (which overwrites the entire file), this tool makes minimal targeted changes. ' +
    'Use "str_replace" to find and replace exact text (safest — include surrounding context for uniqueness). ' +
    'Use "insert" to add text at a specific line. Use "delete" to remove a range of lines.';
  readonly schema = FILE_EDIT_SCHEMA;
  readonly category = 'filesystem';
  readonly requiresConfirmation = true;

  async execute(
    input: FileEditInput,
    _context: ToolContext,
  ): Promise<ToolResult<FileEditOutput>> {
    const startTime = performance.now();

    // ── Validate path ──
    const sanitized = sanitizePath(input.path);
    if (!sanitized.valid) {
      return {
        success: false,
        output: '',
        error: sanitized.error,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const filePath = sanitized.path;

    // ── Validate operation ──
    if (!['str_replace', 'insert', 'delete'].includes(input.operation)) {
      return {
        success: false,
        output: '',
        error: `Invalid operation: "${input.operation}". Must be "str_replace", "insert", or "delete".`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // ── Parse dryRun ──
    const isDryRun = input.dryRun === true || String(input.dryRun).toLowerCase() === 'true';

    try {
      // ── Read current file ──
      const existed = await fsExists(filePath);
      let oldContent = '';

      if (existed) {
        oldContent = await fsReadText(filePath);

        if (oldContent.length > MAX_EDIT_SIZE) {
          return {
            success: false,
            output: '',
            error: `File "${filePath}" is ${oldContent.length} characters (${formatSize(oldContent.length)}), which exceeds the maximum edit size of ${formatSize(MAX_EDIT_SIZE)}. Use file_write for large files.`,
            durationMs: Math.round(performance.now() - startTime),
          };
        }
      } else if (input.operation === 'delete') {
        return {
          success: false,
          output: '',
          error: `Cannot delete from a file that doesn't exist: "${filePath}".`,
          durationMs: Math.round(performance.now() - startTime),
        };
      } else if (input.operation === 'str_replace') {
        return {
          success: false,
          output: '',
          error: `File not found: "${filePath}". Use file_write to create it first, or use insert to add content to a new file.`,
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // ── Apply the edit operation ──
      let editResult: EditResult;

      switch (input.operation) {
        case 'str_replace': {
          if (!input.oldString) {
            return {
              success: false,
              output: '',
              error: 'str_replace requires "oldString" (the exact text to find and replace).',
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          if (input.newString === undefined || input.newString === null) {
            return {
              success: false,
              output: '',
              error: 'str_replace requires "newString" (the replacement text). Use an empty string to delete the matched text.',
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          editResult = applyStrReplace(oldContent, filePath, input.oldString, input.newString);
          break;
        }

        case 'insert': {
          const insertLine = parseInt(String(input.insertLine), 10);
          if (isNaN(insertLine) || insertLine < 1) {
            return {
              success: false,
              output: '',
              error: `insert requires a valid "insertLine" (positive integer, 1-indexed). Got: "${input.insertLine}".`,
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          if (input.newString === undefined || input.newString === null) {
            return {
              success: false,
              output: '',
              error: 'insert requires "newString" (the text to insert).',
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          const position = input.insertPosition === 'after' ? 'after' : 'before';
          editResult = applyInsert(oldContent, filePath, insertLine, input.newString, position);
          break;
        }

        case 'delete': {
          const startLine = parseInt(String(input.startLine), 10);
          const endLine = parseInt(String(input.endLine), 10);
          if (isNaN(startLine) || isNaN(endLine)) {
            return {
              success: false,
              output: '',
              error: `delete requires valid "startLine" and "endLine" (positive integers). Got: start=${input.startLine}, end=${input.endLine}.`,
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          editResult = applyDelete(oldContent, filePath, startLine, endLine);
          break;
        }

        default:
          return {
            success: false,
            output: '',
            error: `Unknown operation: "${input.operation}".`,
            durationMs: Math.round(performance.now() - startTime),
          };
      }

      // ── Auto-snapshot if in worktree mode (before writing, after computing diff) ──
      if (!isDryRun && isWorktreeMode()) {
        // Only snapshot if the file is tracked (or if tracking all edited files)
        const tracked = isTracked(filePath) || getWorktreeFiles().length === 0;
        if (tracked) {
          // Save the OLD content as a snapshot before overwriting
          if (existed) {
            await saveSnapshot(filePath, oldContent, 'ai', 'auto-snapshot before edit').catch((err) => console.warn('[snapshot] Auto-snapshot failed:', err));
          }
          markFileModified(filePath);
        }
      }

      // ── Write the modified file (skip if dry run) ──
      if (!isDryRun) {
        const dirPath = getDirPath(filePath);
        if (dirPath !== '.') {
          await fsMkdir(dirPath, { recursive: true }).catch(() => { });
        }

        await fsWrite(filePath, editResult.newContent);
      }

      const durationMs = Math.round(performance.now() - startTime);

      // Build output
      const action = isDryRun ? 'previewed' : (existed ? 'edited' : 'created');
      const outputLines = [
        `File ${action}: "${filePath}"`,
        `Operation: ${input.operation}${isDryRun ? ' (DRY RUN — not written)' : ''}`,
        `Size: ${editResult.stats.oldSize} → ${editResult.stats.newSize} chars (${formatSize(editResult.stats.oldSize)} → ${formatSize(editResult.stats.newSize)})`,
        `Lines: ${editResult.stats.oldLines} → ${editResult.stats.newLines}`,
        `Changes: +${editResult.additions} -${editResult.deletions} in ${editResult.stats.hunks} hunk(s)`,
        '',
        editResult.diff,
      ];

      if (isDryRun) {
        outputLines.push('', '── This was a dry run. Call again without dryRun to apply. ──');
      }

      return {
        success: true,
        output: outputLines.join('\n'),
        data: {
          path: filePath,
          operation: input.operation,
          diff: editResult.diff,
          additions: editResult.additions,
          deletions: editResult.deletions,
          finalSize: editResult.stats.newSize,
          existed,
          wasDryRun: isDryRun,
          stats: editResult.stats,
        },
        durationMs,
      };
    } catch (err: any) {
      if (err instanceof EditError) {
        return {
          success: false,
          output: '',
          error: err.message,
          durationMs: Math.round(performance.now() - startTime),
        };
      }
      return {
        success: false,
        output: '',
        error: `Failed to edit "${filePath}": ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
