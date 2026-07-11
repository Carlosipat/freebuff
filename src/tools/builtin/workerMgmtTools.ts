/**
 * builtin/workerMgmtTools.ts — Puter Worker Management Tools
 *
 * AI-callable tools for managing Puter Workers:
 *   workers_list    — List all deployed workers
 *   workers_get     — Get worker metadata by name
 *   workers_delete  — Delete a deployed worker
 *
 * Workers are serverless HTTP endpoints deployed on Puter's edge infrastructure.
 * For worker execution (calling worker endpoints), use worker_exec tool.
 * For worker deployment with source code, use file_write + hosting or Puter.js directly.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { listWorkers, getWorker, deleteWorker, deployWorker, type WorkerInfo } from '@/services/workerService';
import { getPuter } from '@/services/puter';

// ════════════════════════════════════════════════════════════════════════════
//  WorkersCreateTool — puter.workers.create()
// ════════════════════════════════════════════════════════════════════════════

const WORKERS_CREATE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    name: {
      type: 'string',
      description: 'The name for the worker. Must be unique across your workers. Use lowercase letters, numbers, and hyphens.',
    },
    source_code: {
      type: 'string',
      description: 'The JavaScript source code for the worker. The code runs on Puter\'s edge infrastructure. Use the router pattern: router.get(\"/path\", (req, res) => { ... }). Provide the COMPLETE source code as a string.',
    },
  },
  required: ['name', 'source_code'],
};

export class WorkersCreateTool extends RetraiTool {
  readonly name = 'workers_create';
  readonly description =
    'Create (deploy) a new Puter Worker from JavaScript source code. ' +
    'Workers are serverless HTTP endpoints that run on Puter\'s edge infrastructure. ' +
    'The source code uses a router pattern: router.get(\"/path\", (req, res) => { ... }). ' +
    'The worker source is saved to Puter FS and auto-deployed. ' +
    'Returns the worker\'s name, public URL, and source file path. ' +
    'Use workers_list to see all deployed workers, or worker_exec to call endpoints. ' +
    'This tool requires user confirmation before executing.';
  readonly schema = WORKERS_CREATE_SCHEMA;
  readonly category = 'workers';
  readonly requiresConfirmation = true;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();
    const name = String(input.name || '').trim();
    const sourceCode = String(input.source_code || '').trim();

    if (!name) {
      return {
        success: false,
        output: '',
        error: 'name is required — the unique name for the worker.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!sourceCode) {
      return {
        success: false,
        output: '',
        error: 'source_code is required — the JavaScript source code for the worker.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const puter = getPuter();
      if (typeof puter.workers?.create !== 'function') {
        return {
          success: false,
          output: '',
          error: 'puter.workers.create() is not available. Puter Workers may not be supported in this environment.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const worker = await deployWorker(name, sourceCode);

      return {
        success: true,
        output: [
          `Worker "${name}" deployed successfully!`,
          `  URL:    ${worker.url}`,
          `  Source: ${worker.sourcePath}`,
          '',
          'Use worker_exec to call endpoints on this worker.',
        ].join('\n'),
        data: { workerName: name, url: worker.url, sourcePath: worker.sourcePath },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to create worker "${name}": ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  WorkersListTool — puter.workers.list()
// ════════════════════════════════════════════════════════════════════════════

const WORKERS_LIST_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class WorkersListTool extends RetraiTool {
  readonly name = 'workers_list';
  readonly description =
    'List all deployed Puter Workers for the current user. ' +
    'Returns worker names, public URLs, source file paths, and creation dates. ' +
    'Use this to see what workers are deployed, find a worker URL for worker_exec, ' +
    'or get the exact name for workers_get or workers_delete.';
  readonly schema = WORKERS_LIST_SCHEMA;
  readonly category = 'workers';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const puter = getPuter();
      if (typeof puter.workers?.list !== 'function') {
        return {
          success: false,
          output: '',
          error: 'puter.workers.list() is not available. Puter Workers may not be supported in this environment.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const workers = await listWorkers();

      if (workers.length === 0) {
        return {
          success: true,
          output: 'No workers deployed. Create one by writing a JavaScript file and deploying it with file_write + streaming or use the workers hosting workflow.',
          data: { workers: [], count: 0 },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const lines = workers.map((w: WorkerInfo, i: number) => {
        const createdStr = w.createdAt
          ? ` — created ${new Date(w.createdAt).toLocaleDateString()}`
          : '';
        return `${i + 1}. ${w.name}${createdStr}\n   URL: ${w.url}\n   Source: ${w.sourcePath}`;
      });

      return {
        success: true,
        output: [
          `Workers (${workers.length} total):`,
          '',
          ...lines,
          '',
          'Use worker_exec to call a worker endpoint, or workers_get for details.',
        ].join('\n'),
        data: { workers, count: workers.length },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to list workers: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  WorkersGetTool — puter.workers.get()
// ════════════════════════════════════════════════════════════════════════════

const WORKERS_GET_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    name: {
      type: 'string',
      description: 'The name of the worker to get details for. Use workers_list to find available worker names.',
    },
  },
  required: ['name'],
};

export class WorkersGetTool extends RetraiTool {
  readonly name = 'workers_get';
  readonly description =
    'Get metadata and details for a specific Puter Worker by name. ' +
    'Returns the worker name, public URL, source file path in Puter FS, ' +
    'and creation date. Use this to verify a worker is deployed, find its URL ' +
    'for worker_exec, or check its source file path for updates.';
  readonly schema = WORKERS_GET_SCHEMA;
  readonly category = 'workers';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();
    const name = String(input.name || '').trim();

    if (!name) {
      return {
        success: false,
        output: '',
        error: 'name is required — the name of the worker to look up.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const puter = getPuter();
      if (typeof puter.workers?.get !== 'function') {
        return {
          success: false,
          output: '',
          error: 'puter.workers.get() is not available.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const worker = await getWorker(name);

      if (!worker) {
        return {
          success: true,
          output: `Worker "${name}" not found. Use workers_list to see all deployed workers.`,
          data: { worker: null, found: false },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const createdStr = worker.createdAt
        ? `  Created:  ${new Date(worker.createdAt).toLocaleString()}`
        : '';

      return {
        success: true,
        output: [
          `Worker: ${worker.name}`,
          `  URL:      ${worker.url}`,
          `  Source:   ${worker.sourcePath}`,
          createdStr,
          '',
          'Use worker_exec to call endpoints on this worker.',
        ].filter(Boolean).join('\n'),
        data: { worker, found: true },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to get worker "${name}": ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  WorkersDeleteTool — puter.workers.delete()
// ════════════════════════════════════════════════════════════════════════════

const WORKERS_DELETE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    name: {
      type: 'string',
      description: 'The name of the worker to delete. Use workers_list to find available workers.',
    },
  },
  required: ['name'],
};

export class WorkersDeleteTool extends RetraiTool {
  readonly name = 'workers_delete';
  readonly description =
    'Delete a deployed Puter Worker permanently. ' +
    'This removes the worker endpoint and its deployment. The source file in Puter FS may still exist. ' +
    'This action CANNOT be undone. ' +
    'Use workers_list first to confirm the exact worker name. ' +
    'This tool requires user confirmation before executing.';
  readonly schema = WORKERS_DELETE_SCHEMA;
  readonly category = 'workers';
  readonly requiresConfirmation = true;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();
    const name = String(input.name || '').trim();

    if (!name) {
      return {
        success: false,
        output: '',
        error: 'name is required — the name of the worker to delete.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const puter = getPuter();
      if (typeof puter.workers?.delete !== 'function') {
        return {
          success: false,
          output: '',
          error: 'puter.workers.delete() is not available.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const deleted = await deleteWorker(name);

      if (!deleted) {
        return {
          success: true,
          output: `Worker "${name}" was not found or could not be deleted. Check the name with workers_list.`,
          data: { workerName: name, deleted: false },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      return {
        success: true,
        output: `Worker "${name}" has been deleted. The worker endpoint is no longer available.`,
        data: { workerName: name, deleted: true },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to delete worker "${name}": ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
