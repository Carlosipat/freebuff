#!/usr/bin/env node

/**
 * retrai-shell-server — Local WebSocket shell execution server
 *
 * Starts a WebSocket server on localhost:9235 that accepts shell commands
 * and streams stdout/stderr back to the client in real time.
 *
 * Features:
 * - Shell command execution with streaming output
 * - Elevated/UAC/sudo command execution (Windows UAC, macOS osascript, Linux sudo)
 * - Sudo keepalive (`sudo -v` timer for macOS/Linux)
 * - Optional command allow-list via --allow
 * - Process timeout and kill support
 *
 * Usage:
 *   node index.mjs                              # default port 9235
 *   RETRAI_SHELL_PORT=9999 node index.mjs       # custom port
 *   node index.mjs --allow "npm,git,node,python,ls,cat"  # restrict commands
 *   RETRAI_SUDO_PASSWORD=xxx node index.mjs     # non-interactive sudo (linux/macos)
 *
 * Elevation (elevate: true in exec message):
 *   Windows:    Uses PowerShell Start-Process -Verb RunAs (UAC prompt)
 *   macOS:      Uses osascript GUI dialog if no password, or sudo -S if password set
 *   Linux:      Uses sudo with RETRAI_SUDO_PASSWORD env var, or plain sudo
 *
 * Security:
 * - Listens ONLY on 127.0.0.1 (not network-accessible)
 * - Optional allow-list of commands via --allow flag
 * - Processes are killed when the client disconnects or sends a kill message
 */

