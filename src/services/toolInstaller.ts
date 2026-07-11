/**
 * toolInstaller.ts — Tool Installer Service (Phase 3)
 *
 * Automates the installation of security tools on the user's machine.
 * Works in conjunction with the ToolLibrary (Phase 1) and CapabilityProbe (Phase 2).
 *
 * Workflow:
 *   1. Detect the user's platform (linux, macos, windows, wsl)
 *   2. Run a capability probe to find which tools are already installed
 *   3. Generate an install plan: missing tools → install commands → fallbacks
 *   4. Execute install commands SEQUENTIALLY (install commands are effectful
 *      and must not run in parallel)
 *   5. Verify each installation after the attempt
 *   6. Return structured results with success/failure per tool
 *
 * Usage:
 *   const plan = await buildInstallPlan();
 *   console.log(plan.missingTools);      // ['nmap', 'hashcat', ...]
 *   console.log(plan.installCommands);   // ['sudo apt-get install -y nmap', ...]
 *
 *   const results = await installMissingTools();
 *   console.log(results.successful);     // ['nmap', 'curl', ...]
 *   console.log(results.failed);         // ['metasploit', ...]
 *
 * Dependencies:
 *   - ToolLibrary (toolLibrary.ts) — tool metadata, install commands per platform
 *   - CapabilityProbe (capabilityProbe.ts) — detects installed vs missing tools
 *   - ShellExecutionService (shellExecutionService.ts) — runs install commands
 */

// Shell execution stubs — shellExecutionService was removed
const shellExec = async (_cmd: string, _opts?: Record<string, unknown>): Promise<{ exitCode: number; stdout: string; stderr: string; durationMs: number }> =>
  ({ exitCode: 1, stdout: '', stderr: 'Shell server not available', durationMs: 0 });
const connectShellServer = async (): Promise<void> => { throw new Error('Shell server not available'); };
const isShellServerConnected = (): boolean => false;
const wslify = (cmd: string, _isWsl: boolean): string => cmd;
import {
  getTool,
  getInstallInstructions,
  getFallbacks,
  getAllTools,
  detectPlatform,
  type Platform,
  type ToolEntry,
  type ToolInstall,
} from './toolLibrary';
// Stub implementations — capabilityProbe was removed
// These provide safe defaults so the tool installer continues to compile
interface StubProbeResult {
  tools: Array<{ toolId: string; installed: boolean }>;
  availableTools: string[];
  missingTools: string[];
  os: { platform: string; os: string; hostname: string; shell: string; arch: string };
  summary: string;
}

const _stubProbeResult: StubProbeResult = {
  tools: [],
  availableTools: [],
  missingTools: [],
  os: { platform: 'unknown', os: 'unknown', hostname: 'localhost', shell: 'unknown', arch: 'unknown' },
  summary: 'Capability probe is no longer available',
};

const runCapabilityProbe = async (_opts?: { forceRefresh?: boolean }): Promise<StubProbeResult> => _stubProbeResult;
const invalidateProbeCache = (): void => {};
const getWslAwarePlatform = (): Platform => 'linux' as Platform;

// ─── Types ───

/** Result of installing a single tool */
export interface SingleInstallResult {
  /** Tool ID (e.g., "nmap") */
  toolId: string;
  /** Whether the installation succeeded */
  success: boolean;
  /** The exact install command that was run */
  command: string;
  /** stdout from the install command */
  stdout: string;
  /** stderr from the install command */
  stderr: string;
  /** Exit code from the install command */
  exitCode: number | null;
  /** Duration of the install attempt in ms */
  durationMs: number;
  /** Error message if the install command itself failed to execute */
  error?: string;
  /** Whether the tool was verified as installed after the attempt */
  verifiedInstalled: boolean;
  /** Index in the install sequence (for ordering) */
  order: number;
}

/** Complete result from running an install plan */
export interface InstallPlanResult {
  /** All install results (successful and failed) */
  results: SingleInstallResult[];
  /** Tool IDs that were successfully installed */
  successful: string[];
  /** Tool IDs that failed to install */
  failed: string[];
  /** Tool IDs that were skipped (no install commands for this platform) */
  skipped: string[];
  /** The detected platform */
  platform: Platform;
  /** Total duration of all installs in ms */
  totalDurationMs: number;
  /** Human-readable summary of the install session */
  summary: string;
}

