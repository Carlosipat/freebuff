/**
 * builtin/codeExecution.ts — Code Execution Tool
 *
 * Wraps the existing codeExecutionEngine to provide a RetraiTool-compatible interface.
 * Allows the AI to execute JavaScript, Python, TypeScript, and HTML code.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { executeCode } from '@/services/codeExecutionEngine';
import type { ExecutionRequest, ExecutableLanguage } from '@/types';

type CodeExecutionInput = {
  code: string;
  language: ExecutableLanguage;
  filename?: string;
};

type CodeExecutionOutput = {
  output: string;
  success: boolean;
  error?: string;
  durationMs: number;
  lineCount: number;
};

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    code: {
      type: 'string',
      description: 'The code to execute',
    },
    language: {
      type: 'string',
      description: 'The programming language of the code',
      enum: ['javascript', 'js', 'typescript', 'ts', 'python', 'py', 'html'],
    },
    filename: {
      type: 'string',
      description: 'Optional filename for context (e.g., script.py, index.html)',
    },
  },
  required: ['code', 'language'],
};

export class CodeExecutionTool extends RetraiTool<CodeExecutionInput, CodeExecutionOutput> {
  readonly name = 'code_execution';
  readonly description = 'Execute JavaScript, TypeScript, Python, or HTML code in a sandboxed environment. Returns console output, errors, and execution duration.';
  readonly schema = SCHEMA;
  readonly category = 'execution';
  readonly requiresConfirmation = true;

  async execute(
    input: CodeExecutionInput,
    context: ToolContext,
  ): Promise<ToolResult<CodeExecutionOutput>> {
    const request: ExecutionRequest = {
      code: input.code,
      language: input.language,
      filename: input.filename,
      signal: context.signal,
    };

    const result = await executeCode(request);

    return {
      success: result.success,
      output: result.output || (result.success ? 'Code executed successfully (no output)' : ''),
      data: {
        output: result.output,
        success: result.success,
        error: result.error,
        durationMs: result.durationMs,
        lineCount: result.lineCount,
      },
      error: result.error,
      durationMs: result.durationMs,
    };
  }
}
