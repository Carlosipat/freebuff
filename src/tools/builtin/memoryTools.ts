/**
 * builtin/memoryTools.ts — Memory Read & Save Tools
 *
 * Wrap memoryService to let the AI read persistent memories and save new ones.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import type { MemoryNote } from '@/services/memoryService';

// ─── Memory Read Tool ───

type MemoryReadInput = Record<string, never>;

type MemoryReadOutput = {
  memories: MemoryNote[];
  count: number;
};

const MEMORY_READ_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class MemoryReadTool extends RetraiTool<MemoryReadInput, MemoryReadOutput> {
  readonly name = 'memory_read';
  readonly description = 'Read all saved memories about the user. Returns a list of notes the user has asked the AI to remember.';
  readonly schema = MEMORY_READ_SCHEMA;
  readonly category = 'memory';

  async execute(
    _input: MemoryReadInput,
    _context: ToolContext,
  ): Promise<ToolResult<MemoryReadOutput>> {
    const startTime = performance.now();

    try {
      const { loadMemories } = await import('@/services/memoryService');
      const memories = await loadMemories();

      return {
        success: true,
        output:
          memories.length > 0
            ? `Found ${memories.length} saved memories:\n${memories.map((m) => `- ${m.content}`).join('\n')}`
            : 'No saved memories found.',
        data: { memories, count: memories.length },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to load memories: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ─── Memory Save Tool ───

type MemorySaveInput = {
  content: string;
};

type MemorySaveOutput = {
  id: string;
};

const MEMORY_SAVE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    content: {
      type: 'string',
      description: 'The information to remember about the user',
    },
  },
  required: ['content'],
};

export class MemorySaveTool extends RetraiTool<MemorySaveInput, MemorySaveOutput> {
  readonly name = 'memory_save';
  readonly description = 'Save a new memory about the user. Use this when the user asks you to remember something, or when you learn important information about their preferences, identity, or context.';
  readonly schema = MEMORY_SAVE_SCHEMA;
  readonly category = 'memory';

  async execute(
    input: MemorySaveInput,
    _context: ToolContext,
  ): Promise<ToolResult<MemorySaveOutput>> {
    const startTime = performance.now();

    if (!input.content?.trim()) {
      return {
        success: false,
        output: '',
        error: 'Memory content cannot be empty',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const { saveMemory } = await import('@/services/memoryService');
      const { generateId } = await import('@/utils/helpers');

      const note: MemoryNote = {
        id: generateId(),
        content: input.content.trim(),
        createdAt: Date.now(),
      };

      await saveMemory(note);

      return {
        success: true,
        output: `Memory saved: "${input.content.trim()}"`,
        data: { id: note.id },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to save memory: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