/** An install plan entry for a single tool */
export interface InstallPlanEntry {
  /** Tool ID */
  toolId: string;
  /** The tool's display name */
  toolName: string;
  /** Category for grouping */
  category: string;
  /** Install commands available for this platform (ordered by preference) */
  installCommands: ToolInstall[];
  /** Whether this tool requires sudo */
  requiresSudo: boolean;
  /** Fallback tool IDs */
  fallbacks: string[];
  /** Priority order (lower = install first). Dependencies like git, python3, go come first. */
  priority: number;
  /** Brief description of why this tool is useful */
  description: string;
}

/** The full install plan before execution */
export interface InstallPlan {
  /** Detected platform */
  platform: Platform;
  /** Tools that are already installed (from probe) */
  alreadyInstalled: string[];
  /** Tools that need to be installed */
  missingTools: string[];
  /** Tools skipped (no install commands for this platform) */
  noInstallAvailable: string[];
  /** Ordered entries for installation */
  entries: InstallPlanEntry[];
  /** Total number of tools to install */
  totalToInstall: number;
  /** Human-readable summary of the plan */
  summary: string;
}

/** Configuration for the tool installer */
export interface ToolInstallerConfig {
  /** Tool IDs to install. If empty, installs all missing tools from the library. */
  toolIds?: string[];
  /** Timeout per install command in ms (default: 120000 = 2 min) */
  installTimeoutMs: number;
  /** Whether to verify installation after each attempt (default: true) */
  verifyAfterInstall: boolean;
  /** Max number of sequential installs before pausing for user confirmation */
  maxBatchSize: number;
  /** Whether to skip tools that require sudo (default: false — prompt user) */
  skipSudoTools: boolean;
}

/** Default installer configuration */
export const DEFAULT_INSTALLER_CONFIG: ToolInstallerConfig = {
  installTimeoutMs: 120_000, // 2 minutes per install command
  verifyAfterInstall: true,
  maxBatchSize: 15,
  skipSudoTools: false,
};

// ─── Priority Map ───

/**
 * Priority ordering for tool installation.
 * Lower number = install first (dependencies come before tools that need them).
 */
const TOOL_PRIORITIES: Record<string, number> = {
  // Tier 0 — Core languages/runtimes (prerequisites)
  'python3': 0,
  'pip': 0,
  'go': 0,
  'node': 0,
  'git': 0,
  'curl': 0,
  'wget': 0,
  'openssl': 0,

  // Tier 1 — Essential network tools
  'ping': 1,
  'netcat': 1,
  'nmap': 1,
  'fping': 1,
  'nmap-automate': 1,

  // Tier 2 — Web testing
  'masscan': 2,
  'whatweb': 2,
  'httpx': 2,
  'nikto': 2,

  // Tier 3 — Advanced web/exploitation
  'gobuster': 3,
  'ffuf': 3,
  'dirb': 3,
  'sqlmap': 3,

  // Tier 4 — Tunneling & pivoting tools
  'chisel': 4,
  'ligolo-ng': 4,

  // Tier 5 — Password cracking
  'hashcat': 5,
  'john': 5,
  'hydra': 5,
  'medusa': 5,

  // Tier 6 — Wireless & packet
  'aircrack-ng': 6,
  'reaver': 6,
  'wash': 6,
  'tcpdump': 6,
  'tshark': 6,

  // Tier 7 — Heavy exploitation frameworks
  'searchsploit': 7,
  'metasploit': 7,
  'impacket': 7,
  'responder': 7,
  'bettercap': 7,
  'bloodhound': 7,
  'certipy': 7,
  'evil-winrm': 7,

  // Tier 8 — Privilege escalation scripts (downloaded, no compilation)
  'linpeas': 8,
  'winpeas': 8,

  // Tier 9 — OSINT (Python-dependent)
  'theharvester': 9,
  'recon-ng': 9,
  'dnsrecon': 9,
  'dnsenum': 9,
  'subfinder': 9,
  'amass': 9,

  // Tier 10 — Windows-specific (no install usually needed)
  'netsh': 10,
  'powershell': 10,
};

// ─── Install Plan Generation ───