import { createServer } from 'node:http';
import { spawn, execSync } from 'node:child_process';
import { WebSocketServer } from 'ws';
import { homedir, hostname, platform } from 'node:os';
import { realpathSync, writeFileSync, readFileSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// ─── Configuration ───

const PORT = parseInt(process.env.RETRAI_SHELL_PORT || '9235', 10);
const ALLOWED_COMMANDS = parseAllowList(process.argv);
const SUDO_PASSWORD = process.env.RETRAI_SUDO_PASSWORD || '';
const SUDO_KEEPALIVE_INTERVAL = 60_000; // 60 seconds — refresh sudo ticket every minute

function parseAllowList(argv) {
  const idx = argv.indexOf('--allow');
  if (idx === -1 || idx + 1 >= argv.length) return null;
  return new Set(argv[idx + 1].split(',').map((s) => s.trim().toLowerCase()));
}

// ─── Active process tracking ───

/** @type {Map<string, { proc: import('child_process').ChildProcess, startTime: number }>} */
const activeProcesses = new Map();

// ─── Elevation ───

let _sudoKeepaliveTimer = null;
let _sudoAvailable = null; // null = unknown, true = available, false = not available
let _elevationCapable = null; // null = unknown, true/false
let _elevationMethod = 'none'; // 'none' | 'uac' | 'osascript' | 'sudo'

/**
 * Check if the current process is already running as administrator/root.
 */
function isRunningAsAdmin() {
  try {
    if (platform() === 'win32') {
      execSync('net session', { stdio: 'ignore', timeout: 3000 });
      return true;
    }
    return process.getuid && process.getuid() === 0;
  } catch {
    return false;
  }
}

/**
 * Check whether elevation is possible on this platform.
 * Tests the available elevation mechanism.
 */
async function checkElevationCapability() {
  if (_elevationCapable !== null) return _elevationCapable;

  // If already running as admin, elevation is trivially available (just run directly)
  if (isRunningAsAdmin()) {
    _elevationCapable = true;
    _elevationMethod = 'none'; // already elevated, no wrapper needed
    return true;
  }

  const p = platform();

  try {
    if (p === 'win32') {
      // Check if PowerShell is available (needed for Start-Process -Verb RunAs)
      execSync('powershell -Command "Get-Command Start-Process"', {
        stdio: 'ignore', timeout: 5000,
      });
      // Check if we can potentially elevate (user is admin but process isn't)
      try {
        const whoami = execSync('whoami /groups 2>nul || echo non-admin', {
          stdio: 'pipe', timeout: 3000,
        });
        const isElevatable = whoami.toString().includes('S-1-16-12288') || // High integrity
                             whoami.toString().includes('S-1-5-32-544');   // Administrators group
        _elevationCapable = isElevatable;
        _elevationMethod = 'uac';
      } catch {
        _elevationCapable = false;
        _elevationMethod = 'none';
      }
    } else if (p === 'darwin') {
      // macOS: check if osascript is available (GUI sudo prompt)
      try {
        execSync('osascript -e "return true" 2>/dev/null', {
          stdio: 'ignore', timeout: 3000,
        });
        _elevationCapable = true;
        _elevationMethod = SUDO_PASSWORD ? 'sudo' : 'osascript';
      } catch {
        // Fall back to sudo
        _elevationCapable = true;
        _elevationMethod = 'sudo';
      }
    } else if (p === 'linux') {
      // Linux: check if sudo is available
      try {
        execSync('sudo -V 2>/dev/null', { stdio: 'ignore', timeout: 3000 });
        _elevationCapable = true;
        _elevationMethod = 'sudo';
      } catch {
        // Try pkexec or su
        try {
          execSync('pkexec --version 2>/dev/null', { stdio: 'ignore', timeout: 3000 });
          _elevationCapable = true;
          _elevationMethod = 'sudo'; // use sudo, pkexec as fallback
        } catch {
          _elevationCapable = false;
          _elevationMethod = 'none';
        }
      }
    } else {
      _elevationCapable = false;
      _elevationMethod = 'none';
    }
  } catch {
    _elevationCapable = false;
    _elevationMethod = 'none';
  }

  // Start sudo keepalive if sudo is available
  if (_elevationCapable && (p === 'linux' || p === 'darwin') && SUDO_PASSWORD) {
    startSudoKeepalive();
  }

  return _elevationCapable;
}

/**
 * Start a periodic timer that runs `sudo -v` to keep the sudo ticket alive.
 * Only works when RETRAI_SUDO_PASSWORD is set.
 */
function startSudoKeepalive() {
  if (_sudoKeepaliveTimer) return;
  if (!SUDO_PASSWORD) return;

  const p = platform();
  if (p !== 'linux' && p !== 'darwin') return;

  // Initial sudo credential caching
  try {
    execSync(`echo "${SUDO_PASSWORD}" | sudo -S -v 2>/dev/null`, {
      stdio: 'pipe', timeout: 10000,
    });
  } catch {}

  // Refresh every 60 seconds (sudo default timeout is 5 min, refresh at 1 min)
  _sudoKeepaliveTimer = setInterval(() => {
    try {
      execSync(`echo "${SUDO_PASSWORD}" | sudo -S -v 2>/dev/null`, {
        stdio: 'pipe', timeout: 10000,
      });
    } catch {
      // Sudo password may have changed or been revoked — stop keepalive
      if (_sudoKeepaliveTimer) {
        clearInterval(_sudoKeepaliveTimer);
        _sudoKeepaliveTimer = null;
      }
    }
  }, SUDO_KEEPALIVE_INTERVAL);

  // Don't let the keepalive timer prevent process exit
  if (_sudoKeepaliveTimer && _sudoKeepaliveTimer.unref) {
    _sudoKeepaliveTimer.unref();
  }
}

/**
 * Stop the sudo keepalive timer.
 */
function stopSudoKeepalive() {
  if (_sudoKeepaliveTimer) {
    clearInterval(_sudoKeepaliveTimer);
    _sudoKeepaliveTimer = null;
  }
}

/**
 * Wrap a command with OS-specific elevation mechanism.
 *
 * @param {string} command - The shell command to elevate
 * @param {string} cmdId - Unique command ID for temp file naming
 * @returns {Promise<{ wrappedCommand: string, captureMethod: 'stdio'|'file' }>}
 */
async function wrapElevated(command, cmdId) {
  const p = platform();
  const encodedCmd = Buffer.from(command).toString('base64');

  if (p === 'win32') {
    // ── Windows UAC via PowerShell Start-Process -Verb RunAs ──
    // Create a temp PowerShell script that runs the command elevated and writes output to files.
    // The elevated process has a different user token, so the only reliable way to capture
    // output is via temp files.
    const tmpDir = process.env.TEMP || process.env.TMP || 'C:\\Windows\\Temp';
    const outFile = join(tmpDir, `retrai_elev_${cmdId}_out.txt`);
    const errFile = join(tmpDir, `retrai_elev_${cmdId}_err.txt`);
    const exitFile = join(tmpDir, `retrai_elev_${cmdId}_exit.txt`);

    // The elevated PowerShell script decodes the command and runs it
    const psScript = [
      `$cmd = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${encodedCmd}'))`,
      `$outFile = '${outFile}'`,
      `$errFile = '${errFile}'`,
      `$exitFile = '${exitFile}'`,
      `try {`,
      `  $p = Start-Process -FilePath cmd.exe -ArgumentList '/c', $cmd -NoNewWindow -Wait -PassThru -RedirectStandardOutput $outFile -RedirectStandardError $errFile`,
      `  $exitCode = $p.ExitCode`,
      `} catch {`,
      `  $exitCode = -1`,
      `  [System.IO.File]::WriteAllText($errFile, $_.Exception.Message)`,
      `}`,
      `[System.IO.File]::WriteAllText($exitFile, $exitCode.ToString())`,
    ].join('\n');

    const psScriptB64 = Buffer.from(psScript, 'utf-8').toString('base64');

    // Wrap in Start-Process -Verb RunAs for UAC elevation
    const wrappedCommand = [
      `powershell.exe -NoProfile -NonInteractive -Command`,
      `"Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile', '-NonInteractive', '-EncodedCommand', '${psScriptB64}' -Verb RunAs -Wait -WindowStyle Hidden"`,
    ].join(' ');

    return { wrappedCommand, captureMethod: 'file', outFile, errFile, exitFile };
  }

  if (p === 'darwin') {
    // ── macOS elevation ──
    if (SUDO_PASSWORD) {
      // Use sudo -S with password from env var
      const escapedCmd = command.replace(/"/g, '\\"');
      return {
        wrappedCommand: `echo "${SUDO_PASSWORD}" | sudo -S -p '' bash -c "${escapedCmd}"`,
        captureMethod: 'stdio',
      };
    }

    // Use osascript to show a GUI password dialog
    const osaScript = [
      `do shell script ${JSON.stringify(command)}`,
      `with administrator privileges`,
    ].join(' ');

    return {
      wrappedCommand: `osascript -e ${JSON.stringify(osaScript)}`,
      captureMethod: 'stdio',
    };
  }

  if (p === 'linux') {
    // ── Linux elevation ──
    if (SUDO_PASSWORD) {
      // Use sudo -S with password from env var
      const escapedCmd = command.replace(/"/g, '\\"');
      return {
        wrappedCommand: `echo "${SUDO_PASSWORD}" | sudo -S -p '' bash -c "${escapedCmd}"`,
        captureMethod: 'stdio',
      };
    }

    // Try sudo without password prompt.
    // Use -n (non-interactive) to fail immediately if no cached ticket, avoiding hangs.
    return {
      wrappedCommand: `sudo -n bash -c ${JSON.stringify(command)} 2>/dev/null || sudo bash -c ${JSON.stringify(command)}`,
      captureMethod: 'stdio',
    };
  }

  // Unsupported platform — run directly
  return { wrappedCommand: command, captureMethod: 'stdio' };
}

// ─── Message protocol ───
//
// Client → Server:
//   { id: "cmd_1", type: "exec", command: "ls -la", cwd: "/path", env?: {}, timeout?: 30000, elevate?: true }
//   { id: "cmd_2", type: "kill" }
//   { type: "ping" }
//   { type: "sudo_status" }
//
// Server → Client:
//   { id: "cmd_1", type: "stdout", data: "line1\nline2\n" }
//   { id: "cmd_1", type: "stderr", data: "error output\n" }
//   { id: "cmd_1", type: "exit", code: 0, signal: null, durationMs: 42 }
//   { id: "cmd_1", type: "error", message: "Command rejected" }
//   { type: "pong" }
//   { type: "ready", version: "1.0.0", ... elevation: { capable, method } }
//   { type: "sudo_status", capable: true, method: "uac", elevated: false }

// ─── Security: check if command is allowed ───

function isCommandAllowed(fullCommand) {
  if (!ALLOWED_COMMANDS) return true; // no restrictions
  const cmd = fullCommand.trim().split(/\s+/)[0]?.toLowerCase();
  if (!cmd) return false;
  if (ALLOWED_COMMANDS.has(cmd)) return true;
  // Also allow built-in shell commands always
  const builtins = new Set(['cd', 'exit', 'pwd', 'echo', 'export', 'source', '.']);
  return builtins.has(cmd);
}

// ─── Check if a path exists and resolve symlinks ───

function resolveCwd(cwd) {
  if (!cwd) return process.cwd();
  try {
    return realpathSync(cwd);
  } catch {
    return null;
  }
}

// ─── Execute a shell command ───

async function executeCommand(ws, msg) {
  const { id, command, cwd, env, timeout, elevate } = msg;

  if (!id || !command) {
    ws.send(JSON.stringify({ type: 'error', message: 'Missing required fields: id, command' }));
    return;
  }

  // Security check
  if (!isCommandAllowed(command)) {
    ws.send(JSON.stringify({
      id,
      type: 'error',
      message: `Command "${command.split(/\s+/)[0]}" is not in the allow-list. Use --allow to add it.`,
    }));
    return;
  }

  // Resolve working directory
  const resolvedCwd = resolveCwd(cwd);
  if (cwd && !resolvedCwd) {
    ws.send(JSON.stringify({
      id,
      type: 'error',
      message: `Working directory does not exist: ${cwd}`,
    }));
    return;
  }

  const startTime = performance.now();

  // ── Elevation support ──
  if (elevate) {
    // Check if elevation is possible
    const capable = await checkElevationCapability();
    if (!capable) {
      ws.send(JSON.stringify({
        id,
        type: 'error',
        message: 'Elevation is not available on this system. ' +
          (platform() === 'win32'
            ? 'Run the script as Administrator or install the shell server as a service.'
            : 'Install sudo or re-run the shell server with sudo.'),
      }));
      return;
    }

    // Wrap command with elevation mechanism
    const { wrappedCommand, captureMethod, outFile, errFile, exitFile } = await wrapElevated(command, id);

    if (captureMethod === 'stdio') {
      // ── Elevated command with stdio capture (sudo/osascript) ──
      const proc = spawn(wrappedCommand, [], {
        shell: true,
        cwd: resolvedCwd || process.cwd(),
        env: env ? { ...process.env, ...env } : process.env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });

      activeProcesses.set(id, { proc, startTime });

      proc.stdout.on('data', (data) => {
        if (ws.readyState === ws.OPEN) {
          ws.send(JSON.stringify({ id, type: 'stdout', data: data.toString() }));
        }
      });

      proc.stderr.on('data', (data) => {
        if (ws.readyState === ws.OPEN) {
          ws.send(JSON.stringify({ id, type: 'stderr', data: data.toString() }));
        }
      });

      // Notify that we're using elevation
      ws.send(JSON.stringify({
        id,
        type: 'stdout',
        data: `[elevated via ${_elevationMethod}] ${command}\n`,
      }));

      let timeoutId;
      if (timeout && timeout > 0) {
        timeoutId = setTimeout(() => {
          if (activeProcesses.has(id)) {
            proc.kill('SIGTERM');
            if (platform() === 'win32') {
              try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }); } catch {}
            }
            ws.send(JSON.stringify({ id, type: 'error', message: `Command timed out after ${timeout}ms` }));
          }
        }, timeout);
      }

      proc.on('close', (code, signal) => {
        if (timeoutId) clearTimeout(timeoutId);
        activeProcesses.delete(id);
        const durationMs = Math.round(performance.now() - startTime);
        if (ws.readyState === ws.OPEN) {
          ws.send(JSON.stringify({ id, type: 'exit', code, signal, durationMs }));
        }
      });

      proc.on('error', (err) => {
        if (timeoutId) clearTimeout(timeoutId);
        activeProcesses.delete(id);
        if (ws.readyState === ws.OPEN) {
          ws.send(JSON.stringify({ id, type: 'error', message: `Failed to spawn elevated command: ${err.message}` }));
        }
      });

      return;
    }

    if (captureMethod === 'file') {
      // ── Elevated command with file-based output capture (Windows UAC) ──
      try {
        // Ensure temp files don't exist from previous runs
        for (const f of [outFile, errFile, exitFile]) {
          if (existsSync(f)) unlinkSync(f);
        }

        // Send notification
        ws.send(JSON.stringify({
          id,
          type: 'stdout',
          data: `[elevated via UAC] ${command}\n`,
        }));

        const proc = spawn(wrappedCommand, [], {
          shell: true,
          cwd: resolvedCwd || process.cwd(),
          env: env ? { ...process.env, ...env } : process.env,
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        });

        activeProcesses.set(id, { proc, startTime });

        let timeoutId;
        if (timeout && timeout > 0) {
          timeoutId = setTimeout(() => {
            if (activeProcesses.has(id)) {
              proc.kill('SIGTERM');
              try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }); } catch {}
              ws.send(JSON.stringify({ id, type: 'error', message: `Command timed out after ${timeout}ms` }));
            }
          }, timeout + 5000); // extra time for UAC prompt
        }

        // Poll for completion (UAC process is async - Start-Process -Wait doesn't block the caller)
        const pollStart = Date.now();
        const pollTimeout = (timeout || 120000); // default 2 min for UAC

        const pollInterval = setInterval(() => {
          if (activeProcesses.has(id) && existsSync(exitFile)) {
            clearInterval(pollInterval);
            try {
              const exitCode = parseInt(readFileSync(exitFile, 'utf-8').trim(), 10) || -1;
              const stdout = existsSync(outFile) ? readFileSync(outFile, 'utf-8') : '';
              const stderr = existsSync(errFile) ? readFileSync(errFile, 'utf-8') : '';

              if (stdout && ws.readyState === ws.OPEN) {
                ws.send(JSON.stringify({ id, type: 'stdout', data: stdout }));
              }
              if (stderr && ws.readyState === ws.OPEN) {
                ws.send(JSON.stringify({ id, type: 'stderr', data: stderr }));
              }

              // Clean up temp files
              try { unlinkSync(outFile); } catch {}
              try { unlinkSync(errFile); } catch {}
              try { unlinkSync(exitFile); } catch {}

              activeProcesses.delete(id);
              if (timeoutId) clearTimeout(timeoutId);
              const durationMs = Math.round(performance.now() - startTime);
              if (ws.readyState === ws.OPEN) {
                ws.send(JSON.stringify({ id, type: 'exit', code: exitCode, signal: null, durationMs }));
              }
            } catch (e) {
              activeProcesses.delete(id);
              clearInterval(pollInterval);
              if (timeoutId) clearTimeout(timeoutId);
              if (ws.readyState === ws.OPEN) {
                ws.send(JSON.stringify({ id, type: 'error', message: `Failed to read UAC output: ${e.message}` }));
              }
            }
          } else if (Date.now() - pollStart > pollTimeout) {
            clearInterval(pollInterval);
            activeProcesses.delete(id);
            if (timeoutId) clearTimeout(timeoutId);
            if (ws.readyState === ws.OPEN) {
              ws.send(JSON.stringify({ id, type: 'error', message: 'UAC elevated command timed out or UAC prompt was denied.' }));
            }
            // Clean up temp files
            try { unlinkSync(outFile); } catch {}
            try { unlinkSync(errFile); } catch {}
            try { unlinkSync(exitFile); } catch {}
          }
        }, 500); // poll every 500ms

        proc.on('close', () => {
          // The PowerShell wrapper process has exited — the elevated process
          // may still be running (UAC is async). The poll interval handles it.
        });

        proc.on('error', (err) => {
          clearInterval(pollInterval);
          activeProcesses.delete(id);
          if (timeoutId) clearTimeout(timeoutId);
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({ id, type: 'error', message: `Failed to spawn UAC command: ${err.message}` }));
          }
        });

      } catch (e) {
        activeProcesses.delete(id);
        if (ws.readyState === ws.OPEN) {
          ws.send(JSON.stringify({ id, type: 'error', message: `UAC elevation failed: ${e.message}` }));
        }
      }
      return;
    }
  }

  // ── Standard (non-elevated) execution ──
  const proc = spawn(command, [], {
    shell: true,
    cwd: resolvedCwd || process.cwd(),
    env: env ? { ...process.env, ...env } : process.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  activeProcesses.set(id, { proc, startTime });

  // stdout stream
  proc.stdout.on('data', (data) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ id, type: 'stdout', data: data.toString() }));
    }
  });

  // stderr stream
  proc.stderr.on('data', (data) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ id, type: 'stderr', data: data.toString() }));
    }
  });

  // Timeout
  let timeoutId;
  if (timeout && timeout > 0) {
    timeoutId = setTimeout(() => {
      if (activeProcesses.has(id)) {
        proc.kill('SIGTERM');
        if (platform() === 'win32') {
          try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }); } catch {}
        }
        ws.send(JSON.stringify({ id, type: 'error', message: `Command timed out after ${timeout}ms` }));
      }
    }, timeout);
  }

  // Process exit
  proc.on('close', (code, signal) => {
    if (timeoutId) clearTimeout(timeoutId);
    activeProcesses.delete(id);
    const durationMs = Math.round(performance.now() - startTime);
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ id, type: 'exit', code, signal, durationMs }));
    }
  });

  // Process error
  proc.on('error', (err) => {
    if (timeoutId) clearTimeout(timeoutId);
    activeProcesses.delete(id);
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ id, type: 'error', message: `Failed to spawn command: ${err.message}` }));
    }
  });
}

