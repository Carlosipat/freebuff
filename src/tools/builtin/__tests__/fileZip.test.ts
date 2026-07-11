import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FileZipTool } from '../fileZip';
import type { ToolContext } from '@/tools/Tool';

// Mock authService so getUid can be controlled
vi.mock('@/services/authService', () => ({
  getUid: vi.fn().mockReturnValue('test-user-123'),
}));

describe('FileZipTool', () => {
  let tool: FileZipTool;
  const mockContext: ToolContext = {
    sessionId: 'test-session',
    userId: 'test-user',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    tool = new FileZipTool();
  });

  describe('basic properties', () => {
    it('has the correct name', () => {
      expect(tool.name).toBe('file_zip');
    });

    it('has a non-empty description', () => {
      expect(tool.description.length).toBeGreaterThan(0);
      expect(tool.description).toContain('ZIP');
      expect(tool.description).toContain('archive');
    });

    it('has the correct category', () => {
      expect(tool.category).toBe('filesystem');
    });

    it('does not require confirmation', () => {
      expect(tool.requiresConfirmation).toBe(false);
    });

    it('has a valid schema with required fields', () => {
      expect(tool.schema.type).toBe('object');
      expect(tool.schema.properties.files).toBeDefined();
      expect(tool.schema.properties.outputPath).toBeDefined();
      expect(tool.schema.required).toContain('files');
      expect(tool.schema.required).toContain('outputPath');
    });

    it('has optional download property in schema', () => {
      expect(tool.schema.properties.download).toBeDefined();
      expect(tool.schema.properties.download.type).toBe('boolean');
    });
  });

  describe('execute - validation', () => {
    it('returns error when not authenticated', async () => {
      const { getUid } = await import('@/services/authService');
      (getUid as ReturnType<typeof vi.fn>).mockReturnValueOnce(null);

      const result = await tool.execute(
        { files: ['test.txt'], outputPath: 'out.zip' },
        mockContext,
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('signed in');
    });

    it('returns error for empty files array', async () => {
      const result = await tool.execute(
        { files: [], outputPath: 'out.zip' },
        mockContext,
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('at least one file');
    });

    it('returns error when files is not an array', async () => {
      const result = await tool.execute(
        { files: null as any, outputPath: 'out.zip' },
        mockContext,
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('at least one file');
    });

    it('returns error for missing outputPath', async () => {
      const result = await tool.execute(
        { files: ['test.txt'], outputPath: '' },
        mockContext,
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('outputPath');
    });

    it('returns error for whitespace-only outputPath', async () => {
      const result = await tool.execute(
        { files: ['test.txt'], outputPath: '   ' },
        mockContext,
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('outputPath');
    });
  });

  describe('execute - execution', () => {
    it('handles JSZip dynamic import failure gracefully', async () => {
      // The tool will try to import 'jszip' and it may or may not be available
      // depending on the test environment. Either way, it should handle it gracefully.
      const result = await tool.execute(
        { files: ['test.txt'], outputPath: 'out.zip' },
        mockContext,
      );
      // If JSZip fails to import, we get an error. If it succeeds, it will try
      // to read from Puter FS which will also fail. Either way, no crash.
      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('durationMs');
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe('canExecute', () => {
    it('is not overridden (uses base class default)', () => {
      // FileZipTool doesn't override canExecute, so it's undefined
      expect(tool.canExecute).toBeUndefined();
    });
  });
});