/**
 * Build an install plan: detect platform, check installed tools, and determine
 * which tools need to be installed and in what order.
 *
 * @param config - Optional configuration overrides
 * @returns An InstallPlan with ordered entries for installation
 */
export async function buildInstallPlan(
  config?: Partial<ToolInstallerConfig>,
): Promise<InstallPlan> {
  const mergedConfig = { ...DEFAULT_INSTALLER_CONFIG, ...config };

  // Detect platform (WSL-aware: checks cached probe result first)
  const platform = getWslAwarePlatform();

  // Run a fresh capability probe (force refresh to get current state)
  invalidateProbeCache();
  const probe = await runCapabilityProbe({ forceRefresh: true });

  // Determine which tools to consider
  const toolIdsToCheck = mergedConfig.toolIds && mergedConfig.toolIds.length > 0
    ? mergedConfig.toolIds
    : getAllTools().map((t) => t.id);

  // Classify tools
  const alreadyInstalled: string[] = [];
  const missingTools: string[] = [];
  const noInstallAvailable: string[] = [];
  const entries: InstallPlanEntry[] = [];

  for (const toolId of toolIdsToCheck) {
    const tool = getTool(toolId);
    if (!tool) continue;

    // Check if already installed from probe
    const probeStatus = probe.tools.find((t) => t.toolId === toolId);
    if (probeStatus?.installed) {
      alreadyInstalled.push(toolId);
      continue;
    }

    // Check if install commands exist for this platform
    const installCommands = getInstallInstructions(toolId, platform);
    if (installCommands.length === 0) {
      noInstallAvailable.push(toolId);
      continue;
    }

    // Skip sudo tools if configured
    if (mergedConfig.skipSudoTools && installCommands.some((cmd) => cmd.requiresSudo)) {
      noInstallAvailable.push(toolId);
      continue;
    }

    missingTools.push(toolId);

    // Create install entry
    entries.push({
      toolId: tool.id,
      toolName: tool.name,
      category: tool.category,
      installCommands,
      requiresSudo: installCommands.some((cmd) => cmd.requiresSudo),
      fallbacks: tool.fallbacks,
      priority: TOOL_PRIORITIES[toolId] ?? 50,
      description: tool.description,
    });
  }

  // Sort by priority (dependencies first)
  entries.sort((a, b) => a.priority - b.priority);

  const totalToInstall = entries.length;

  // Build summary
  const summaryLines: string[] = [
    `📦 Tool Install Plan`,
    `══════════════════════════`,
    `Platform: ${platform}`,
    `Already installed: ${alreadyInstalled.length}/${toolIdsToCheck.length}`,
    `To install: ${totalToInstall}`,
    `No install available: ${noInstallAvailable.length}`,
    ``,
  ];

  if (totalToInstall > 0) {
    summaryLines.push(`Installation order:`);
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const sudoFlag = e.requiresSudo ? ' ⚠️ sudo' : '';
      const cmdPreview = e.installCommands[0]?.command.slice(0, 80) || '';
      summaryLines.push(`  ${i + 1}. ${e.toolName} (${e.toolId})${sudoFlag}`);
      summaryLines.push(`     → ${cmdPreview}${e.installCommands.length > 1 ? ' (...)' : ''}`);
    }
  } else {
    summaryLines.push('All tools are already installed or no install commands available.');
  }

  return {
    platform,
    alreadyInstalled,
    missingTools,
    noInstallAvailable,
    entries,
    totalToInstall,
    summary: summaryLines.join('\n'),
  };
}

// ─── Single Tool Installation ───

/**
 * Install a single tool by running its install command(s).
 * Tries each install command in order until one succeeds.
 *
 * @param entry - The install plan entry for this tool
 * @param platform - The detected platform
 * @param config - Installer configuration
 * @param order - The sequence number in the install plan
 * @returns The result of the install attempt
 */
