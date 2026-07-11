/**
 * builtin/kvTool.ts — Key-Value Store Tool
 *
 * Wraps Puter's KV (Key-Value) store operations so the AI can
 * get, set, delete, list, expire, increment, and decrement values
 * directly from chat.
 *
 * Use cases:
 * - Store session state, user preferences, API keys
 * - Track counters, leaderboards, quotas
 * - Cache computed results between conversations
 * - Temporary data with TTL expiry
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { kvGet, kvSet, kvDel, kvList, kvExpire, kvIncr, kvDecr, kvExpireAt, kvFlush } from '@/services/storageService';

// ─── Input/Output types ───

export type KvInput = {
  /** Operation to perform: get, set, delete, list, expire, expireat, incr, decr, flush */
  operation: 'get' | 'set' | 'delete' | 'list' | 'expire' | 'expireat' | 'incr' | 'decr' | 'flush';
  /** Key name (required for get, set, delete, expire, expireat, incr, decr) */
  key?: string;
  /** Value to set (required for set operation) */
  value?: any;
  /** Glob-style pattern for list operation (e.g., "retrai:*", "user:*") */
  pattern?: string;
  /** Whether to return values with list results (default: false) */
  returnValues?: boolean;
  /** TTL in seconds for expire operation */
  ttlSeconds?: number;
  /** Unix timestamp in seconds for expireat operation */
  unixTimestamp?: number;
  /** Amount to increment/decrement by (default: 1) */
  amount?: number;
};

export type KvOutput = {
  /** Result of the KV operation (value for get, list results, etc.) */
  result: any;
  /** Operation that was performed */
  operation: string;
  /** Key that was operated on (if applicable) */
  key?: string;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    operation: {
      type: 'string',
      description: 'KV operation: "get" — retrieve a value by key, "set" — store a value, "delete" — remove a key, "list" — list keys matching a pattern (e.g., "retrai:*"), "expire" — set TTL in seconds, "expireat" — set expiry at a Unix timestamp, "incr" — atomically increment a numeric value, "decr" — atomically decrement a numeric value, "flush" — delete ALL keys (use with caution).',
      enum: ['get', 'set', 'delete', 'list', 'expire', 'expireat', 'incr', 'decr', 'flush'],
    },
    key: {
      type: 'string',
      description: 'Key name to get/set/delete/expire/increment/decrement. Use descriptive namespaced keys like "user:123:prefs", "app:counter", "session:abc".',
    },
    value: {
      type: 'string',
      description: 'Value to store (for "set" operation). Can be any JSON-serializable value — strings, numbers, booleans, objects, arrays.',
    },
    pattern: {
      type: 'string',
      description: 'Glob-style pattern to match keys (for "list" operation). Examples: "retrai:*" matches all keys starting with "retrai:", "user:*:prefs" matches user preference keys.',
    },
    returnValues: {
      type: 'string',
      description: 'Whether to return values alongside key names in "list" results. Set to "true" to include values.',
    },
    ttlSeconds: {
      type: 'string',
      description: 'Time-to-live in seconds (for "expire" operation). After this many seconds, the key is automatically deleted. Example: 3600 = 1 hour, 86400 = 1 day.',
    },
    unixTimestamp: {
      type: 'string',
      description: 'Unix timestamp in seconds (for "expireat" operation). The key will be deleted at this exact time. Example: Math.floor(Date.now() / 1000) + 86400 = 24 hours from now.',
    },
    amount: {
      type: 'string',
      description: 'Amount to increment or decrement by (for "incr" / "decr" operations). Defaults to 1. Can be negative or positive. Example: 5 or -3.',
    },
  },
  required: ['operation'],
};

// ─── Tool ───

export class KvTool extends RetraiTool<KvInput, KvOutput> {
  readonly name = 'kv';
  readonly description =
    'Persistent key-value store for saving and retrieving data across conversations. ' +
    'Use it to store user preferences, session state, counters, API configuration, ' +
    'or any JSON-serializable data. Supports get, set, delete, list (with glob patterns), ' +
    'expire (TTL), expireat (timestamp), increment, decrement, and flush operations. ' +
    'Data persists indefinitely and is accessible across all chat sessions. ' +
    'Think of it as a simple NoSQL database — perfect for stateful workflows, ' +
    'caching, tracking, and storing structured data.';
  readonly schema = SCHEMA;
  readonly category = 'storage';
  readonly requiresConfirmation = false;

  requiresConfirmationForInput(input: KvInput): boolean {
    return input.operation === 'flush';
  }

