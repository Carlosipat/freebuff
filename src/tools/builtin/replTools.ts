/**
 * builtin/replTools.ts — Persistent REPL Tools
 *
 * AI-callable tools that maintain persistent JavaScript and Python execution
 * contexts across multiple turns. Variables, functions, and imports survive
 * between tool calls — unlike the one-shot code_execution tool.
 *
 * Tools:
 *   repl_execute   — Execute code in a persistent REPL context
 *   repl_reset     — Reset a specific REPL session
 *   repl_status    — Show current REPL state (variables, execution count)
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { executeRepl, getReplState, getAllReplStates, resetRepl, resetAllRepls } from '@/services/replService';
import type { ReplLanguage } from '@/types';

// ─── Repl Execute Tool ───

type ReplExecuteInput = {
  code: string;
  language: ReplLanguage;
};

const REPL_EXECUTE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    code: {
      type: 'string',
      description: 'The code to execute in the persistent REPL context. Variables, functions, and imports survive between calls.',
    },
    language: {
      type: 'string',
      description: 'The programming language: "javascript", "js", "python", or "py".',
      enum: ['javascript', 'js', 'python', 'py'],
    },
  },
  required: ['code', 'language'],
};

export class ReplExecuteTool extends RetraiTool<ReplExecuteInput, { output: string; variables: string[]; executionCount: number }> {
  readonly name = 'repl_execute';
  readonly description =
    'Execute code in a persistent REPL (Read-Eval-Print Loop). Variables, functions, and imports SURVIVE between calls — ' +
    'unlike code_execution which runs fresh each time. Use this for exploratory coding, data analysis, ' +
    'building up state incrementally, or testing snippets that depend on previous results. ' +
    'Supports JavaScript and Python. Use repl_reset to clear the REPL state.';
  readonly schema = REPL_EXECUTE_SCHEMA;
  readonly category = 'execution';

  async execute(
    input: ReplExecuteInput,
    context: ToolContext,
  ): Promise<ToolResult<{ output: string; variables: string[]; executionCount: number }>> {
    const startTime = performance.now();

    if (!input.code?.trim()) {
      return {
        success: false,
        output: '',
        error: 'No code to execute.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Validate language
    const lang = input.language?.toLowerCase() as ReplLanguage;
    if (!['javascript', 'js', 'python', 'py'].includes(lang)) {
      return {
        success: false,
        output: '',
        error: `Unsupported language: "${input.language}". Supported: javascript, js, python, py`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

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
      const result = await executeRepl(input.code, lang);

      // Get updated state
      const state = getReplState(lang);
      const variables = state?.variables || [];
      const executionCount = state?.executionCount || 0;

      const outputLines = [
        result.output || (result.success ? '(no output)' : ''),
      ];

      if (result.success) {
        outputLines.push('');
        outputLines.push('── REPL State ──');
        outputLines.push('Language: ' + lang);
        outputLines.push('Execution count: ' + executionCount);
        if (variables.length > 0) {
          outputLines.push('Variables: ' + variables.join(', '));
        }
      }

      return {
        success: result.success,
        output: outputLines.join('\n'),
        data: {
          output: result.output,
          variables,
          executionCount,
        },
        error: result.error,
        durationMs: result.durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: 'REPL execution failed: ' + (err?.message || String(err)),
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ─── Repl Reset Tool ───

type ReplResetInput = {
  language: string;
};

const REPL_RESET_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    language: {
      type: 'string',
      description: 'Language to reset: "javascript", "python", or "all".',
    },
  },
  required: ['language'],
};

export class ReplResetTool extends RetraiTool<ReplResetInput, { languages: string[] }> {
  readonly name = 'repl_reset';
  readonly description =
    'Reset a persistent REPL session. Clears all variables, functions, and state. ' +
    'Specify "javascript", "python", or "all" to reset everything.';
  readonly schema = REPL_RESET_SCHEMA;
  readonly category = 'execution';

  async execute(
    input: ReplResetInput,
    _context: ToolContext,
  ): Promise<ToolResult<{ languages: string[] }>> {
    const startTime = performance.now();
    const lang = input.language?.toLowerCase() || '';
    const reset: string[] = [];

    if (lang === 'all') {
      await resetAllRepls();
      reset.push('javascript', 'python');
    } else if (['javascript', 'js', 'python', 'py'].includes(lang)) {
      const replLang = lang.startsWith('py') ? 'python' as const : 'javascript' as const;
      await resetRepl(replLang);
      reset.push(replLang);
    } else {
      return {
        success: false,
        output: '',
        error: `Unknown language: "${lang}". Use "javascript", "python", or "all".`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    return {
      success: true,
      output: 'REPL reset: ' + reset.join(', ') + '. All state cleared.',
      data: { languages: reset },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}

// ─── Repl Status Tool ───

type ReplStatusInput = Record<string, never>;

const REPL_STATUS_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
};

export class ReplStatusTool extends RetraiTool<ReplStatusInput, { state: string }> {
  readonly name = 'repl_status';
  readonly description =
    'Show the current state of all persistent REPL sessions. Displays which languages are active, ' +
    'execution counts, and defined variables.';
  readonly schema = REPL_STATUS_SCHEMA;
  readonly category = 'execution';

  async execute(
    _input: ReplStatusInput,
    _context: ToolContext,
  ): Promise<ToolResult<{ state: string }>> {
    const startTime = performance.now();
    const states = getAllReplStates();

    if (states.length === 0) {
      return {
        success: true,
        output: 'No active REPL sessions. Use repl_execute to start coding.',
        data: { state: 'inactive' },
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const lines: string[] = [];
    lines.push('Active REPL Sessions:');
    lines.push('━━━━━━━━━━━━━━━━━━━━━━━');

    for (const state of states) {
      lines.push('');
      lines.push('  Language: ' + state.language);
      lines.push('  Initialized: ' + (state.initialized ? 'Yes' : 'No'));
      lines.push('  Execution count: ' + state.executionCount);
      if (state.variables.length > 0) {
        lines.push('  Variables (' + state.variables.length + '): ' + state.variables.join(', '));
      } else {
        lines.push('  Variables: (none)');
      }
    }

    return {
      success: true,
      output: lines.join('\n'),
      data: { state: lines.join('\n') },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}
