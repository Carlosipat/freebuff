/**
 * snapshotService.ts — File Version Snapshots & Worktree Management
 *
 * Provides git-like version control for files on Puter's virtual filesystem.
 * Snapshots are stored under `.retrai/snapshots/` in the user's Puter drive.
 *
 * Features:
 * - Auto-snapshot files before edits when in worktree mode
 * - Named commits with messages and AI attribution
 * - File history browsing
 * - Diffs between versions
 */

import type { FileSnapshot, WorktreeEntry, GitCommit } from '@/types';
import { getUid } from './authService';
import { generateId } from '@/utils/helpers';
import { diffText, formatDiffSummary } from '@/utils/diff';
import { fsReadText, fsWrite, fsExists, fsMkdir, fsReaddir } from './storageService';

// ─── Module State ───

/** Whether worktree mode is active */
let _worktreeMode = false;

/** Files currently tracked in the worktree */
let _worktreeFiles = new Map<string, WorktreeEntry>();

/** Snapshots taken during this session (in-memory cache) */
let _sessionSnapshots: FileSnapshot[] = [];

/** Commits made during this session */
let _sessionCommits: GitCommit[] = [];

// ─── Snapshot Index ───
/**
 * For persisted snapshot lookup without iterating directories.
 * Maps filePath -> array of snapshot IDs.
 * Stored in .retrai/snapshots/index.json
 */

const SNAPSHOT_DIR = '.retrai/snapshots';
const SNAPSHOT_INDEX_PATH = SNAPSHOT_DIR + '/index.json';
const COMMIT_DIR = '.retrai/commits';

// ─── Worktree Mode ───

export function isWorktreeMode(): boolean {
  return _worktreeMode;
}

export function setWorktreeMode(active: boolean): void {
  _worktreeMode = active;
  if (!active) {
    _worktreeFiles.clear();
  }
}

// ─── Worktree File Tracking ───

/**
 * Add files to the worktree. Returns the list of tracked files.
 */
export async function addToWorktree(filePaths: string[]): Promise<WorktreeEntry[]> {
  const now = Date.now();
  const added: WorktreeEntry[] = [];

  for (const fp of filePaths) {
    if (!_worktreeFiles.has(fp)) {
      const entry: WorktreeEntry = {
        filePath: fp,
        addedAt: now,
        pendingChanges: 0,
        modified: false,
      };
      _worktreeFiles.set(fp, entry);
      added.push(entry);
    } else {
      added.push(_worktreeFiles.get(fp)!);
    }
  }

  return added;
}

/**
 * Get all files currently tracked in the worktree.
 */
export function getWorktreeFiles(): WorktreeEntry[] {
  return Array.from(_worktreeFiles.values());
}

/**
 * Get a tracked worktree entry by file path.
 */
export function getWorktreeEntry(filePath: string): WorktreeEntry | undefined {
  return _worktreeFiles.get(filePath);
}

/**
 * Check if a file is tracked in the worktree.
 */
export function isTracked(filePath: string): boolean {
  return _worktreeFiles.has(filePath);
}

/**
 * Remove files from the worktree.
 */
export function removeFromWorktree(filePaths: string[]): void {
  for (const fp of filePaths) {
    _worktreeFiles.delete(fp);
  }
}

// ─── Session-level tracking (for in-memory pending changes) ───

export function markFileModified(filePath: string): void {
  const entry = _worktreeFiles.get(filePath);
  if (entry) {
    entry.modified = true;
    entry.pendingChanges++;
  }
}

export function clearModifiedFlag(filePath: string): void {
  const entry = _worktreeFiles.get(filePath);
  if (entry) {
    entry.modified = false;
    entry.pendingChanges = 0;
  }
}

// ─── Snapshot Storage ───

function snapshotFsPath(uid: string, snapshotId: string): string {
  return SNAPSHOT_DIR + '/' + snapshotId.slice(0, 2) + '/' + snapshotId + '.json';
}

function commitFsPath(uid: string, commitId: string): string {
  return COMMIT_DIR + '/' + commitId + '.json';
}

/**
 * Save a file snapshot to Puter FS.
 * Returns the snapshot ID.
 */
