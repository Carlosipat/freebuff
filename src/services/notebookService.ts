/**
 * notebookService.ts — Jupyter-like Notebook Cell Management
 *
 * Manages notebooks as ordered lists of cells (code and markdown).
 * Supports adding, editing, deleting, and executing cells.
 * Each notebook session persists in-memory.
 */

import type { Notebook, NotebookCell, ReplLanguage } from '@/types';
import { generateId } from '@/utils/helpers';
import { executeRepl } from './replService';

// ─── Module State ───

/** Active notebooks keyed by notebook ID */
const _notebooks = new Map<string, Notebook>();

/** The currently active notebook ID */
let _activeNotebookId: string | null = null;

// ─── Notebook CRUD ───

/**
 * Create a new notebook.
 */
export function createNotebook(title: string, sessionId?: string): Notebook {
  const notebook: Notebook = {
    id: generateId(),
    title: title || 'Untitled Notebook',
    cells: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    sessionId,
  };

  _notebooks.set(notebook.id, notebook);
  _activeNotebookId = notebook.id;

  return notebook;
}

/**
 * Get a notebook by ID.
 */
export function getNotebook(id: string): Notebook | undefined {
  return _notebooks.get(id);
}

/**
 * Get the currently active notebook.
 */
export function getActiveNotebook(): Notebook | undefined {
  if (_activeNotebookId) return _notebooks.get(_activeNotebookId);
  return undefined;
}

/**
 * Set the active notebook.
 */
export function setActiveNotebook(id: string): void {
  if (_notebooks.has(id)) {
    _activeNotebookId = id;
  }
}

/**
 * Delete a notebook.
 */
export function deleteNotebook(id: string): void {
  _notebooks.delete(id);
  if (_activeNotebookId === id) {
    _activeNotebookId = _notebooks.keys().next().value || null;
  }
}

/**
 * Get all notebooks.
 */
export function getAllNotebooks(): Notebook[] {
  return Array.from(_notebooks.values());
}

// ─── Cell Operations ───

/**
 * Add a cell to a notebook.
 */
export function addCell(
  notebookId: string,
  type: 'code' | 'markdown',
  content: string,
  language: ReplLanguage = 'python',
  index?: number,
): NotebookCell | undefined {
  const notebook = _notebooks.get(notebookId);
  if (!notebook) return undefined;

  const cell: NotebookCell = {
    id: generateId(),
    type,
    content,
    language,
    status: 'idle',
  };

  if (index !== undefined && index >= 0 && index <= notebook.cells.length) {
    notebook.cells.splice(index, 0, cell);
  } else {
    notebook.cells.push(cell);
  }

  notebook.updatedAt = Date.now();
  return cell;
}

/**
 * Edit a cell's content.
 */
export function editCell(
  notebookId: string,
  cellId: string,
  updates: Partial<Pick<NotebookCell, 'content' | 'type' | 'language'>>,
): NotebookCell | undefined {
  const notebook = _notebooks.get(notebookId);
  if (!notebook) return undefined;

  const cell = notebook.cells.find(c => c.id === cellId);
  if (!cell) return undefined;

  if (updates.content !== undefined) cell.content = updates.content;
  if (updates.type !== undefined) cell.type = updates.type;
  if (updates.language !== undefined) cell.language = updates.language;

  // Reset output when content changes
  cell.output = undefined;
  cell.error = undefined;
  cell.status = 'idle';

  notebook.updatedAt = Date.now();
  return { ...cell };
}

/**
 * Delete a cell from a notebook.
 */
export function deleteCell(notebookId: string, cellId: string): boolean {
  const notebook = _notebooks.get(notebookId);
  if (!notebook) return false;

  const idx = notebook.cells.findIndex(c => c.id === cellId);
  if (idx === -1) return false;

  notebook.cells.splice(idx, 1);
  notebook.updatedAt = Date.now();
  return true;
}

/**
 * Move a cell to a new position.
 */
export function moveCell(notebookId: string, cellId: string, newIndex: number): boolean {
  const notebook = _notebooks.get(notebookId);
  if (!notebook) return false;

  const idx = notebook.cells.findIndex(c => c.id === cellId);
  if (idx === -1) return false;

  const [cell] = notebook.cells.splice(idx, 1);
  if (newIndex >= 0 && newIndex <= notebook.cells.length) {
    notebook.cells.splice(newIndex, 0, cell);
  } else {
    notebook.cells.push(cell);
  }

  notebook.updatedAt = Date.now();
  return true;
}

