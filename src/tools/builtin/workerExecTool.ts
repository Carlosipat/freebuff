/**
 * builtin/workerExecTool.ts — Worker Execution Tool
 *
 * Wraps puter.workers.exec() as a registered RetraiTool so the AI
 * can call Puter Workers via tool syntax instead of raw Puter.js.
 *
 * Tool name: worker_exec
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getPuter } from '@/services/puter';

// ─── Input/Output types ───

export type WorkerExecInput = {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
};

export type WorkerExecOutput = {
  url: string;
  method: string;
  status: number;
  body: string;
  headers: Record<string, string>;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    url: {
      type: 'string',
      description:
        'The full URL of the worker endpoint to call, e.g. "https://my-worker.puter.work/api/hello" or "https://my-api.puter.work".',
    },
    method: {
      type: 'string',
      description:
        'HTTP method for the request. Defaults to "GET". Supports: GET, POST, PUT, DELETE, PATCH, OPTIONS, HEAD.',
      enum: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD'],
    },
    headers: {
      type: 'object',
      description:
        'Optional HTTP headers to include in the request, e.g. {"Content-Type": "application/json"}.',
    },
    body: {
      type: 'string',
      description:
        'Optional request body as a string. For JSON, pass a serialized JSON string. For form data, pass URL-encoded string.',
    },
  },
  required: ['url'],
};

// ─── Tool ───

export class WorkerExecTool extends RetraiTool<WorkerExecInput, WorkerExecOutput> {
  readonly name = 'worker_exec';
  readonly description =
    'Execute a call to a Puter Worker endpoint. Workers are serverless HTTP APIs deployed on Puter. ' +
    'Use this tool to call worker endpoints with the user\'s authentication context (user-pays model). ' +
    'Supports GET, POST, PUT, DELETE, PATCH, OPTIONS, and HEAD methods. ' +
    'Provide custom headers and a request body as needed. ' +
    'The response includes the status code, response body, and response headers. ' +
    'Example: call "https://my-api.puter.work/api/hello" to invoke a worker\'s GET endpoint. ' +
    'For worker management (create, list, get, delete), use the Puter.js SDK directly via file_write.';
  readonly schema = SCHEMA;
  readonly category = 'network';
  readonly requiresConfirmation = true;

  async execute(
    input: WorkerExecInput,
    context: ToolContext,
  ): Promise<ToolResult<WorkerExecOutput>> {
    const startTime = performance.now();

    if (!input.url || !input.url.trim()) {
      return {
        success: false,
        output: '',
        error: 'Please provide the worker URL to call (e.g., "https://my-worker.puter.work/api/hello").',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const url = input.url.trim();
    const method = (input.method || 'GET').toUpperCase();
    const validMethods = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD'];
    const httpMethod = validMethods.includes(method) ? method : 'GET';

    context.notify?.(`⚡ Calling worker: ${httpMethod} ${url}`, 'info');

    try {
      const puter = getPuter();

      // Build request options
      const options: RequestInit = {
        method: httpMethod,
        headers: input.headers || {},
      };

      // Attach body for non-GET/HEAD methods
      if (input.body && !['GET', 'HEAD'].includes(httpMethod)) {
        options.body = input.body;
      }

      // Execute the worker using puter.workers.exec() 
      // which automatically passes the user's auth context
      const response = await puter.workers.exec(url, options);
      const durationMs = Math.round(performance.now() - startTime);

      // Extract response details
      const status = response.status || 0;
      const responseBody = await response.text();
      const responseHeaders: Record<string, string> = {};
      if (response.headers && typeof response.headers.forEach === 'function') {
        response.headers.forEach((value: string, key: string) => {
          responseHeaders[key] = value;
        });
      }

      // Build readable output
      const statusEmoji = status >= 200 && status < 300 ? '✅' : status >= 400 ? '❌' : 'ℹ️';
      const bodyPreview = responseBody.length > 2000
        ? responseBody.slice(0, 2000) + `\n... [truncated, ${responseBody.length} total chars]`
        : responseBody;

      const output = [
        `${statusEmoji} Worker Response: ${httpMethod} ${url}`,
        `  Status: ${status}`,
        '',
        bodyPreview
          ? `Response Body:\n${bodyPreview}`
          : '(empty response)',
      ].join('\n');

      context.notify?.(`${statusEmoji} Worker responded: ${status}`, status >= 400 ? 'error' : 'success');

      return {
        success: status >= 200 && status < 500, // 5xx is server error, still get the response
        output,
        data: {
          url,
          method: httpMethod,
          status,
          body: responseBody,
          headers: responseHeaders,
        },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);
      context.notify?.(`❌ Worker execution failed: ${errorMsg.slice(0, 120)}`, 'error');
      return {
        success: false,
        output: '',
        error: `Worker execution failed for ${url}: ${errorMsg}`,
        durationMs,
      };
    }
  }

  canExecute(input: WorkerExecInput): { allowed: boolean; reason?: string } {
    if (!input.url || !input.url.trim()) {
      return { allowed: false, reason: 'A worker URL is required.' };
    }
    return { allowed: true };
  }
}