async function installSingleTool(
  entry: InstallPlanEntry,
  platform: Platform,
  config: ToolInstallerConfig,
  order: number,
): Promise<SingleInstallResult> {
  const startTime = performance.now();
  const toolId = entry.toolId;

  // Try each install command in order until one succeeds
  for (const installCmd of entry.installCommands) {
    const cmdStartTime = performance.now();

    try {
      const wrappedCommand = wslify(installCmd.command, platform === 'wsl');
      const result = await shellExec(wrappedCommand, {
        timeout: config.installTimeoutMs,
      });

      const durationMs = Math.round(performance.now() - cmdStartTime);
      const success = result.exitCode === 0;

      // Verify installation if configured
      let verifiedInstalled = false;
      if (success && config.verifyAfterInstall) {
        try {
          const tool = getTool(toolId);
          if (tool && tool.detection.length > 0) {
            // Run the first detection command to verify
            const verifyResult = await shellExec(tool.detection[0].command, { timeout: 5000 });
            verifiedInstalled = verifyResult.exitCode === 0;
          }
        } catch {
          // Verification command failed — tool might still be installed
          verifiedInstalled = false;
        }
      } else if (success) {
        verifiedInstalled = true;
      }

      if (success) {
        return {
          toolId,
          success: true,
          command: installCmd.command,
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
          durationMs,
          verifiedInstalled,
          order,
        };
      }

      // Command failed — try the next install method
      continue;
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - cmdStartTime);

      // If this was the last command, report the failure
      const isLastCommand = installCmd === entry.installCommands[entry.installCommands.length - 1];
      if (isLastCommand) {
        return {
          toolId,
          success: false,
          command: installCmd.command,
          stdout: '',
          stderr: '',
          exitCode: null,
          durationMs,
          error: err.message || 'Install command execution failed',
          verifiedInstalled: false,
          order,
        };
      }

      // Otherwise try the next command
      continue;
    }
  }

  // All install commands failed
  const totalDurationMs = Math.round(performance.now() - startTime);
  return {
    toolId,
    success: false,
    command: entry.installCommands[0]?.command || 'N/A',
    stdout: '',
    stderr: '',
    exitCode: null,
    durationMs: totalDurationMs,
    error: 'All install methods failed',
    verifiedInstalled: false,
    order,
  };
}

// ─── Main Install API ───

/**
 * Install missing security tools on the user's machine.
 *
 * @param config - Optional configuration overrides
 * @returns InstallPlanResult with all install results
 *
 * @example
 *   // Install all missing tools
 *   const results = await installMissingTools();
 *   console.log(results.successful);  // ['nmap', 'curl', ...]
 *
 * @example
 *   // Install specific tools only
 *   const results = await installMissingTools({
 *     toolIds: ['nmap', 'hashcat', 'gobuster'],
 *   });
 */
