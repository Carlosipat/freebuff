/**
 * builtin/bashTool.ts — Bash Simulator Tool
 *
 * Wraps bashSimulatorService as a RetraiTool so the AI can issue
 * shell-like commands (ls, cat, grep, mkdir, etc.) against Puter FS.
 *
 * Tool name: bash
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import {
  isDangerousCommand,
  executeBashCommand,
} from '@/services/bashSimulatorService';

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    command: {
      type: 'string',
      description:
        'The shell command to execute. Supports: ls, pwd, cd, mkdir, rm, rmdir, cat, echo, grep, find, wc, head, tail, cp, mv, rename, touch, stat, sort, uniq, whoami, date, tree, chmod. ' +
        'Examples: "ls -la /projects", "cat app.ts", "grep -i error log.txt", "mkdir -p src/components", "echo Hello World". ' +
        'NOT allowed: shell metacharacters (;, &, |, $, `), sudo, su, or system administration commands.',
    },
  },
  required: ['command'],
};

// ─── Tool ───

export class BashTool extends RetraiTool<{ command: string }, { stdout: string; stderr: string; exitCode: number }> {
  readonly name = 'bash';
  readonly description =
    'Execute safe shell-like commands against the Puter filesystem. ' +
    'Use this for filesystem operations like listing directories, reading files, searching with grep, ' +
    'creating directories, copying/moving files, and checking file stats. ' +
    'This is a simulator — commands run against Puter cloud storage, not a real OS shell. ' +
    'Dangerous commands (rm, chmod) require user confirmation.';
  readonly schema = SCHEMA;
  readonly category = 'filesystem';
  readonly requiresConfirmation = false;

  /** Require confirmation only for dangerous commands (rm, chmod, etc.) */
  requiresConfirmationForInput(input: { command: string }): boolean {
    return isDangerousCommand(input.command);
  }

  async execute(
    input: { command: string },
    context: ToolContext,
  ): Promise<ToolResult<{ stdout: string; stderr: string; exitCode: number }>> {
    const startTime = performance.now();

    if (!input.command?.trim()) {
      return {
        success: false,
        output: '',
        error: 'Command cannot be empty',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const result = await executeBashCommand(input.command);

      const durationMs = Math.round(performance.now() - startTime);
      const success = result.exitCode === 0;

      // Build output text
      const parts: string[] = [];
      if (result.stdout) parts.push(result.stdout);
      if (result.stderr) parts.push(result.stderr);

      const outputText = parts.length > 0
        ? parts.join('\n')
        : (success ? '(command completed with no output)' : '(command failed with no output)');

      context.notify?.(
        success
          ? `$ ${input.command.slice(0, 80)}${input.command.length > 80 ? '…' : ''}`
          : `⚠️ $ ${input.command.slice(0, 60)} — exit ${result.exitCode}`,
        success ? 'info' : 'error',
      );

      return {
        success,
        output: outputText,
        data: {
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
        },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `bash: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