export async function saveSnapshot(
  filePath: string,
  content: string,
  author: string,
  message?: string,
  sessionId?: string,
): Promise<FileSnapshot> {
  const uid = getUid();
  if (!uid) throw new Error('Must be signed in to save snapshots');

  const snapshot: FileSnapshot = {
    id: generateId(),
    filePath,
    content,
    timestamp: Date.now(),
    author,
    message,
    sessionId,
  };

  _sessionSnapshots.push(snapshot);

  // Persist to Puter FS
  try {
    const fsPath = snapshotFsPath(uid, snapshot.id);
    const dir = SNAPSHOT_DIR + '/' + snapshot.id.slice(0, 2);
    await fsMkdir(dir, { recursive: true });
    await fsWrite(fsPath, JSON.stringify(snapshot));
    // Update the index for lookup
    await indexSnapshot(snapshot);
  } catch (err) {
    console.warn('[snapshotService] Failed to persist snapshot:', err);
  }

  return snapshot;
}

/**
 * Save a named commit (a collection of snapshots).
 */
export async function saveCommit(
  message: string,
  author: string,
  snapshots: FileSnapshot[],
): Promise<GitCommit> {
  const uid = getUid();
  if (!uid) throw new Error('Must be signed in to save commits');

  const commit: GitCommit = {
    id: generateId(),
    message,
    timestamp: Date.now(),
    author,
    snapshots,
    files: snapshots.map(s => s.filePath),
  };

  _sessionCommits.push(commit);

  // Persist to Puter FS
  try {
    const fsPath = commitFsPath(uid, commit.id);
    const dir = COMMIT_DIR;
    await fsMkdir(dir, { recursive: true });
    await fsWrite(fsPath, JSON.stringify(commit));
  } catch (err) {
    console.warn('[snapshotService] Failed to persist commit:', err);
  }

  return commit;
}

/**
 * Load snapshots for a specific file from Puter FS using the snapshot index.
 */
export async function loadSnapshotsForFile(filePath: string): Promise<FileSnapshot[]> {
  const uid = getUid();

  // Always include in-memory session snapshots
  const snapshots: FileSnapshot[] = [..._sessionSnapshots.filter(s => s.filePath === filePath)];

  if (!uid) return snapshots;

  // Load persisted snapshots from the index
  try {
    const index = await loadSnapshotIndex();
    const ids = index[filePath];
    if (ids && ids.length > 0) {
      const seenIds = new Set(snapshots.map(s => s.id));
      for (const id of ids) {
        if (!seenIds.has(id)) {
          const shard = id.slice(0, 2);
          const fsPath = SNAPSHOT_DIR + '/' + shard + '/' + id + '.json';
          try {
            const content = await fsReadText(fsPath);
            const parsed = JSON.parse(content) as FileSnapshot;
            if (parsed.filePath === filePath) {
              snapshots.push(parsed);
            }
          } catch { /* skip corrupt or missing files */ }
        }
      }
    }
  } catch (err) {
    console.debug('[snapshotService] No persisted snapshots for file:', filePath);
  }

  return snapshots.sort((a, b) => a.timestamp - b.timestamp);
}

/**
 * Load the snapshot index file.
 */
async function loadSnapshotIndex(): Promise<Record<string, string[]>> {
  const uid = getUid();
  if (!uid) return {};
  try {
    const content = await fsReadText(SNAPSHOT_INDEX_PATH);
    return JSON.parse(content) as Record<string, string[]>;
  } catch {
    return {};
  }
}

/**
 * Save the snapshot index file.
 */
async function saveSnapshotIndex(index: Record<string, string[]>): Promise<void> {
  const uid = getUid();
  if (!uid) return;
  try {
    await fsMkdir(SNAPSHOT_DIR, { recursive: true });
    await fsWrite(SNAPSHOT_INDEX_PATH, JSON.stringify(index));
  } catch (err) {
    console.warn('[snapshotService] Failed to save snapshot index:', err);
  }
}

/**
 * Add a snapshot to the index.
 */
