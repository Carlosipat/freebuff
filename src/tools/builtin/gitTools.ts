/**
 * builtin/gitTools.ts — Git / Worktree Integration Tools
 *
 * AI-callable tools that provide git-like version awareness for files
 * on Puter's virtual filesystem.
 *
 * Tools:
 *   enter_worktree   — Start tracking files for version snapshots
 *   exit_worktree    — Stop worktree mode
 *   git_status       — Show modified files and pending changes
 *   git_diff         — Show diff between current content and last snapshot
 *   git_commit       — Create a named snapshot with a commit message
 *   git_log          — Show version history for tracked files
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import {
  isWorktreeMode,
  setWorktreeMode,
  addToWorktree,
  getWorktreeFiles,
  getWorktreeEntry,
  isTracked,
  removeFromWorktree,
  saveSnapshot,
  saveCommit,
  loadSnapshotsForFile,
  loadCommits,
  diffWithLastSnapshot,
  formatWorktreeStatus,
  getLastSnapshot,
  clearModifiedFlag,
} from '@/services/snapshotService';
import { fsReadText, fsExists } from '@/services/storageService';
import type { FileSnapshot } from '@/types';
import { sanitizePath } from '@/utils/fsHelpers';

// ─── Enter Worktree Tool ───

type EnterWorktreeInput = {
  files?: string;
};

const ENTER_WORKTREE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    files: {
      type: 'string',
      description: 'Optional. Comma-separated list of file paths to track (e.g., "src/index.ts, src/utils/helpers.ts"). If omitted, all file edits will be tracked.',
    },
  },
};

export class EnterWorktreeTool extends RetraiTool<EnterWorktreeInput, { filesTracked: number }> {
  readonly name = 'enter_worktree';
  readonly description =
    'Enter worktree mode. When active, the system automatically saves version snapshots of files before they are edited. ' +
    'Use this when starting a coding session to track changes, view diffs, and create named commits. ' +
    'Optionally specify which files to track (e.g., files="src/index.ts, src/app.ts"). If omitted, all edited files are tracked.';
  readonly schema = ENTER_WORKTREE_SCHEMA;
  readonly category = 'version-control';

  async execute(
    input: EnterWorktreeInput,
    _context: ToolContext,
  ): Promise<ToolResult<{ filesTracked: number }>> {
    const startTime = performance.now();

    if (isWorktreeMode()) {
      return {
        success: true,
        output: 'Already in worktree mode. Files are being tracked for version snapshots.',
        data: { filesTracked: getWorktreeFiles().length },
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    setWorktreeMode(true);

    const files = input.files
      ? input.files.split(',').map(f => f.trim()).filter(Boolean)
      : [];

    if (files.length > 0) {
      const sanitizedFiles: string[] = [];
      for (const f of files) {
        const result = sanitizePath(f);
        if (result.valid) sanitizedFiles.push(result.path);
      }
      await addToWorktree(sanitizedFiles);
    }

    const fileCount = getWorktreeFiles().length;
    const lines = [
      '✅ Entered worktree mode.',
    ];
    if (files.length > 0) {
      lines.push(`Tracking ${files.length} file(s): ${files.join(', ')}`);
    } else {
      lines.push('Tracking all file edits automatically.');
    }
    lines.push('Use git_status to see pending changes, git_diff to preview diffs, and git_commit to save snapshots.');

    return {
      success: true,
      output: lines.join('\n'),
      data: { filesTracked: fileCount },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}

// ─── Exit Worktree Tool ───

type ExitWorktreeInput = {
  commitMessage?: string;
};

const EXIT_WORKTREE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    commitMessage: {
      type: 'string',
      description: 'Optional. Save all pending changes as a final commit before exiting (e.g., "Finished refactoring auth module").',
    },
  },
};

export class ExitWorktreeTool extends RetraiTool<ExitWorktreeInput, { snapshotsSaved: number }> {
  readonly name = 'exit_worktree';
  readonly description =
    'Exit worktree mode. Optionally create a final commit with all pending changes before exiting. ' +
    'After exiting, file edits are no longer automatically snapshotted.';
  readonly schema = EXIT_WORKTREE_SCHEMA;
  readonly category = 'version-control';

  async execute(
    input: ExitWorktreeInput,
    context: ToolContext,
  ): Promise<ToolResult<{ snapshotsSaved: number }>> {
    const startTime = performance.now();

    if (!isWorktreeMode()) {
      return {
        success: false,
        output: '',
        error: 'Not in worktree mode. Use enter_worktree first.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    let snapshotsSaved = 0;

    // If a commit message is provided, save all pending changes as a commit
    if (input.commitMessage && getWorktreeFiles().length > 0) {
      const modifiedFiles = getWorktreeFiles().filter(f => f.modified);

      if (modifiedFiles.length > 0) {
        const snapshots: FileSnapshot[] = [];
        const author = context.userId || 'ai';

        for (const entry of modifiedFiles) {
          try {
            if (await fsExists(entry.filePath)) {
              const content = await fsReadText(entry.filePath);
              const snapshot = await saveSnapshot(
                entry.filePath,
                content,
                author,
                input.commitMessage,
                context.sessionId,
              );
              snapshots.push(snapshot);
              snapshotsSaved++;
            }
          } catch (err) {
            console.warn('[gitTools] Failed to snapshot file on exit:', entry.filePath, err);
          }
        }

        if (snapshots.length > 0) {
          await saveCommit(input.commitMessage, author, snapshots);
        }
      }
    }

    setWorktreeMode(false);

    const lines = [
      '🚪 Exited worktree mode.',
    ];
    if (snapshotsSaved > 0) {
      lines.push(`Saved ${snapshotsSaved} snapshot(s) and created commit: "${input.commitMessage}".`);
    } else {
      lines.push('No pending changes to commit.');
    }

    return {
      success: true,
      output: lines.join('\n'),
      data: { snapshotsSaved },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}

// ─── Git Status Tool ───

type GitStatusInput = Record<string, never>;

const GIT_STATUS_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
};

export class GitStatusTool extends RetraiTool<GitStatusInput, { files: string }> {
  readonly name = 'git_status';
  readonly description =
    'Show the current worktree status — which files are tracked, which have pending changes, ' +
    'and how many changes are pending. Works only when in worktree mode.';
  readonly schema = GIT_STATUS_SCHEMA;
  readonly category = 'version-control';

  async execute(
    _input: GitStatusInput,
    _context: ToolContext,
  ): Promise<ToolResult<{ files: string }>> {
    const startTime = performance.now();

    if (!isWorktreeMode()) {
      return {
        success: false,
        output: '',
        error: 'Not in worktree mode. Use enter_worktree first to start tracking files.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const status = formatWorktreeStatus();

    return {
      success: true,
      output: status,
      data: { files: status },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}

// ─── Git Diff Tool ───

type GitDiffInput = {
  file?: string;
};

const GIT_DIFF_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    file: {
      type: 'string',
      description: 'Optional file path to show diff for. If omitted, shows diffs for all modified files.',
    },
  },
};

export class GitDiffTool extends RetraiTool<GitDiffInput, { diffs: string }> {
  readonly name = 'git_diff';
  readonly description =
    'Show a unified diff of current changes compared to the last saved snapshot. ' +
    'Optionally specify a single file to see its diff. ' +
    'Works only when in worktree mode.';
  readonly schema = GIT_DIFF_SCHEMA;
  readonly category = 'version-control';

  async execute(
    input: GitDiffInput,
    _context: ToolContext,
  ): Promise<ToolResult<{ diffs: string }>> {
    const startTime = performance.now();

    if (!isWorktreeMode()) {
      return {
        success: false,
        output: '',
        error: 'Not in worktree mode. Use enter_worktree first to start tracking files.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const files = input.file
      ? [input.file]
      : getWorktreeFiles().filter(f => f.modified).map(f => f.filePath);

    if (files.length === 0) {
      return {
        success: true,
        output: 'No modified files to diff.',
        data: { diffs: '' },
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const diffParts: string[] = [];

    for (const filePath of files) {
      try {
        if (await fsExists(filePath)) {
          const currentContent = await fsReadText(filePath);
          const result = diffWithLastSnapshot(filePath, currentContent);
          diffParts.push(result.diff);
        } else {
          diffParts.push(`File not found: ${filePath}`);
        }
      } catch (err) {
        diffParts.push(`Failed to read ${filePath}: ${err}`);
      }
    }

    const output = diffParts.join('\n\n');

    return {
      success: true,
      output: output || '(no changes detected)',
      data: { diffs: output },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}

// ─── Git Commit Tool ───

type GitCommitInput = {
  message: string;
  files?: string;
};

const GIT_COMMIT_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    message: {
      type: 'string',
      description: 'A brief description of the changes (required). Example: "Refactored authentication flow and added error handling".',
    },
    files: {
      type: 'string',
      description: 'Optional. Comma-separated file paths to include. If omitted, all modified files are committed.',
    },
  },
  required: ['message'],
};

export class GitCommitTool extends RetraiTool<GitCommitInput, { snapshotsCount: number; commitId: string }> {
  readonly name = 'git_commit';
  readonly description =
    'Save a named snapshot of current file changes. ' +
    'Creates a version checkpoint you can review with git_log or revert to. ' +
    'Each commit includes a message describing the changes and the AI attribution. ' +
    'Works only when in worktree mode.';
  readonly schema = GIT_COMMIT_SCHEMA;
  readonly category = 'version-control';

  async execute(
    input: GitCommitInput,
    context: ToolContext,
  ): Promise<ToolResult<{ snapshotsCount: number; commitId: string }>> {
    const startTime = performance.now();

    if (!isWorktreeMode()) {
      return {
        success: false,
        output: '',
        error: 'Not in worktree mode. Use enter_worktree first to start tracking files.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!input.message?.trim()) {
      return {
        success: false,
        output: '',
        error: 'A commit message is required. Describe what changes were made.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Determine which files to snapshot
    let filesToSnapshot = input.files
      ? input.files.split(',').map(f => f.trim()).filter(Boolean)
      : getWorktreeFiles().filter(f => f.modified).map(f => f.filePath);

    if (filesToSnapshot.length === 0) {
      return {
        success: true,
        output: 'No modified files to commit. Use file_edit or file_write to make changes first.',
        data: { snapshotsCount: 0, commitId: '' },
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const author = context.userId || 'ai';
    const snapshots: FileSnapshot[] = [];

    for (const fp of filesToSnapshot) {
      try {
        if (await fsExists(fp)) {
          const content = await fsReadText(fp);
          const snapshot = await saveSnapshot(fp, content, author, input.message, context.sessionId);
          snapshots.push(snapshot);
          // Clear modified flag since we just snapshotted
          clearModifiedFlag(fp);
        } else {
          console.warn('[gitTools] File not found for commit:', fp);
        }
      } catch (err) {
        console.warn('[gitTools] Failed to snapshot file for commit:', fp, err);
      }
    }

    if (snapshots.length === 0) {
      return {
        success: false,
        output: '',
        error: 'No files could be snapshotted. Ensure the files exist and are readable.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const commit = await saveCommit(input.message, author, snapshots);

    const lines = [
      `✅ Committed: "${input.message}"`,
      `   ${snapshots.length} file(s) snapshotted`,
      `   Commit: ${commit.id}`,
      `   Author: ${author}`,
      '',
      'Use git_log to see commit history, git_diff to review changes.',
    ];

    return {
      success: true,
      output: lines.join('\n'),
      data: { snapshotsCount: snapshots.length, commitId: commit.id },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}

// ─── Git Log Tool ───

type GitLogInput = {
  file?: string;
  limit?: string;
};

const GIT_LOG_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    file: {
      type: 'string',
      description: 'Optional file path to show history for. If omitted, shows all commits and snapshots.',
    },
    limit: {
      type: 'string',
      description: 'Maximum number of entries to show (default: 10).',
    },
  },
};

export class GitLogTool extends RetraiTool<GitLogInput, { history: string }> {
  readonly name = 'git_log';
  readonly description =
    'Show version history for one or all tracked files. ' +
    'Displays a timeline of snapshots and commits with timestamps, authors, and messages. ' +
    'Optionally filter to a specific file to see only its history. ' +
    'Works with or without worktree mode active.';
  readonly schema = GIT_LOG_SCHEMA;
  readonly category = 'version-control';

  async execute(
    input: GitLogInput,
    _context: ToolContext,
  ): Promise<ToolResult<{ history: string }>> {
    const startTime = performance.now();

    const limit = parseInt(input.limit || '10', 10) || 10;

    // Load persisted commits
    const commits = await loadCommits();
    const lines: string[] = [];

    if (input.file) {
      // Show history for a specific file
      const sanitized = sanitizePath(input.file);
      if (!sanitized.valid) {
        return {
          success: false,
          output: '',
          error: sanitized.error,
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const snapshots = await loadSnapshotsForFile(sanitized.path);
      if (snapshots.length === 0) {
        return {
          success: true,
          output: 'No version history found for ' + sanitized.path,
          data: { history: '' },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      lines.push('📋 File History: ' + sanitized.path);
      lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      lines.push('');

      const recentSnapshots = snapshots.slice(-limit);
      for (const snap of recentSnapshots) {
        const date = new Date(snap.timestamp).toLocaleString();
        lines.push(`  [${snap.id.slice(0, 8)}] ${date}`);
        lines.push(`  Author: ${snap.author}${snap.message ? ` — "${snap.message}"` : ''}`);
        lines.push('');
      }

      lines.push(`  ${snapshots.length} snapshot(s) total`);
    } else {
      // Show all commits
      if (commits.length === 0) {
        return {
          success: true,
          output: 'No commits found. Use git_commit to create version checkpoints.',
          data: { history: '' },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      lines.push('📋 Commit History');
      lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      lines.push('');

      const recentCommits = commits.slice(0, limit);
      for (const commit of recentCommits) {
        const date = new Date(commit.timestamp).toLocaleString();
        lines.push(`  Commit: ${commit.id}`);
        lines.push(`  Date:   ${date}`);
        lines.push(`  Author: ${commit.author}`);
        lines.push(`  Message: "${commit.message}"`);
        lines.push(`  Files:  ${commit.files.length} file(s) — ${commit.files.join(', ')}`);
        lines.push('');
      }

      if (commits.length > limit) {
        lines.push(`  ... and ${commits.length - limit} more commit(s)`);
      }
      lines.push(`  ${commits.length} commit(s) total`);
    }

    return {
      success: true,
      output: lines.join('\n'),
      data: { history: lines.join('\n') },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}