  async execute(
    input: KvInput,
    _context: ToolContext,
  ): Promise<ToolResult<KvOutput>> {
    const startTime = performance.now();

    try {
      const { operation, key, pattern, returnValues, ttlSeconds, unixTimestamp, amount } = input;

      switch (operation) {
        case 'get': {
          if (!key) {
            return {
              success: false,
              output: '',
              error: 'Key is required for "get" operation.',
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          const value = await kvGet(key);
          const formatted = value !== undefined && value !== null
            ? `Key "${key}":\n${JSON.stringify(value, null, 2)}`
            : `Key "${key}" not found.`;
          return {
            success: true,
            output: formatted,
            data: { result: value, operation, key },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        case 'set': {
          if (!key) {
            return {
              success: false,
              output: '',
              error: 'Key is required for "set" operation.',
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          let parsedValue = input.value;
          // Try to parse JSON strings so objects/arrays are stored correctly
          if (typeof parsedValue === 'string') {
            try { parsedValue = JSON.parse(parsedValue); } catch { /* keep as string */ }
          }
          await kvSet(key, parsedValue);
          return {
            success: true,
            output: `✅ Key "${key}" set successfully.`,
            data: { result: parsedValue, operation, key },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        case 'delete': {
          if (!key) {
            return {
              success: false,
              output: '',
              error: 'Key is required for "delete" operation.',
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          await kvDel(key);
          return {
            success: true,
            output: `🗑️ Key "${key}" deleted.`,
            data: { result: null, operation, key },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        case 'list': {
          const listPattern = pattern || '*';
          const withValues = returnValues === true || String(returnValues) === 'true';
          const items = await kvList(listPattern, withValues);
          const count = items.length;
          let output: string;

          if (count === 0) {
            output = `No keys match pattern "${listPattern}".`;
          } else {
            const lines = items.map((item, i) => {
              if (withValues && typeof item === 'object') {
                const keyName = item.key || `[item ${i}]`;
                const val = item.value !== undefined ? JSON.stringify(item.value).slice(0, 200) : 'null';
                return `  ${keyName}: ${val}`;
              }
              return `  ${typeof item === 'string' ? item : item.key || item}`;
            });
            output = `Found ${count} key(s) matching "${listPattern}":\n${lines.join('\n')}`;
          }

          return {
            success: true,
            output,
            data: { result: items, operation, key: listPattern },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        case 'expire': {
          if (!key) {
            return {
              success: false,
              output: '',
              error: 'Key is required for "expire" operation.',
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          const ttl = ttlSeconds !== undefined ? Number(ttlSeconds) : 3600;
          await kvExpire(key, ttl);
          return {
            success: true,
            output: `⏳ Key "${key}" will expire in ${ttl} seconds (${Math.round(ttl / 60)} min).`,
            data: { result: { ttl }, operation, key },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        case 'expireat': {
          if (!key) {
            return {
              success: false,
              output: '',
              error: 'Key is required for "expireat" operation.',
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          if (unixTimestamp === undefined) {
            return {
              success: false,
              output: '',
              error: 'Unix timestamp is required for "expireat" operation.',
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          const ts = Number(unixTimestamp);
          await kvExpireAt(key, ts);
          const expiryDate = new Date(ts * 1000).toLocaleString();
          return {
            success: true,
            output: `⏳ Key "${key}" will expire at ${expiryDate} (Unix: ${ts}).`,
            data: { result: { expireAt: ts }, operation, key },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        case 'incr': {
          if (!key) {
            return {
              success: false,
              output: '',
              error: 'Key is required for "incr" operation.',
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          const incrAmount = amount !== undefined ? Number(amount) : 1;
          const newValue = await kvIncr(key, incrAmount);
          return {
            success: true,
            output: `📈 Key "${key}" incremented by ${incrAmount}. New value: ${newValue}`,
            data: { result: newValue, operation, key },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        case 'decr': {
          if (!key) {
            return {
              success: false,
              output: '',
              error: 'Key is required for "decr" operation.',
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          const decrAmount = amount !== undefined ? Number(amount) : 1;
          const newValue = await kvDecr(key, decrAmount);
          return {
            success: true,
            output: `📉 Key "${key}" decremented by ${decrAmount}. New value: ${newValue}`,
            data: { result: newValue, operation, key },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        case 'flush': {
          await kvFlush();
          return {
            success: true,
            output: '⚠️ All KV store keys have been deleted.',
            data: { result: 'flushed', operation },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        default:
          return {
            success: false,
            output: '',
            error: `Unknown operation: "${operation}". Supported: get, set, delete, list, expire, expireat, incr, decr, flush.`,
            durationMs: Math.round(performance.now() - startTime),
          };
      }
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `KV operation failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
