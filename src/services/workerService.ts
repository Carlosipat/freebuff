/**
 * workerService.ts — Puter Workers (puter.workers)
 *
 * Wraps Puter's serverless Worker deployment and invocation APIs.
 * Workers are JavaScript files stored in Puter FS that run on Puter's edge
 * infrastructure. They provide public HTTP endpoints accessible via fetch().
 *
 * Key operations:
 *   create(name, fsPath) → deploy or update a worker from a Puter FS file
 *   get(name)            → get worker metadata (url, sourcePath)
 *   delete(name)         → remove a deployed worker
 *   call(url, ...)       → fetch a worker's public endpoint
 *
 * @see https://docs.puter.com/Workers/
 */

import { getPuter, isPuterReady } from './puter';

export interface WorkerInfo {
  /** Human-readable worker name */
  name: string;
  /** Public URL (e.g., https://my-worker.puter.work) */
  url: string;
  /** Path to the source JS file in Puter FS */
  sourcePath: string;
  /** ISO creation timestamp */
  createdAt?: string;
}

// ─── Worker Deployment ───

/**
 * Deploy (or update) a Puter Worker from a JavaScript source string.
 *
 * 1. Writes the source code to a JS file in the user's Puter FS.
 * 2. Calls puter.workers.create(name, fsPath) to deploy it.
 * 3. Returns the worker's public URL and metadata.
 *
 * To update an existing worker simply call this again with the same name —
 * the source file is overwritten and the worker auto-redeploys.
 *
 * @example
 *   const { url } = await deployWorker('my-api', `
 *     router.get('/hello', () => ({ message: 'Hello from Puter!' }));
 *   `);
 *   const res = await fetch(url + '/hello');
 */
export async function deployWorker(
  name: string,
  sourceCode: string,
): Promise<WorkerInfo> {
  const puter = getPuter();

  // Persist source to a .js file in a well-known workers directory
  const fsPath = `workers/${name}.js`;
  await puter.fs.write(fsPath, sourceCode);

  // Deploy — this call returns { url, source_path, created_at }
  const result = await puter.workers.create(name, fsPath);

  return {
    name,
    url: result.url?.startsWith('http') ? result.url : `https://${result.url}`,
    sourcePath: result.source_path || fsPath,
    createdAt: result.created_at,
  };
}

/**
 * Convenience — deploy a worker from a pre-written file path in Puter FS.
 *
 * @example
 *   const { url } = await deployWorkerFromFile('greeter', 'workers/greeter.js');
 *   console.log('Worker live at:', url);
 */
export async function deployWorkerFromFile(
  name: string,
  fsPath: string,
): Promise<WorkerInfo> {
  const puter = getPuter();
  const result = await puter.workers.create(name, fsPath);

  return {
    name,
    url: result.url?.startsWith('http') ? result.url : `https://${result.url}`,
    sourcePath: result.source_path || fsPath,
    createdAt: result.created_at,
  };
}

// ─── Worker Metadata ───

/**
 * Get metadata for an existing worker by name.
 * Returns the public URL and source file path.
 *
 * The source file path is useful for updating: overwrite the file
 * with puter.fs.write() and the worker auto-redeploys.
 */
export async function getWorker(name: string): Promise<WorkerInfo | null> {
  try {
    const puter = getPuter();
    const result = await puter.workers.get(name);
    if (!result) return null;

    return {
      name,
      url: result.url?.startsWith('http') ? result.url : `https://${result.url}`,
      sourcePath: result.source_path || `workers/${name}.js`,
      createdAt: result.created_at,
    };
  } catch {
    return null;
  }
}

// ─── Worker Deletion ───

/**
 * Delete a deployed worker.
 */
export async function deleteWorker(name: string): Promise<boolean> {
  try {
    const puter = getPuter();
    await puter.workers.delete(name);
    return true;
  } catch {
    return false;
  }
}

// ─── Worker Invocation ───

/**
 * Call a worker's public HTTP endpoint with fetch().
 *
 * Workers expose public URLs (e.g., https://my-worker.puter.work).
 * Use this helper to call any route on the worker with proper error handling.
 *
 * @example
 *   const data = await callWorker('https://my-worker.puter.work/api/data');
 *   // or with POST:
 *   const result = await callWorker('https://my-worker.puter.work/api/echo', {
 *     method: 'POST',
 *     body: JSON.stringify({ hello: 'world' }),
 *   });
 */
export async function callWorker<T = any>(
  url: string,
  init: RequestInit = {},
  signal?: AbortSignal,
): Promise<T> {
  const method = init.method || 'GET';
  const needsJsonHeader = method === 'POST' || method === 'PUT' || method === 'PATCH' || !!init.body;

  const response = await fetch(url, {
    ...init,
    signal: signal ?? init.signal,
    headers: {
      ...(needsJsonHeader ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers as Record<string, string>),
    },
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(
      `Worker request failed: ${response.status} ${response.statusText}${body ? ` — ${body.slice(0, 200)}` : ''}`,
    );
  }

  // Try JSON first, fall back to plain text
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return response.json();
  }
  return response.text() as unknown as T;
}

// ─── Inventory ───

/**
 * List all deployed workers for the current user.
 */
export async function listWorkers(): Promise<WorkerInfo[]> {
  try {
    const puter = getPuter();
    const result = await puter.workers.list();
    if (!Array.isArray(result)) return [];

    return result.map((w: any) => ({
      name: w.name,
      url: w.url?.startsWith('http') ? w.url : `https://${w.url}`,
      sourcePath: w.source_path || `workers/${w.name}.js`,
      createdAt: w.created_at,
    }));
  } catch {
    return [];
  }
}

// ─── Ready Check ───

/**
 * Check if the Puter Workers API is available.
 */
export async function isWorkersAvailable(): Promise<boolean> {
  if (!isPuterReady()) return false;
  try {
    const puter = getPuter();
    return typeof puter.workers?.create === 'function';
  } catch {
    return false;
  }
}