// ─── Cell Execution ───

let _executionCounter = 0;

/**
 * Execute a single code cell in the notebook using the persistent REPL.
 */
export async function runCell(notebookId: string, cellId: string): Promise<NotebookCell | undefined> {
  const notebook = _notebooks.get(notebookId);
  if (!notebook) return undefined;

  const cellIdx = notebook.cells.findIndex(c => c.id === cellId);
  if (cellIdx === -1) return undefined;

  const cell = notebook.cells[cellIdx];
  if (cell.type !== 'code' || !cell.content.trim()) {
    cell.status = 'completed';
    cell.output = '(empty cell — nothing to execute)';
    return { ...cell };
  }

  cell.status = 'running';
  cell.output = '';
  cell.error = undefined;

  try {
    const result = await executeRepl(cell.content, cell.language);
    _executionCounter++;

    cell.status = result.success ? 'completed' : 'error';
    cell.output = result.output;
    cell.error = result.error;
    cell.executionCount = _executionCounter;
    cell.durationMs = result.durationMs;
  } catch (err: any) {
    cell.status = 'error';
    cell.error = err.message || String(err);
  }

  notebook.updatedAt = Date.now();
  return { ...cell };
}

/**
 * Run all code cells in a notebook in order.
 */
export async function runAllCells(notebookId: string): Promise<{ success: number; failed: number; total: number }> {
  const notebook = _notebooks.get(notebookId);
  if (!notebook) return { success: 0, failed: 0, total: 0 };

  let success = 0;
  let failed = 0;

  for (let i = 0; i < notebook.cells.length; i++) {
    const cell = notebook.cells[i];
    if (cell.type === 'code' && cell.content.trim()) {
      await runCell(notebookId, cell.id);
      if (cell.status === 'completed') success++;
      else failed++;
    }
  }

  return { success, failed, total: success + failed };
}

// ─── Formatting ───

/**
 * Format a notebook as a human-readable string for the AI.
 */
export function formatNotebook(notebookId: string): string {
  const notebook = _notebooks.get(notebookId);
  if (!notebook) return 'Notebook not found.';

  const lines: string[] = [];
  lines.push('Notebook: ' + notebook.title);
  lines.push('ID: ' + notebook.id);
  lines.push('Cells: ' + notebook.cells.length);
  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  lines.push('');

  let cellNum = 0;
  for (const cell of notebook.cells) {
    cellNum++;
    const typeLabel = cell.type === 'code' ? '[' + cell.language.toUpperCase() + ']' : '[MD]';
    const statusIcon = cell.status === 'completed' ? '✓' : cell.status === 'error' ? '✖' : cell.status === 'running' ? '▶' : '·';
    const execLabel = cell.executionCount ? '  In [' + cell.executionCount + ']' : '  [ ]';
    const timeLabel = cell.durationMs ? ' (' + cell.durationMs + 'ms)' : '';

    lines.push(statusIcon + ' Cell ' + cellNum + ' ' + typeLabel + execLabel + timeLabel);
    if (cell.content) {
      const preview = cell.content.split('\n').slice(0, 3).join('\n');
      lines.push('   ' + preview.slice(0, 200) + (preview.length > 200 ? '...' : ''));
    }
    if (cell.output) {
      const outPreview = cell.output.split('\n').slice(0, 2).join('\n');
      lines.push('   Output: ' + outPreview.slice(0, 150) + (outPreview.length > 150 ? '...' : ''));
    }
    if (cell.error) {
      lines.push('   Error: ' + cell.error.slice(0, 150));
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Get the notebook summary for the AI tool response.
 */
export function getNotebookSummary(notebookId: string): string {
  const notebook = _notebooks.get(notebookId);
  if (!notebook) return 'Notebook not found.';

  const codeCells = notebook.cells.filter(c => c.type === 'code').length;
  const mdCells = notebook.cells.filter(c => c.type === 'markdown').length;
  const errorCount = notebook.cells.filter(c => c.status === 'error').length;

  let summary = notebook.title + ' — ' + notebook.cells.length + ' cell(s) (' + codeCells + ' code, ' + mdCells + ' markdown)';
  if (errorCount > 0) summary += ', ' + errorCount + ' error(s)';
  return summary;
}

/**
 * Reset all notebooks (for session cleanup).
 */
export function resetNotebooks(): void {
  _notebooks.clear();
  _activeNotebookId = null;
  _executionCounter = 0;
}