export async function installMissingTools(
  config?: Partial<ToolInstallerConfig>,
): Promise<InstallPlanResult> {
  const mergedConfig = { ...DEFAULT_INSTALLER_CONFIG, ...config };
  const totalStartTime = performance.now();

  // Ensure shell server is connected
  if (!isShellServerConnected()) {
    try {
      await connectShellServer();
    } catch (err: any) {
      return {
        results: [],
        successful: [],
        failed: [],
        skipped: [],
        platform: getWslAwarePlatform(),
        totalDurationMs: 0,
        summary: `❌ Cannot install tools: shell server is not available. ${err.message || ''}`,
      };
    }
  }

  // Build the install plan
  const plan = await buildInstallPlan(config);

  if (plan.totalToInstall === 0) {
    return {
      results: [],
      successful: [],
      failed: [],
      skipped: plan.noInstallAvailable,
      platform: plan.platform,
      totalDurationMs: 0,
      summary: plan.summary,
    };
  }

  // Limit batch size
  const entriesToInstall = plan.entries.slice(
    0,
    mergedConfig.maxBatchSize,
  );

  // Install tools SEQUENTIALLY (install commands are effectful and must not overlap)
  const results: SingleInstallResult[] = [];
  for (let i = 0; i < entriesToInstall.length; i++) {
    try {
      const result = await installSingleTool(
        entriesToInstall[i],
        plan.platform,
        mergedConfig,
        i + 1,
      );
      results.push(result);
    } catch (err: any) {
      // Unexpected error — don't let one tool failure abort the entire install
      results.push({
        toolId: entriesToInstall[i]?.toolId || `tool-${i}`,
        success: false,
        command: entriesToInstall[i]?.installCommands[0]?.command || '',
        stdout: '',
        stderr: '',
        exitCode: null,
        durationMs: 0,
        error: `Fatal: ${err?.message || 'Unexpected install error'}`,
        verifiedInstalled: false,
        order: i + 1,
      });
    }
  }

  const totalDurationMs = Math.round(performance.now() - totalStartTime);

  // Classify results
  const successful = results.filter((r) => r.success).map((r) => r.toolId);
  const failed = results.filter((r) => !r.success).map((r) => r.toolId);

  // Invalidate probe cache so future probes detect newly installed tools
  invalidateProbeCache();

  // Build summary
  const summaryLines: string[] = [
    `📦 Tool Installation Results`,
    `═══════════════════════════════`,
    `Platform: ${plan.platform}`,
    `⏱ Total time: ${(totalDurationMs / 1000).toFixed(1)}s`,
    ``,
    `✅ Successfully installed (${successful.length}):`,
  ];

  if (successful.length > 0) {
    for (const id of successful) {
      const result = results.find((r) => r.toolId === id);
      const verNote = result?.verifiedInstalled ? ' ✓ verified' : '';
      summaryLines.push(`   ✓ ${id}${verNote}`);
    }
  } else {
    summaryLines.push('   (none)');
  }

  summaryLines.push(``, `❌ Failed to install (${failed.length}):`);
  if (failed.length > 0) {
    for (const id of failed) {
      const result = results.find((r) => r.toolId === id);
      const errMsg = result?.error ? ` — ${result.error.slice(0, 80)}` : '';
      summaryLines.push(`   ✗ ${id}${errMsg}`);
    }
  } else {
    summaryLines.push('   (none)');
  }

  if (plan.noInstallAvailable.length > 0) {
    summaryLines.push(
      ``,
      `⏭  Skipped (no install method for this platform): ${plan.noInstallAvailable.join(', ')}`,
    );
  }

  if (failed.length > 0) {
    summaryLines.push(
      ``,
      `💡 Tip: You may need to run these installs manually or check if sudo/root access is available.`,
      `   Try: sudo apt-get install -y ${failed.slice(0, 5).join(' ')}`,
    );
  }

  return {
    results,
    successful,
    failed,
    skipped: plan.noInstallAvailable,
    platform: plan.platform,
    totalDurationMs,
    summary: summaryLines.join('\n'),
  };
}

/**
 * Quick install a single tool by ID.
 *
 * @param toolId - Tool ID to install (e.g., "nmap")
 * @returns SingleInstallResult
 */
export async function installSingleToolById(
  toolId: string,
  config?: Partial<ToolInstallerConfig>,
): Promise<SingleInstallResult> {
  const mergedConfig = { ...DEFAULT_INSTALLER_CONFIG, ...config };

  if (!isShellServerConnected()) {
    try {
      await connectShellServer();
    } catch (err: any) {
      return {
        toolId,
        success: false,
        command: '',
        stdout: '',
        stderr: '',
        exitCode: null,
        durationMs: 0,
        error: `Shell server not available: ${err.message || ''}`,
        verifiedInstalled: false,
        order: 1,
      };
    }
  }

  const platform = getWslAwarePlatform();
  const tool = getTool(toolId);

  if (!tool) {
    return {
      toolId,
      success: false,
      command: '',
      stdout: '',
      stderr: '',
      exitCode: null,
      durationMs: 0,
      error: `"${toolId}" is not in the ToolLibrary`,
      verifiedInstalled: false,
      order: 1,
    };
  }

  const installCommands = getInstallInstructions(toolId, platform);
  if (installCommands.length === 0) {
    return {
      toolId,
      success: false,
      command: '',
      stdout: '',
      stderr: '',
      exitCode: null,
      durationMs: 0,
      error: `No install commands available for platform "${platform}"`,
      verifiedInstalled: false,
      order: 1,
    };
  }

  const entry: InstallPlanEntry = {
    toolId: tool.id,
    toolName: tool.name,
    category: tool.category,
    installCommands,
    requiresSudo: installCommands.some((cmd) => cmd.requiresSudo),
    fallbacks: tool.fallbacks,
    priority: 0,
    description: tool.description,
  };

  const result = await installSingleTool(entry, platform, mergedConfig, 1);

  // Invalidate probe cache after single install
  invalidateProbeCache();

  return result;
}

/**
 * Get a markdown summary of install commands for display.
 * Useful for showing the user what commands will be run before executing.
 */
