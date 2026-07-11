/**
 * builtin/notebookTools.ts — Jupyter-like Notebook Tools
 *
 * AI-callable tools for creating and editing Jupyter-style notebooks.
 * Each notebook is a sequence of code/markdown cells that execute in
 * the persistent REPL context — variables survive across cells.
 *
 * Tools:
 *   notebook_create       — Create a new notebook
 *   notebook_add_cell     — Add a cell (code or markdown) to a notebook
 *   notebook_edit_cell    — Edit an existing cell's content / type / language
 *   notebook_delete_cell  — Remove a cell from a notebook
 *   notebook_run_cell     — Execute a single code cell
 *   notebook_run_all      — Execute all code cells in order
 *   notebook_show         — Display the notebook's current state
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import {
  createNotebook,
  getNotebook,
  addCell,
  editCell,
  deleteCell,
  runCell,
  runAllCells,
  formatNotebook,
  getNotebookSummary,
} from '@/services/notebookService';
import type { ReplLanguage } from '@/types';

// ─── Notebook Create Tool ───

type NotebookCreateInput = {
  title: string;
};

type NotebookCreateOutput = {
  id: string;
  title: string;
  cellCount: number;
};

const NOTEBOOK_CREATE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Title for the new notebook (e.g., "Data Analysis", "API Testing").',
    },
  },
  required: ['title'],
};

export class NotebookCreateTool extends RetraiTool<NotebookCreateInput, NotebookCreateOutput> {
  readonly name = 'notebook_create';
  readonly description =
    'Create a new Jupyter-style notebook. A notebook is an ordered list of code cells and markdown cells. ' +
    'Use notebook_add_cell to add cells, then notebook_run_cell to execute them. ' +
    'All cells share the same persistent REPL context — variables survive across cells.';
  readonly schema = NOTEBOOK_CREATE_SCHEMA;
  readonly category = 'execution';

  async execute(
    input: NotebookCreateInput,
    context: ToolContext,
  ): Promise<ToolResult<NotebookCreateOutput>> {
    const startTime = performance.now();

    const notebook = createNotebook(input.title || 'Untitled Notebook', context.sessionId);

    return {
      success: true,
      output: `Created notebook: "${notebook.title}" (ID: ${notebook.id}). Use notebook_add_cell to add cells.`,
      data: {
        id: notebook.id,
        title: notebook.title,
        cellCount: 0,
      },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}

// ─── Notebook Add Cell Tool ───

type NotebookAddCellInput = {
  notebook_id: string;
  type: 'code' | 'markdown';
  content: string;
  language?: string;
  index?: number;
};

type NotebookAddCellOutput = {
  cellId: string;
  notebookId: string;
  type: 'code' | 'markdown';
  language: string;
  cellNumber: number;
};

const NOTEBOOK_ADD_CELL_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    notebook_id: {
      type: 'string',
      description: 'The notebook ID returned by notebook_create.',
    },
    type: {
      type: 'string',
      description: 'Cell type: "code" for executable code, "markdown" for documentation/notes.',
      enum: ['code', 'markdown'],
    },
    content: {
      type: 'string',
      description: 'The cell content. For code cells: executable code. For markdown cells: markdown text.',
    },
    language: {
      type: 'string',
      description: 'Programming language for code cells: "javascript", "js", "python", or "py". Default: "python". Ignored for markdown cells.',
      enum: ['javascript', 'js', 'python', 'py'],
    },
    index: {
      type: 'number',
      description: 'Optional position to insert the cell (0-based). Default: appends to the end.',
    },
  },
  required: ['notebook_id', 'type', 'content'],
};

export class NotebookAddCellTool extends RetraiTool<NotebookAddCellInput, NotebookAddCellOutput> {
  readonly name = 'notebook_add_cell';
  readonly description =
    'Add a code or markdown cell to a notebook. Code cells execute in the persistent REPL (variables survive between cells). ' +
    'Markdown cells are for documentation/notes. Specify language for code cells (default: python).';
  readonly schema = NOTEBOOK_ADD_CELL_SCHEMA;
  readonly category = 'execution';

  async execute(
    input: NotebookAddCellInput,
    _context: ToolContext,
  ): Promise<ToolResult<NotebookAddCellOutput>> {
    const startTime = performance.now();

    const language: ReplLanguage = input.language
      ? (input.language.toLowerCase() as ReplLanguage)
      : 'python';

    const cell = addCell(
      input.notebook_id,
      input.type,
      input.content,
      language,
      input.index,
    );

    if (!cell) {
      return {
        success: false,
        output: `Notebook "${input.notebook_id}" not found. Use notebook_create first.`,
        error: 'Notebook not found',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const notebook = getNotebook(input.notebook_id);
    const cellNumber = notebook ? notebook.cells.length : 0;

    return {
      success: true,
      output: `Added cell #${cellNumber} (${input.type}) to notebook. Cell ID: ${cell.id}.${
        input.type === 'code'
          ? ` Language: ${language}. Use notebook_run_cell to execute it.`
          : ''
      }`,
      data: {
        cellId: cell.id,
        notebookId: input.notebook_id,
        type: input.type,
        language,
        cellNumber,
      },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}

// ─── Notebook Edit Cell Tool ───

type NotebookEditCellInput = {
  notebook_id: string;
  cell_id: string;
  content?: string;
  type?: 'code' | 'markdown';
  language?: string;
};

type NotebookEditCellOutput = {
  cellId: string;
  notebookId: string;
};

const NOTEBOOK_EDIT_CELL_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    notebook_id: {
      type: 'string',
      description: 'The notebook ID.',
    },
    cell_id: {
      type: 'string',
      description: 'The cell ID to edit (returned by notebook_add_cell).',
    },
    content: {
      type: 'string',
      description: 'New content for the cell.',
    },
    type: {
      type: 'string',
      description: 'Change cell type: "code" or "markdown".',
      enum: ['code', 'markdown'],
    },
    language: {
      type: 'string',
      description: 'Change the programming language: "javascript", "js", "python", or "py".',
      enum: ['javascript', 'js', 'python', 'py'],
    },
  },
  required: ['notebook_id', 'cell_id'],
};

export class NotebookEditCellTool extends RetraiTool<NotebookEditCellInput, NotebookEditCellOutput> {
  readonly name = 'notebook_edit_cell';
  readonly description =
    'Edit an existing cell\'s content, type (code/markdown), or language. Use this to update cell code without deleting and re-adding. ' +
    'The cell\'s output is reset when content changes.';
  readonly schema = NOTEBOOK_EDIT_CELL_SCHEMA;
  readonly category = 'execution';

  async execute(
    input: NotebookEditCellInput,
    _context: ToolContext,
  ): Promise<ToolResult<NotebookEditCellOutput>> {
    const startTime = performance.now();

    const updates: Record<string, unknown> = {};
    if (input.content !== undefined) updates.content = input.content;
    if (input.type !== undefined) updates.type = input.type;
    if (input.language !== undefined) updates.language = input.language.toLowerCase();

    const cell = editCell(input.notebook_id, input.cell_id, updates as any);

    if (!cell) {
      return {
        success: false,
        output: 'Cell or notebook not found. Check notebook_id and cell_id.',
        error: 'Cell not found',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    return {
      success: true,
      output: `Cell ${input.cell_id} updated successfully.`,
      data: {
        cellId: input.cell_id,
        notebookId: input.notebook_id,
      },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}

// ─── Notebook Delete Cell Tool ───

type NotebookDeleteCellInput = {
  notebook_id: string;
  cell_id: string;
};

type NotebookDeleteCellOutput = {
  cellCount: number;
};

const NOTEBOOK_DELETE_CELL_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    notebook_id: {
      type: 'string',
      description: 'The notebook ID.',
    },
    cell_id: {
      type: 'string',
      description: 'The cell ID to delete.',
    },
  },
  required: ['notebook_id', 'cell_id'],
};

export class NotebookDeleteCellTool extends RetraiTool<NotebookDeleteCellInput, NotebookDeleteCellOutput> {
  readonly name = 'notebook_delete_cell';
  readonly description = 'Remove a cell from a notebook. The cell is permanently deleted. Use notebook_show to see remaining cells.';
  readonly schema = NOTEBOOK_DELETE_CELL_SCHEMA;
  readonly category = 'execution';

  async execute(
    input: NotebookDeleteCellInput,
    _context: ToolContext,
  ): Promise<ToolResult<NotebookDeleteCellOutput>> {
    const startTime = performance.now();

    const deleted = deleteCell(input.notebook_id, input.cell_id);

    if (!deleted) {
      return {
        success: false,
        output: 'Cell or notebook not found.',
        error: 'Cell not found',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const notebook = getNotebook(input.notebook_id);
    const cellCount = notebook ? notebook.cells.length : 0;

    return {
      success: true,
      output: `Cell deleted. Notebook now has ${cellCount} cell(s).`,
      data: { cellCount },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}

// ─── Notebook Run Cell Tool ───

type NotebookRunCellInput = {
  notebook_id: string;
  cell_id: string;
};

type NotebookRunCellOutput = {
  success: boolean;
  output: string;
  error?: string;
  durationMs: number;
};

const NOTEBOOK_RUN_CELL_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    notebook_id: {
      type: 'string',
      description: 'The notebook ID.',
    },
    cell_id: {
      type: 'string',
      description: 'The cell ID to execute.',
    },
  },
  required: ['notebook_id', 'cell_id'],
};

export class NotebookRunCellTool extends RetraiTool<NotebookRunCellInput, NotebookRunCellOutput> {
  readonly name = 'notebook_run_cell';
  readonly description =
    'Execute a single code cell in the notebook. The cell runs in the persistent REPL context, so ' +
    'variables defined in previous cells are available. Markdown cells are skipped. ' +
    'Results are stored in the cell and visible via notebook_show.';
  readonly schema = NOTEBOOK_RUN_CELL_SCHEMA;
  readonly category = 'execution';

  async execute(
    input: NotebookRunCellInput,
    context: ToolContext,
  ): Promise<ToolResult<NotebookRunCellOutput>> {
    const startTime = performance.now();

    // Check for abort
    if (context.signal?.aborted) {
      return {
        success: false,
        output: '',
        error: 'Execution cancelled.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const cell = await runCell(input.notebook_id, input.cell_id);

      if (!cell) {
        return {
          success: false,
          output: '',
          error: 'Cell or notebook not found.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const output = cell.output || (cell.status === 'completed' ? '(no output)' : '');
      const error = cell.error;

      return {
        success: cell.status === 'completed',
        output: output || '',
        data: {
          success: cell.status === 'completed',
          output: output || '',
          error,
          durationMs: cell.durationMs || 0,
        },
        error,
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: 'Cell execution failed: ' + (err?.message || String(err)),
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ─── Notebook Run All Tool ───

type NotebookRunAllInput = {
  notebook_id: string;
};

type NotebookRunAllOutput = {
  success: number;
  failed: number;
  total: number;
};

const NOTEBOOK_RUN_ALL_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    notebook_id: {
      type: 'string',
      description: 'The notebook ID.',
    },
  },
  required: ['notebook_id'],
};

export class NotebookRunAllTool extends RetraiTool<NotebookRunAllInput, NotebookRunAllOutput> {
  readonly name = 'notebook_run_all';
  readonly description =
    'Execute all code cells in a notebook in order, from top to bottom. ' +
    'Each cell runs in the persistent REPL context, so variables defined early are available in later cells. ' +
    'Returns a summary of how many cells succeeded and failed.';
  readonly schema = NOTEBOOK_RUN_ALL_SCHEMA;
  readonly category = 'execution';

  async execute(
    input: NotebookRunAllInput,
    _context: ToolContext,
  ): Promise<ToolResult<NotebookRunAllOutput>> {
    const startTime = performance.now();

    try {
      const result = await runAllCells(input.notebook_id);
      const summary = getNotebookSummary(input.notebook_id);

      return {
        success: result.failed === 0,
        output: `${summary}\nExecuted ${result.total} cell(s): ${result.success} succeeded, ${result.failed} failed.`,
        data: result,
        error: result.failed > 0 ? `${result.failed} cell(s) failed` : undefined,
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: 'Batch execution failed: ' + (err?.message || String(err)),
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ─── Notebook Show Tool ───

type NotebookShowInput = {
  notebook_id: string;
};

type NotebookShowOutput = {
  title: string;
  cellCount: number;
  content: string;
};

const NOTEBOOK_SHOW_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    notebook_id: {
      type: 'string',
      description: 'The notebook ID to display.',
    },
  },
  required: ['notebook_id'],
};

export class NotebookShowTool extends RetraiTool<NotebookShowInput, NotebookShowOutput> {
  readonly name = 'notebook_show';
  readonly description =
    'Display the full content of a notebook including all cells with their status, output, and errors. ' +
    'Use this after running cells to see results. Shows execution counts and timing.';
  readonly schema = NOTEBOOK_SHOW_SCHEMA;
  readonly category = 'execution';

  async execute(
    input: NotebookShowInput,
    _context: ToolContext,
  ): Promise<ToolResult<NotebookShowOutput>> {
    const startTime = performance.now();

    const notebook = getNotebook(input.notebook_id);
    if (!notebook) {
      return {
        success: false,
        output: '',
        error: `Notebook "${input.notebook_id}" not found. Use notebook_create to create one first.`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const formatted = formatNotebook(input.notebook_id);
    const summary = getNotebookSummary(input.notebook_id);

    return {
      success: true,
      output: formatted,
      data: {
        title: notebook.title,
        cellCount: notebook.cells.length,
        content: formatted,
      },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}
