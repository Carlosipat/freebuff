/**
 * builtin/utilsTools.ts — Puter Utility Tools
 *
 * AI-callable tools for Puter utility functions:
 *   puter_print    — Print/formatted output via puter.print()
 *   rand_name      — Generate random names via puter.randName()
 *   get_app_id     — Get the current application ID via puter.appID
 *   env_get        — Read environment variables via puter.env
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { printText, randName, getAppID, getEnv } from '@/services/puterUtils';

// ════════════════════════════════════════════════════════════════════════════
//  PuterPrintTool — puter.print()
// ════════════════════════════════════════════════════════════════════════════

const PUTER_PRINT_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    text: {
      type: 'string',
      description: 'The text to print/output. Can include Markdown formatting or code blocks.',
    },
    code: {
      type: 'string',
      description: 'If "true", wraps the text in a code block for formatted output. Default: "false".',
      enum: ['true', 'false'],
    },
  },
  required: ['text'],
};

export class PuterPrintTool extends RetraiTool {
  readonly name = 'puter_print';
  readonly description =
    'Print formatted text output using the Puter print utility (puter.print()). ' +
    'Use this to display information, results, code, or formatted content to the user. ' +
    'Supports an optional code mode that wraps output in a code block. ' +
    'In non-Puter environments, falls back to console output. ' +
    'Works well for displaying structured results, formatted data, or multi-line content.';
  readonly schema = PUTER_PRINT_SCHEMA;
  readonly category = 'utility';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    const text = String(input.text || '').trim();
    if (!text) {
      return {
        success: false,
        output: '',
        error: 'text is required — the content to print.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const asCode = input.code === 'true';

    try {
      await printText(text, { code: asCode });

      const summary = text.length > 200 ? text.slice(0, 200) + '...' : text;
      return {
        success: true,
        output: `📄 Printed ${asCode ? 'code block' : 'text'} (${text.length} chars):\n${summary}`,
        data: { length: text.length, asCode },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to print: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  RandNameTool — puter.randName()
// ════════════════════════════════════════════════════════════════════════════

const RAND_NAME_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class RandNameTool extends RetraiTool {
  readonly name = 'rand_name';
  readonly description =
    'Generate a random name using the Puter random name generator (puter.randName()). ' +
    'Use this when you need a random project name, codename, username, session identifier, ' +
    'or any creative naming purpose. Returns a single randomly generated name string. ' +
    'In non-Puter environments, generates a fallback name like "SwiftPhoenix42".';
  readonly schema = RAND_NAME_SCHEMA;
  readonly category = 'utility';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const name = await randName();
      return {
        success: true,
        output: `🎲 Generated name: "${name}"`,
        data: { name },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to generate name: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  GetAppIdTool — puter.appID
// ════════════════════════════════════════════════════════════════════════════

const GET_APP_ID_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class GetAppIdTool extends RetraiTool {
  readonly name = 'get_app_id';
  readonly description =
    'Get the current Puter application ID (puter.appID). ' +
    'Use this to identify which Puter application instance is running this session. ' +
    'Returns the unique application ID string, or null if running outside the Puter environment. ' +
    'Useful for debugging, logging, or when you need to reference the current app context.';
  readonly schema = GET_APP_ID_SCHEMA;
  readonly category = 'utility';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const appID = await getAppID();
      if (!appID) {
        return {
          success: true,
          output: 'Not running inside a Puter application — no app ID available.',
          data: { appID: null },
          durationMs: Math.round(performance.now() - startTime),
        };
      }
      return {
        success: true,
        output: `🆔 Application ID: ${appID}`,
        data: { appID },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to get app ID: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  EnvGetTool — puter.env
// ════════════════════════════════════════════════════════════════════════════

const ENV_GET_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    key: {
      type: 'string',
      description: 'Optional specific environment variable key to retrieve. If omitted, returns all environment variables.',
    },
  },
  required: [],
};

export class EnvGetTool extends RetraiTool {
  readonly name = 'env_get';
  readonly description =
    'Read Puter environment variables (puter.env). ' +
    'Use this to access system environment variables like API endpoints, ' +
    'deployment URLs, or other configuration values set in the Puter environment. ' +
    'Optionally provide a specific key to retrieve a single env var. ' +
    'If no key is provided, returns all available environment variables. ' +
    'In non-Puter environments, returns null.';
  readonly schema = ENV_GET_SCHEMA;
  readonly category = 'utility';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    const key = input.key ? String(input.key).trim() : undefined;

    try {
      const result = await getEnv(key);

      if (result === null) {
        return {
          success: true,
          output: 'puter.env is not available in this environment.',
          data: { env: null },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      if (key && typeof result === 'string') {
        return {
          success: true,
          output: `🌐 ${key}=${result}`,
          data: { env: { [key]: result } },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      if (typeof result === 'object') {
        const entries = Object.entries(result);
        if (entries.length === 0) {
          return {
            success: true,
            output: 'No environment variables found.',
            data: { env: {} },
            durationMs: Math.round(performance.now() - startTime),
          };
        }
        const formatted = entries.map(([k, v]) => `  ${k}=${v}`).join('\n');
        return {
          success: true,
          output: `🌐 Environment variables (${entries.length}):\n${formatted}`,
          data: { env: result },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      return {
        success: true,
        output: `🌐 ${key}=${result}`,
        data: { env: { [key!]: result } },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to read env: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