async function indexSnapshot(snapshot: FileSnapshot): Promise<void> {
  const index = await loadSnapshotIndex();
  const filePath = snapshot.filePath;
  if (!index[filePath]) {
    index[filePath] = [];
  }
  if (!index[filePath].includes(snapshot.id)) {
    index[filePath].push(snapshot.id);
  }
  await saveSnapshotIndex(index);
}

/**
 * Load all commits from Puter FS.
 */
export async function loadCommits(): Promise<GitCommit[]> {
  const uid = getUid();
  if (!uid) return [..._sessionCommits];

  const commits: GitCommit[] = [];

  try {
    const files = await fsReaddir(COMMIT_DIR);
    if (Array.isArray(files)) {
      for (const f of files) {
        const name = typeof f === 'string' ? f : f.name;
        if (name.endsWith('.json')) {
          try {
            const content = await fsReadText(COMMIT_DIR + '/' + name);
            const parsed = JSON.parse(content) as GitCommit;
            commits.push(parsed);
          } catch { /* skip corrupt files */ }
        }
      }
    }
  } catch (err) {
    console.debug('[snapshotService] No commits directory found');
  }

  // Merge with session commits
  const seenIds = new Set(commits.map(c => c.id));
  for (const c of _sessionCommits) {
    if (!seenIds.has(c.id)) {
      commits.push(c);
    }
  }

  return commits.sort((a, b) => b.timestamp - a.timestamp);
}

// ─── Diff Utilities ───

/**
 * Generate a diff between the last snapshot of a file and the current content.
 * If no snapshot exists, returns a diff showing all content as added.
 */
export function diffWithLastSnapshot(
  filePath: string,
  currentContent: string,
): { diff: string; additions: number; deletions: number; hasChanges: boolean } {
  const snapshots = _sessionSnapshots.filter(s => s.filePath === filePath);
  if (snapshots.length === 0) {
    return {
      diff: '(file has no previous snapshot — showing initial state)',
      additions: 0,
      deletions: 0,
      hasChanges: true,
    };
  }

  const lastSnapshot = snapshots[snapshots.length - 1];
  const result = diffText(lastSnapshot.content, currentContent);

  return {
    diff: formatDiffSummary(result, filePath),
    additions: result.additions,
    deletions: result.deletions,
    hasChanges: !result.unchanged,
  };
}

/**
 * Generate a diff between two specific snapshots.
 */
export function diffSnapshots(
  snapshotA: FileSnapshot,
  snapshotB: FileSnapshot,
): { diff: string; additions: number; deletions: number } {
  const result = diffText(snapshotA.content, snapshotB.content);
  return {
    diff: formatDiffSummary(result, snapshotB.filePath),
    additions: result.additions,
    deletions: result.deletions,
  };
}

/**
 * Get the content from the last snapshot of a file.
 * Returns the last snapshot, or null if none exist.
 */
export function getLastSnapshot(filePath: string): FileSnapshot | null {
  const snapshots = _sessionSnapshots.filter(s => s.filePath === filePath);
  return snapshots.length > 0 ? snapshots[snapshots.length - 1] : null;
}

/**
 * Get all session snapshots (in-memory only).
 */
export function getSessionSnapshots(): FileSnapshot[] {
  return [..._sessionSnapshots];
}

/**
 * Get all session commits (in-memory only).
 */
export function getSessionCommits(): GitCommit[] {
  return [..._sessionCommits];
}

/**
 * Format worktree status as a human-readable string.
 */
export function formatWorktreeStatus(): string {
  const entries = getWorktreeFiles();
  if (entries.length === 0) {
    return 'Worktree is empty. No files are being tracked.';
  }

  const lines = [
    'Worktree Status:',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '',
  ];

  for (const entry of entries) {
    const status = entry.modified ? '📝 MODIFIED' : '✅ UNCHANGED';
    const changes = entry.pendingChanges > 0 ? ` (${entry.pendingChanges} pending change(s))` : '';
    lines.push(`  ${status}  ${entry.filePath}${changes}`);
  }

  lines.push('', `  ${entries.length} file(s) in worktree`);
  return lines.join('\n');
}

/**
 * Reset all in-memory state (for session cleanup).
 */
export function resetSession(): void {
  _worktreeMode = false;
  _worktreeFiles.clear();
  _sessionSnapshots = [];
  _sessionCommits = [];
}
