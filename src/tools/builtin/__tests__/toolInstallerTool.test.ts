import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ToolInstallerTool } from '../toolInstallerTool';
import type { ToolContext } from '@/tools/Tool';

// Mock shellExecutionService so dynamic imports inside the tool don't hang
vi.mock('@/services/shellExecutionService', () => ({
  shellExec: vi.fn().mockResolvedValue({ stdout: 'NOT_FOUND', stderr: '', exitCode: 1 }),
  isShellServerConnected: vi.fn().mockReturnValue(false),
  connectShellServer: vi.fn().mockRejectedValue(new Error('No shell in test env')),
  getShellServerInfo: vi.fn().mockReturnValue(null),
  disconnectShellServer: vi.fn(),
}));

describe('ToolInstallerTool', () => {
  let tool: ToolInstallerTool;
  const mockContext: ToolContext = {
    sessionId: 'test-session',
    userId: 'test-user',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    tool = new ToolInstallerTool();
  });

  describe('basic properties', () => {
    it('has the correct name', () => {
      expect(tool.name).toBe('tool_installer');
    });

    it('has a non-empty description', () => {
      expect(tool.description.length).toBeGreaterThan(0);
      expect(tool.description).toContain('probe');
      expect(tool.description).toContain('install');
    });

    it('has a valid schema', () => {
      expect(tool.schema.type).toBe('object');
      expect(tool.schema.properties.operation).toBeDefined();
      expect(tool.schema.properties.operation.enum).toContain('probe');
      expect(tool.schema.properties.operation.enum).toContain('build_plan');
      expect(tool.schema.properties.operation.enum).toContain('install_all');
      expect(tool.schema.properties.operation.enum).toContain('install_tool');
      expect(tool.schema.properties.operation.enum).toContain('status');
      expect(tool.schema.required).toContain('operation');
    });

    it('has the correct category', () => {
      expect(tool.category).toBe('execution');
    });

    it('does not require confirmation', () => {
      expect(tool.requiresConfirmation).toBe(false);
    });

    it('has toolId as an optional property in schema', () => {
      expect(tool.schema.properties.toolId).toBeDefined();
      expect(tool.schema.properties.toolId.type).toBe('string');
    });

    it('has skipSudo as an optional property in schema', () => {
      expect(tool.schema.properties.skipSudo).toBeDefined();
      expect(tool.schema.properties.skipSudo.enum).toContain('true');
      expect(tool.schema.properties.skipSudo.enum).toContain('false');
    });
  });

  describe('execute - validation', () => {
    it('returns error for invalid operation', async () => {
      const result = await tool.execute(
        { operation: 'invalid_op' as any },
        mockContext,
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid operation');
    });

    it('returns error for install_tool without toolId', async () => {
      const result = await tool.execute(
        { operation: 'install_tool' },
        mockContext,
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('toolId');
    });
  });

  describe('execute - status', () => {
    it('returns info when no cached probe result', async () => {
      const result = await tool.execute(
        { operation: 'status' },
        mockContext,
      );
      expect(result.success).toBe(true);
      expect(result.output).toContain('No cached probe results');
    });
  });

  describe('execute - probe (with shell mocking)', () => {
    it('handles no shell gracefully', async () => {
      const result = await tool.execute(
        { operation: 'probe' },
        mockContext,
      );
      // Even without a shell, the probe should return gracefully (no throw)
      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('output');
      expect(result).toHaveProperty('durationMs');
      // Without shell, shellConnected should be false, tools empty
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe('execute - build_plan', () => {
    it('handles no shell gracefully', async () => {
      const result = await tool.execute(
        { operation: 'build_plan' },
        mockContext,
      );
      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('output');
      expect(result).toHaveProperty('durationMs');
    });
  });

  describe('execute - install_all', () => {
    it('handles no shell gracefully', async () => {
      const result = await tool.execute(
        { operation: 'install_all' },
        mockContext,
      );
      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('output');
      expect(result).toHaveProperty('durationMs');
    });
  });

  describe('execute - install_tool', () => {
    it('handles no shell gracefully for valid tool', async () => {
      const result = await tool.execute(
        { operation: 'install_tool', toolId: 'nmap' },
        mockContext,
      );
      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('output');
      expect(result).toHaveProperty('durationMs');
    });
  });
});
