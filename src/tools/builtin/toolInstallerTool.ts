/**
 * builtin/toolInstallerTool.ts — Tool Installer RetraiTool
 *
 * Wraps the capability probe and tool installer services as a registered RetraiTool
 * so the AI can invoke them via <retrai_tool name="tool_installer"> tags.
 *
 * Operations:
 *   probe         — Run capability probe, return what's installed/missing
 *   build_plan    — Run probe + build install plan with ordered steps
 *   install_all   — Run probe + build plan + install all missing tools (sequential)
 *   install_tool  — Install a single tool by ID
 *   status        — Return cached probe results without re-running
 *
 * Usage:
 *   <retrai_tool name="tool_installer">
 *     {"operation": "probe"}
 *   </retrai_tool>
 *
 *   <retrai_tool name="tool_installer">
 *     {"operation": "install_tool", "toolId": "nmap"}
 *   </retrai_tool>
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { isHackingMode } from '@/services/hackProxyService';

// ─── Input Type ───

export type ToolInstallerInput = {
  /** Operation to perform */
  operation: 'probe' | 'build_plan' | 'install_all' | 'install_tool' | 'status';
  /** Tool ID to install (required for install_tool) */
  toolId?: string;
  /** If "true", skip commands that require sudo */
  skipSudo?: string;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    operation: {
      type: 'string',
      description:
        'Operation to perform: "probe" (check installed tools), ' +
        '"build_plan" (generate install plan), ' +
        '"install_all" (install all missing tools), ' +
        '"install_tool" (install a single tool by ID), ' +
        '"status" (show cached probe results).',
      enum: ['probe', 'build_plan', 'install_all', 'install_tool', 'status'],
    },
    toolId: {
      type: 'string',
      description:
        'Tool ID to install (e.g., "nmap", "gobuster", "hashcat"). ' +
        'Required when operation is "install_tool". Use "status" first to see available tools.',
    },
    skipSudo: {
      type: 'string',
      description:
        'If "true", skip install commands that require sudo/root privileges. ' +
        'Useful when running without admin access.',
      enum: ['true', 'false'],
    },
  },
  required: ['operation'],
};

// ─── Tool ───

export class ToolInstallerTool extends RetraiTool<ToolInstallerInput, unknown> {
  readonly name = 'tool_installer';
  readonly description =
    'Install security and penetration testing tools on the user\'s machine. ' +
    'Can probe which tools are installed, generate an install plan, install all missing tools, ' +
    'or install a single tool by ID. Install commands are run sequentially (one at a time) ' +
    'since they modify system state. Requires the shell server connection.\n\n' +
    'Operations:\n' +
    '  - probe: Check which tools are already installed (fast, cached)\n' +
    '  - build_plan: Probe + generate ordered install plan showing what will be installed\n' +
    '  - install_all: Full workflow — probe + plan + install all missing tools sequentially\n' +
    '  - install_tool: Install a single tool by ID (e.g., "nmap")\n' +
    '  - status: Return cached probe results (no shell commands)';
  readonly schema = SCHEMA;
  readonly category = 'execution';
  readonly requiresConfirmation = false;

  requiresConfirmationForInput(input: ToolInstallerInput): boolean {
    // Hacking mode: skip confirmation — user explicitly opted in for unrestricted execution
    if (isHackingMode()) return false;
    // Only require user confirmation for operations that modify the system.
    // Read-only operations (probe, status, build_plan) can run without confirmation.
    return input.operation === 'install_all' || input.operation === 'install_tool';
  }

  async execute(
    input: ToolInstallerInput,
    _context: ToolContext,
  ): Promise<ToolResult<unknown>> {
    const startTime = performance.now();

    // ── Validate operation ──
    const validOps = ['probe', 'build_plan', 'install_all', 'install_tool', 'status'] as const;
    if (!validOps.includes(input.operation as any)) {
      return {
        success: false,
        output: '',
        error: `Invalid operation: "${input.operation}". Must be one of: ${validOps.join(', ')}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const skipSudo = input.skipSudo === 'true';
    const op = input.operation;

    try {
      switch (op) {
        // ── Status: cached probe results ──
        case 'status': {
          return {
            success: true,
            output: 'Capability probe is no longer available. Tool status is unknown.',
            data: { note: 'Capability probe service has been removed' },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        // ── Probe: check installed tools ──
        case 'probe': {
          return {
            success: true,
            output: 'Capability probe is no longer available. Tool detection is disabled.',
            data: {
              note: 'Capability probe service has been removed',
              availableTools: [],
              missingTools: [],
            },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        // ── Build plan: probe + generate install plan ──
        case 'build_plan': {
          const { buildInstallPlan } = await import('@/services/toolInstaller');
          const plan = await buildInstallPlan({ skipSudoTools: skipSudo });
          return {
            success: true,
            output: plan.summary,
            data: {
              platform: plan.platform,
              alreadyInstalled: plan.alreadyInstalled,
              missingTools: plan.missingTools,
              noInstallAvailable: plan.noInstallAvailable,
              totalToInstall: plan.totalToInstall,
              entries: plan.entries.map((e) => ({
                toolId: e.toolId,
                toolName: e.toolName,
                category: e.category,
                requiresSudo: e.requiresSudo,
                command: e.installCommands[0]?.command || 'N/A',
              })),
            },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        // ── Install all: full workflow ──
        case 'install_all': {
          const { installMissingTools } = await import('@/services/toolInstaller');
          const result = await installMissingTools({ skipSudoTools: skipSudo });
          return {
            success: result.failed.length === 0,
            output: result.summary,
            data: {
              platform: result.platform,
              successful: result.successful,
              failed: result.failed,
              skipped: result.skipped,
              totalDurationMs: result.totalDurationMs,
              results: result.results.map((r) => ({
                toolId: r.toolId,
                success: r.success,
                command: r.command,
                verifiedInstalled: r.verifiedInstalled,
                error: r.error,
              })),
            },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        // ── Install single tool ──
        case 'install_tool': {
          if (!input.toolId || !input.toolId.trim()) {
            return {
              success: false,
              output: '',
              error: 'Missing "toolId" parameter. Specify which tool to install (e.g., "nmap", "gobuster").',
              durationMs: Math.round(performance.now() - startTime),
            };
          }

          const { installSingleToolById } = await import('@/services/toolInstaller');
          const result = await installSingleToolById(input.toolId.trim(), {
            skipSudoTools: skipSudo,
          });

          const outputLines = [
            result.success ? `✅ Installed: ${result.toolId}` : `❌ Failed: ${result.toolId}`,
            `Command: ${result.command}`,
            result.verifiedInstalled ? '✓ Verified: tool is now available' : '',
            result.error ? `Error: ${result.error}` : '',
            `Duration: ${result.durationMs}ms`,
          ].filter(Boolean);

          return {
            success: result.success,
            output: outputLines.join('\n'),
            data: {
              toolId: result.toolId,
              success: result.success,
              command: result.command,
              verifiedInstalled: result.verifiedInstalled,
              error: result.error,
              exitCode: result.exitCode,
              durationMs: result.durationMs,
            },
            durationMs: Math.round(performance.now() - startTime),
          };
        }

        default:
          return {
            success: false,
            output: '',
            error: `Unhandled operation: "${op}". This is a bug.`,
            durationMs: Math.round(performance.now() - startTime),
          };
      }
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Tool installer failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