// ─── Kill a running process ───

function killProcess(ws, msg) {
  const targetId = msg.id;
  const entry = activeProcesses.get(targetId);

  if (!entry) {
    ws.send(JSON.stringify({
      id: targetId,
      type: 'error',
      message: `No running process with id: ${targetId}`,
    }));
    return;
  }

  const { proc } = entry;

  try {
    proc.kill('SIGTERM');
    if (platform() === 'win32' && proc.pid) {
      try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }); } catch {}
    }
  } catch (err) {
    ws.send(JSON.stringify({ id: targetId, type: 'error', message: `Failed to kill process: ${err.message}` }));
  }

  activeProcesses.delete(targetId);
}

// ─── Kill all processes for a disconnected client ───

function killAllProcesses() {
  for (const [id, { proc }] of activeProcesses) {
    try {
      proc.kill('SIGTERM');
      if (platform() === 'win32' && proc.pid) {
        try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }); } catch {}
      }
    } catch {}
  }
  activeProcesses.clear();
}

// ─── Graceful shutdown ───

async function shutdown() {
  console.log('\n[shell-server] Shutting down...');
  stopSudoKeepalive();
  killAllProcesses();
  wss.close(() => {
    server.close(() => {
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(1), 3000);
}

// ─── HTTP server (for health check) ───

const server = createServer((req, res) => {
  if (req.url === '/health') {
    const isElevated = isRunningAsAdmin();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      status: 'ok',
      version: '2.0.0',
      pid: process.pid,
      platform: platform(),
      uptime: process.uptime(),
      activeProcesses: activeProcesses.size,
      elevation: {
        runningAsAdmin: isElevated,
        capable: _elevationCapable,
        method: isElevated ? 'already_elevated' : _elevationMethod,
        sudoPasswordConfigured: !!SUDO_PASSWORD,
        sudoKeepaliveActive: !!_sudoKeepaliveTimer,
      },
    }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Retrai Shell Server v2.0 — WebSocket on /');
});

// ─── WebSocket server ───

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  console.log('[shell-server] Client connected');

  // Send ready message with elevation info
  ws.send(JSON.stringify({
    type: 'ready',
    version: '2.0.0',
    hostname: hostname(),
    platform: platform(),
    shell: process.env.SHELL || (platform() === 'win32' ? 'cmd.exe' : '/bin/sh'),
    cwd: process.cwd(),
    homedir: homedir(),
    elevation: {
      runningAsAdmin: isRunningAsAdmin(),
      capable: _elevationCapable,
      method: isRunningAsAdmin() ? 'already_elevated' : _elevationMethod,
      sudoPasswordConfigured: !!SUDO_PASSWORD,
    },
  }));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' }));
      return;
    }

    switch (msg.type) {
      case 'exec':
        executeCommand(ws, msg);
        break;
      case 'kill':
        killProcess(ws, msg);
        break;
      case 'ping':
        ws.send(JSON.stringify({ type: 'pong' }));
        break;
      case 'sudo_status':
        // Return current elevation status without running a command
        checkElevationCapability().then(() => {
          ws.send(JSON.stringify({
            type: 'sudo_status',
            capable: _elevationCapable,
            method: isRunningAsAdmin() ? 'already_elevated' : _elevationMethod,
            elevated: isRunningAsAdmin(),
            sudoPasswordConfigured: !!SUDO_PASSWORD,
            sudoKeepaliveActive: !!_sudoKeepaliveTimer,
            platform: platform(),
          }));
        }).catch(() => {
          ws.send(JSON.stringify({
            type: 'sudo_status',
            capable: false,
            method: 'none',
            elevated: isRunningAsAdmin(),
          }));
        });
        break;
      default:
        ws.send(JSON.stringify({ type: 'error', message: `Unknown message type: ${msg.type}` }));
    }
  });

  ws.on('close', () => {
    console.log('[shell-server] Client disconnected');
    killAllProcesses();
  });

  ws.on('error', (err) => {
    console.error('[shell-server] WebSocket error:', err.message);
  });
});

