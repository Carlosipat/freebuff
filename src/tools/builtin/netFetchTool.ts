/**
 * builtin/netFetchTool.ts — CORS-Free HTTP Fetch Tool
 *
 * Makes HTTP requests through Puter's WISP proxy infrastructure — no CORS issues.
 * Wraps puter.net.fetch() for the AI to fetch from any public API.
 *
 * COMPLIANCE: All requests go through Puter's infrastructure to public servers only.
 * No local subnet probing, IoT discovery, or device network scanning.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { netFetch } from '@/services/networkingService';

// ─── Input/Output types ───

export type NetFetchInput = {
  /** The URL to fetch (must be a public, external URL) */
  url: string;
  /** HTTP method: GET (default), POST, PUT, PATCH, DELETE, HEAD, OPTIONS */
  method?: string;
  /** Request headers as JSON string (e.g., '{"Authorization": "Bearer ...", "Content-Type": "application/json"}') */
  headers?: string;
  /** Request body (for POST, PUT, PATCH) — plain text or JSON string */
  body?: string;
  /** Timeout in milliseconds (default: 15000, max: 60000) */
  timeout?: string;
};

export type NetFetchOutput = {
  /** HTTP status code */
  status: number;
  /** Response body as text */
  body: string;
  /** Content type of the response */
  contentType: string;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    url: {
      type: 'string',
      description: 'The full URL to fetch (e.g., "https://api.github.com/repos/puterjs/puter"). Must be a public, external URL. Supports http:// and https://.',
    },
    method: {
      type: 'string',
      description: 'HTTP method: GET (default), POST, PUT, PATCH, DELETE, HEAD, OPTIONS.',
      enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'],
    },
    headers: {
      type: 'string',
      description: 'Request headers as a JSON string (e.g., \'{"Authorization": "Bearer token", "Accept": "application/json"}\').',
    },
    body: {
      type: 'string',
      description: 'Request body for POST/PUT/PATCH requests. Can be plain text or a JSON string.',
    },
    timeout: {
      type: 'string',
      description: 'Timeout in milliseconds (default: 15000, max: 60000). Increase for slow APIs.',
    },
  },
  required: ['url'],
};

// ─── Tool ───

export class NetFetchTool extends RetraiTool<NetFetchInput, NetFetchOutput> {
  readonly name = 'net_fetch';
  readonly description =
    'Make CORS-free HTTP requests to any public API through Puter\'s WISP proxy infrastructure. ' +
    'No CORS restrictions — fetch from any public URL. ' +
    'Supports GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS methods. ' +
    'Use this to access REST APIs, fetch web content, check API endpoints, or interact with any public HTTP service. ' +
    'All requests go through Puter\'s cloud proxy — your IP is not exposed.';
  readonly schema = SCHEMA;
  readonly category = 'network';
  readonly requiresConfirmation = true;

  async execute(
    input: NetFetchInput,
    context: ToolContext,
  ): Promise<ToolResult<NetFetchOutput>> {
    const startTime = performance.now();

    if (!input.url) {
      return {
        success: false,
        output: '',
        error: 'Provide a "url" to fetch.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Validate URL
    try {
      new URL(input.url);
    } catch {
      return {
        success: false,
        output: '',
        error: `Invalid URL: "${input.url}". Please provide a valid URL with http:// or https:// scheme.`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Block private/local URLs for compliance
    try {
      const parsed = new URL(input.url);
      const hostname = parsed.hostname.toLowerCase();
      const isPrivate = /^(127\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.|169\.254\.|0\.0\.0\.0)$/.test(hostname)
        || hostname === 'localhost'
        || hostname.endsWith('.local')
        || hostname.endsWith('.internal')
        || hostname === '[::1]';
      if (isPrivate) {
        return {
          success: false,
          output: '',
          error: `Cannot fetch from ${hostname} — only public, external URLs are allowed for security.`,
          durationMs: Math.round(performance.now() - startTime),
        };
      }
    } catch {
      // URL validation already passed above
    }

    try {
      const method = input.method || 'GET';
      const timeoutMs = Math.min(
        Math.max(1000, parseInt(input.timeout || '15000', 10) || 15000),
        60000,
      );

      const headers: Record<string, string> = {};
      if (input.headers) {
        try {
          const parsedHeaders = JSON.parse(input.headers);
          Object.assign(headers, parsedHeaders);
        } catch {
          return {
            success: false,
            output: '',
            error: `Invalid "headers" JSON: "${input.headers}". Provide headers as a valid JSON object string.`,
            durationMs: Math.round(performance.now() - startTime),
          };
        }
      }

      // Auto-set Content-Type for JSON bodies
      if (input.body && !headers['Content-Type'] && !headers['content-type']) {
        try {
          JSON.parse(input.body);
          headers['Content-Type'] = 'application/json';
        } catch {
          headers['Content-Type'] = 'text/plain';
        }
      }

      const response = await netFetch(input.url, {
        method,
        headers,
        body: input.body,
      }, timeoutMs);

      const status = response.status;
      const contentType = response.headers?.get?.('content-type') || '';
      const bodyText = await response.text();

      const durationMs = Math.round(performance.now() - startTime);

      // Format the response
      let formattedBody = bodyText;
      // Try to pretty-print JSON
      if (contentType.includes('application/json') || contentType.includes('json')) {
        try {
          formattedBody = JSON.stringify(JSON.parse(bodyText), null, 2);
        } catch {
          // Keep raw text
        }
      }

      // Truncate very large responses
      if (formattedBody.length > 50000) {
        formattedBody = formattedBody.slice(0, 50000) + `\n\n... [truncated at 50,000 chars — full response is ${bodyText.length.toLocaleString()} chars]`;
      }

      const statusEmoji = status >= 200 && status < 300 ? '✅' :
                          status >= 400 ? '❌' : '⚠️';

      const headerSummary = Object.keys(headers).length > 0
        ? `\nRequest headers: ${Object.keys(headers).join(', ')}`
        : '';

      return {
        success: true,
        output: [
          `${statusEmoji} HTTP ${status} — ${bodyText.length.toLocaleString()} chars`,
          `URL: ${input.url}`,
          `Method: ${method}`,
          `Time: ${durationMs}ms${headerSummary}`,
          '',
          formattedBody.slice(0, 100000),
        ].join('\n'),
        data: {
          status,
          body: bodyText,
          contentType,
        },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `HTTP request failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