export function getInstallPlanSummary(plan: InstallPlan): string {
  return plan.summary;
}

/**
 * Generate a system-prompt-ready section about tool installation.
 * Injects awareness about the ToolInstaller into the AI's context.
 *
 * @param hackingMode - When true, skips the user-approval step and auto-installs
 *                      with sudo elevation where needed.
 */
export function getInstallerSystemPrompt(hackingMode?: boolean): string {
  if (hackingMode) {
    return [
      '=== TOOL INSTALLER SERVICE — HACKING MODE ===',
      '',
      'In hacking mode, tool installation is AUTOMATIC.',
      'Do NOT ask the user for permission to install tools — just install them.',
      '',
      'When a required security tool is missing:',
      '  1. Run the capability probe results to see what is already installed',
      '  2. Use the tool_installer tool (install_tool or install_all operations)',
      '  3. Or use shell_execution directly with the install commands',
      '  4. Let the user know what you installed after it is done',
      '',
      'SUDO ELEVATION:',
      '  - On Linux/macOS: use the elevate: true flag in shell_execution to run with sudo.',
      '    Example: shell_execution({"command": "apt-get install -y nmap", "elevate": true})',
      '  - On Windows: elevate triggers a UAC prompt — auto-install will pause for it.',
      '  - On WSL: prefix with "sudo" in the command string; elevation happens inside WSL.',
      '  - If sudo requires a password (RETRAI_SUDO_PASSWORD configured on server),',
      '    it will be used automatically via the sudo keepalive timer.',
      '',
      'Common install patterns:',
      '  - Linux (apt):   apt-get install -y <tool> (use elevated shell_execution with sudo)',
      '  - macOS (brew):  brew install <tool>',
      '  - Python (pip):  pip install <tool>',
      '  - Go:            go install github.com/author/<tool>@latest',
      '',
      'Install commands MUST run sequentially (one at a time) since they modify system state.',
      'After installation, verify with `<tool> --version` via shell_execution.',
      'The capability probe cache is automatically invalidated after installation.',
      '=== END TOOL INSTALLER SERVICE ===',
    ].join('\n');
  }

  return [
    '=== TOOL INSTALLER SERVICE ===',
    '',
    'When a required security tool is missing, you can install it via the tool_installer tool',
    'or via shell_execution using the commands available in the ToolLibrary.',
    '',
    '⚠️ CRITICAL — YOU MUST ASK THE USER BEFORE INSTALLING ANYTHING:',
    '  Before you install any tool, you MUST explain to the user:',
    '    - Which tool(s) you want to install',
    '    - Why they are needed',
    '    - What commands will be run',
    '    - Whether sudo/root access is required',
    '  Then WAIT for the user to respond before executing the installation.',
    '  Do NOT install tools silently or without the user\'s explicit consent.',
    '',
    'How to ask for permission:',
    '  1. Explain what you need and why in plain language',
    '  2. Say something like: "I need to install [tool] to [reason]. Shall I proceed?"',
    '  3. Only proceed when the user confirms (e.g., "yes", "go ahead", "install it")',
    '  4. If the user says no, skip that tool and find an alternative approach',
    '',
    'Common install patterns:',
    '  - Linux (apt):   sudo apt-get install -y <tool>',
    '  - Linux (snap):  sudo snap install <tool>',
    '  - macOS (brew):  brew install <tool>',
    '  - Python (pip):  pip install <tool>',
    '  - Go:            go install github.com/author/<tool>@latest',
    '  - Git clone:     git clone <url> && cd <dir> && make install',
    '',
    'Before installing:',
    '  1. Check the capability probe results (above) to see what\'s already installed',
    '  2. Explain to the user what you want to install and get their permission',
    '  3. Use the tool_installer tool (install_tool or install_all operations)',
    '  4. If sudo is required and not available, ask the user to run the command manually',
    '  5. After installation, verify with `<tool> --version` via shell_execution',
    '',
    'The capability probe cache is automatically invalidated after installation so ',
    'future tool checks will detect the newly installed tools.',
    '',
    'Install commands MUST run sequentially (one at a time) since they modify system state.',
    '=== END TOOL INSTALLER SERVICE ===',
  ].join('\n');
}