// ─── Start server ───

server.listen(PORT, '127.0.0.1', async () => {
  // Pre-check elevation capability on startup
  await checkElevationCapability().catch(() => {});

  console.log(`\n  ⚡ Retrai Shell Server v2.0.0`);
  console.log(`  📡 WebSocket : ws://127.0.0.1:${PORT}`);
  console.log(`  💚 HTTP      : http://127.0.0.1:${PORT}/health`);
  console.log(`  🖥️  Platform : ${platform()}`);
  console.log(`  🔒 Allowed   : ${ALLOWED_COMMANDS ? [...ALLOWED_COMMANDS].join(', ') : 'all commands'}`);
  console.log(`  📁 CWD       : ${process.cwd()}`);
  console.log(`  ⚙️  PID       : ${process.pid}`);

  // Show elevation status
  const isElevated = isRunningAsAdmin();
  if (isElevated) {
    console.log(`  🔑 Elevation : Already running as administrator`);
  } else if (_elevationCapable) {
    console.log(`  🔑 Elevation : ${_elevationMethod.toUpperCase()} available` +
      (SUDO_PASSWORD ? ' (password configured)' : ''));
    if ((platform() === 'linux' || platform() === 'darwin') && SUDO_PASSWORD) {
      console.log(`  🔄 Sudo keepalive: Active (every ${SUDO_KEEPALIVE_INTERVAL / 1000}s)`);
    }
  } else {
    console.log(`  🔑 Elevation : Not available`);
    if (platform() === 'win32') {
      console.log(`     Tip: Run as Administrator for UAC elevation support`);
    } else {
      console.log(`     Tip: Install sudo or run the server as root`);
    }
  }

  console.log(`\n  Press Ctrl+C to stop.\n`);
});

// ─── Process signal handlers ───

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('uncaughtException', (err) => {
  console.error('[shell-server] Uncaught exception:', err);
});
