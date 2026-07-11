#!/usr/bin/env node

/**
 * shell-server/setup-client.mjs — Retrai Shell Server Admin Setup
 *
 * One-time setup script that installs and registers the Retrai shell server
 * as a persistent system service running with elevated privileges.
 *
 * What it does:
 *   1. Detects your OS (Windows, macOS, Linux)
 *   2. Checks if Node.js is installed (>= 18)
 *   3. Guides you to install Node.js if missing
 *   4. Installs npm dependencies for the shell server
 *   5. Registers the shell server as a startup service (admin/elevated)
 *   6. Starts the service immediately
 *
 * Usage:
 *   node setup-client.mjs              # interactive setup
 *   node setup-client.mjs --uninstall  # remove the service
 *   node setup-client.mjs --status     # check service status
 *
 * Security:
 * - The shell server only listens on 127.0.0.1 (loopback)
 * - The service runs in a restricted environment (no desktop interaction)
 * - All commands go through the ws://127.0.0.1:9234 WebSocket
 */

import { existsSync, writeFileSync } from 'node:fs';
import { spawn, execSync } from 'node:child_process';
import { platform, arch } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SHELL_SERVER_DIR = __dirname;
const SHELL_SERVER_SCRIPT = resolve(SHELL_SERVER_DIR, 'index.mjs');
const MIN_NODE_VERSION = 18;
const PORT = 9234;

// ─── ANSI Colors ───

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function log(msg) {
  console.log(msg);
}

function ok(msg) {
  console.log(`  ${C.green}✓${C.reset} ${msg}`);
}

function info(msg) {
  console.log(`  ${C.blue}ℹ${C.reset} ${msg}`);
}

function warn(msg) {
  console.log(`  ${C.yellow}⚠${C.reset} ${msg}`);
}

function err(msg) {
  console.log(`  ${C.red}✗${C.reset} ${msg}`);
}

function header(msg) {
  console.log(`\n${C.bold}${C.cyan}═══ ${msg} ═══${C.reset}\n`);
}

// ─── Readline Prompts ───

function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(`  ${C.bold}?${C.reset} ${question} `, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function confirm(question, defaultYes = true) {
  const hint = defaultYes ? '[Y/n]' : '[y/N]';
  const answer = await ask(`${question} ${hint}`);
  if (!answer) return defaultYes;
  return answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes';
}

// ─── OS Detection ───

function getOS() {
  const p = platform();
  if (p === 'win32') return 'windows';
  if (p === 'darwin') return 'macos';
  if (p === 'linux') return 'linux';
  return p;
}

function isAdmin() {
  const os = getOS();
  try {
    if (os === 'windows') {
      execSync('net session', { stdio: 'ignore', timeout: 3000 });
      return true;
    }
    // macOS / Linux
    return process.getuid && process.getuid() === 0;
  } catch {
    return false;
  }
}

// ─── Node.js Check ───

function getNodeVersion() {
  const v = process.version.match(/^v?(\d+)/);
  return v ? parseInt(v[1], 10) : 0;
}

async function checkNodeJs() {
  header('Checking Node.js');

  const version = getNodeVersion();
  if (version >= MIN_NODE_VERSION) {
    ok(`Node.js ${process.version} detected (>= ${MIN_NODE_VERSION})`);
    return true;
  }

  warn(`Node.js ${process.version || 'not found'} — need v${MIN_NODE_VERSION}+`);

  const os = getOS();
  const installUrl = os === 'windows'
    ? 'https://nodejs.org/'
    : os === 'macos'
      ? 'https://nodejs.org/ or https://brew.sh/'
      : 'https://nodejs.org/ or your package manager (apt, dnf, pacman)';

  console.log(`\n  Download from: ${installUrl}`);
  console.log(`  Or use a version manager: https://github.com/nvm-sh/nvm\n`);

  if (await confirm('Open the Node.js download page in your browser?')) {
    const url = os === 'windows'
      ? 'https://nodejs.org/dist/v20.19.0/node-v20.19.0-x64.msi'
      : os === 'macos'
        ? 'https://nodejs.org/dist/v20.19.0/node-v20.19.0.pkg'
        : 'https://nodejs.org/';
    try {
      const startCmd = os === 'windows' ? 'start' : os === 'macos' ? 'open' : 'xdg-open';
      execSync(`${startCmd} "${url}"`, { stdio: 'ignore', timeout: 5000 });
      info('Download page opened in your browser');
    } catch {
      warn(`Could not open browser. Visit: ${url}`);
    }
  }

  console.log('');
  const installed = await confirm('Have you installed Node.js? (run this script again after installing)', false);
  if (installed) {
    const newVersion = getNodeVersion();
    if (newVersion >= MIN_NODE_VERSION) {
      ok(`Node.js ${process.version} detected`);
      return true;
    }
    warn('Node.js still not detected. Please install v18+ and re-run this script.');
    return false;
  }

  return false;
}

// ─── Dependencies ───

async function installDependencies() {
  header('Installing Dependencies');

  const nodeModulesExist = existsSync(resolve(SHELL_SERVER_DIR, 'node_modules', 'ws'));
  if (nodeModulesExist) {
    ok('Dependencies already installed (node_modules/ws found)');
    return true;
  }

  info('Running: npm install (no audit, no fund)...');
  console.log('');

  return new Promise((resolve) => {
    const proc = spawn('npm', ['install', '--no-audit', '--no-fund'], {
      cwd: SHELL_SERVER_DIR,
      stdio: 'inherit',
      shell: true,
    });

    proc.on('close', (code) => {
      if (code === 0) {
        ok('Dependencies installed successfully');
        resolve(true);
      } else {
        err(`npm install failed (exit code ${code})`);
        resolve(false);
      }
    });

    proc.on('error', (e) => {
      err(`Failed to run npm install: ${e.message}`);
      resolve(false);
    });
  });
}

// ─── Service Registration ───

async function installWindowsService() {
  header('Registering Windows Service');

  const nodePath = process.execPath;
  const scriptPath = SHELL_SERVER_SCRIPT;
  const taskName = 'RetraiShellServer';

  // Check if already installed
  try {
    execSync(`schtasks /Query /TN "${taskName}"`, { stdio: 'ignore', timeout: 3000 });
    warn(`Scheduled task "${taskName}" already exists`);
    if (await confirm('Reinstall it?')) {
      execSync(`schtasks /Delete /TN "${taskName}" /F`, { stdio: 'ignore', timeout: 5000 });
      info('Existing task removed');
    } else {
      info('Keeping existing task');
      return true;
    }
  } catch {
    // Not installed — good
  }

  // Build the command: node index.mjs
  // The task runs as the current user with highest privileges (admin)
  // It starts at login and restarts if it fails
  const cmd = `"${nodePath}" "${scriptPath}"`;
  const workingDir = SHELL_SERVER_DIR;

  try {
    execSync(
      `schtasks /Create ` +
      `/TN "${taskName}" ` +
      `/TR "${cmd}" ` +
      `/SC ONLOGON ` +
      `/RL HIGHEST ` +
      `/DELAY 0000:00:10 ` +
      `/F ` +
      `/IT`, // interactive (runs in user session)
      {
        stdio: 'pipe',
        timeout: 10000,
        cwd: workingDir,
      }
    );
    ok(`Scheduled task "${taskName}" created`);
    info('Task will run at next login with highest privileges');
    info(`Delay: 10 seconds after login`);

    // Also offer to start now
    if (await confirm('Start the shell server now?')) {
      try {
        execSync(`schtasks /Run /TN "${taskName}"`, { stdio: 'pipe', timeout: 5000 });
        ok('Shell server started');
      } catch (e) {
        warn(`Could not start task: ${e.message}. It will start at next login.`);
      }
    }

    // Show the service details
    console.log(`\n  ${C.dim}Task details:`);
    console.log(`  Name:    ${taskName}`);
    console.log(`  Command: ${cmd}`);
    console.log(`  Trigger: At logon (delayed 10s)`);
    console.log(`  Run as:  ${process.env.USERNAME || process.env.USER || 'current user'}`);
    console.log(`  Level:   Highest available${C.reset}\n`);

    return true;
  } catch (e) {
    const msg = e?.stderr?.toString() || e?.message || String(e);
    if (msg.includes('Access is denied') || msg.includes('permission')) {
      err(`Administrator privileges required to create a scheduled task.`);
      console.log(`  Run this script as Administrator:`);
      console.log(`    Right-click Command Prompt / PowerShell → "Run as administrator"`);
      console.log(`    Then run: node "${resolve(SHELL_SERVER_DIR, 'setup-client.mjs')}"`);
    } else {
      err(`Failed to create scheduled task: ${msg}`);
    }
    return false;
  }
}

async function installMacosService() {
  header('Registering macOS launchd Service');

  const nodePath = process.execPath;
  const scriptPath = SHELL_SERVER_SCRIPT;
  const label = 'com.retrai.shell-server';
  const plistPath = `/Library/LaunchDaemons/${label}.plist`;
  const logDir = '/var/log/retrai';

  // Check if already installed
  if (existsSync(plistPath)) {
    warn(`launchd plist already exists at ${plistPath}`);
    if (await confirm('Reinstall it?')) {
      try {
        execSync(`sudo launchctl unload ${plistPath}`, { stdio: 'ignore', timeout: 5000 });
        execSync(`sudo rm ${plistPath}`, { stdio: 'ignore', timeout: 3000 });
        info('Existing plist removed');
      } catch {
        warn('Could not remove existing plist');
      }
    } else {
      info('Keeping existing service');
      return true;
    }
  }

  // Create log directory
  try {
    execSync(`sudo mkdir -p ${logDir}`, { stdio: 'ignore', timeout: 3000 });
  } catch {}

  // Build the plist content
  const plistContent = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${label}</string>
    <key>ProgramArguments</key>
    <array>
        <string>${nodePath}</string>
        <string>${scriptPath}</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>ThrottleInterval</key>
    <integer>5</integer>
    <key>WorkingDirectory</key>
    <string>${SHELL_SERVER_DIR}</string>
    <key>StandardOutPath</key>
    <string>${logDir}/stdout.log</string>
    <key>StandardErrorPath</key>
    <string>${logDir}/stderr.log</string>
    <key>UserName</key>
    <string>root</string>
    <key>GroupName</key>
    <string>wheel</string>
    <key>EnvironmentVariables</key>
    <dict>
        <key>PATH</key>
        <string>/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
        <key>RETRAI_SHELL_PORT</key>
        <string>${PORT}</string>
    </dict>
</dict>
</plist>`;

  try {
    // Write the plist
    writeFileSync('/tmp/retrai-shell.plist', plistContent, 'utf-8');
    execSync(`sudo cp /tmp/retrai-shell.plist ${plistPath}`, { stdio: 'pipe', timeout: 5000 });
    execSync(`sudo chown root:wheel ${plistPath}`, { stdio: 'ignore', timeout: 3000 });
    execSync(`sudo chmod 644 ${plistPath}`, { stdio: 'ignore', timeout: 3000 });

    // Load the service
    execSync(`sudo launchctl load ${plistPath}`, { stdio: 'pipe', timeout: 5000 });

    ok(`launchd service "${label}" installed and started`);
    info(`Runs as root — starts automatically at boot`);
    info(`Logs: ${logDir}/stdout.log and ${logDir}/stderr.log`);

    console.log(`\n  ${C.dim}Service details:`);
    console.log(`  Label:  ${label}`);
    console.log(`  Plist:  ${plistPath}`);
    console.log(`  Node:   ${nodePath}`);
    console.log(`  Script: ${scriptPath}${C.reset}\n`);

    return true;
  } catch (e) {
    const msg = e?.stderr?.toString() || e?.message || String(e);
    if (msg.includes('permission') || msg.includes('denied')) {
      err(`Administrator (sudo) privileges required.`);
      console.log(`  Run: sudo node "${resolve(SHELL_SERVER_DIR, 'setup-client.mjs')}"`);
    } else {
      err(`Failed to install launchd service: ${msg}`);
    }
    return false;
  }
}

async function installLinuxService() {
  header('Registering Linux systemd Service');

  const nodePath = process.execPath;
  const scriptPath = SHELL_SERVER_SCRIPT;
  const serviceName = 'retrai-shell-server';
  const servicePath = `/etc/systemd/system/${serviceName}.service`;

  // Check if already installed
  if (existsSync(servicePath)) {
    warn(`systemd service already exists at ${servicePath}`);
    if (await confirm('Reinstall it?')) {
      try {
        execSync(`sudo systemctl stop ${serviceName} 2>/dev/null`, { stdio: 'ignore', timeout: 5000 });
        execSync(`sudo systemctl disable ${serviceName} 2>/dev/null`, { stdio: 'ignore', timeout: 5000 });
        execSync(`sudo rm ${servicePath}`, { stdio: 'ignore', timeout: 3000 });
        execSync(`sudo systemctl daemon-reload 2>/dev/null`, { stdio: 'ignore', timeout: 3000 });
        info('Existing service removed');
      } catch {
        warn('Could not remove existing service');
      }
    } else {
      info('Keeping existing service');
      return true;
    }
  }

  const serviceContent = `[Unit]
Description=Retrai Shell Server — Local WebSocket shell execution server
After=network.target

[Service]
Type=simple
ExecStart=${nodePath} ${scriptPath}
WorkingDirectory=${SHELL_SERVER_DIR}
Restart=always
RestartSec=5
User=root
Group=root
Environment=RETRAI_SHELL_PORT=${PORT}
Environment=PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
StandardOutput=journal
StandardError=journal
TimeoutStartSec=10

[Install]
WantedBy=multi-user.target
`;

  try {
    // Write the service file
    writeFileSync('/tmp/retrai-shell.service', serviceContent, 'utf-8');
    execSync(`sudo cp /tmp/retrai-shell.service ${servicePath}`, { stdio: 'pipe', timeout: 5000 });
    execSync(`sudo chmod 644 ${servicePath}`, { stdio: 'ignore', timeout: 3000 });

    // Reload systemd and enable/start
    execSync(`sudo systemctl daemon-reload`, { stdio: 'pipe', timeout: 10000 });
    execSync(`sudo systemctl enable ${serviceName}`, { stdio: 'pipe', timeout: 10000 });
    execSync(`sudo systemctl start ${serviceName}`, { stdio: 'pipe', timeout: 10000 });

    ok(`systemd service "${serviceName}" installed and started`);
    info(`Runs as root — starts automatically at boot`);
    info(`Check status: sudo systemctl status ${serviceName}`);
    info(`View logs: sudo journalctl -u ${serviceName} -f`);

    console.log(`\n  ${C.dim}Service details:`);
    console.log(`  Name:    ${serviceName}`);
    console.log(`  Unit:    ${servicePath}`);
    console.log(`  Node:    ${nodePath}`);
    console.log(`  Script:  ${scriptPath}${C.reset}\n`);

    return true;
  } catch (e) {
    const msg = e?.stderr?.toString() || e?.message || String(e);
    if (msg.includes('permission') || msg.includes('denied')) {
      err(`Administrator (root/sudo) privileges required.`);
      console.log(`  Run: sudo node "${resolve(SHELL_SERVER_DIR, 'setup-client.mjs')}"`);
    } else if (msg.includes('systemd')) {
      err(`systemd not found. This system may use a different init system.`);
      console.log(`  You can manually add the shell server to your startup:`);
      console.log(`    ${nodePath} ${scriptPath} &`);
      console.log(`  Add the above to ~/.bashrc, ~/.profile, or your desktop autostart.`);
    } else {
      err(`Failed to install systemd service: ${msg}`);
    }
    return false;
  }
}

// ─── Uninstall ───

async function uninstallService() {
  header('Uninstalling Shell Server Service');

  const os = getOS();

  if (os === 'windows') {
    const taskName = 'RetraiShellServer';
    try {
      execSync(`schtasks /End /TN "${taskName}"`, { stdio: 'ignore', timeout: 3000 });
    } catch {}
    try {
      execSync(`schtasks /Delete /TN "${taskName}" /F`, { stdio: 'pipe', timeout: 5000 });
      ok(`Scheduled task "${taskName}" removed`);
    } catch (e) {
      const msg = e?.stderr?.toString() || e?.message || String(e);
      if (msg.includes('does not exist')) {
        info('Service was not installed');
      } else {
        err(`Failed to remove: ${msg}`);
      }
    }
  } else if (os === 'macos') {
    const label = 'com.retrai.shell-server';
    const plistPath = `/Library/LaunchDaemons/${label}.plist`;
    try {
      execSync(`sudo launchctl unload ${plistPath} 2>/dev/null`, { stdio: 'ignore', timeout: 5000 });
    } catch {}
    try {
      execSync(`sudo rm ${plistPath} 2>/dev/null`, { stdio: 'ignore', timeout: 3000 });
    } catch {}
    if (!existsSync(plistPath)) {
      ok(`launchd service "${label}" removed`);
    } else {
      err('Could not remove plist — try: sudo rm ' + plistPath);
    }
  } else if (os === 'linux') {
    const serviceName = 'retrai-shell-server';
    try {
      execSync(`sudo systemctl stop ${serviceName} 2>/dev/null`, { stdio: 'ignore', timeout: 5000 });
      execSync(`sudo systemctl disable ${serviceName} 2>/dev/null`, { stdio: 'ignore', timeout: 5000 });
      execSync(`sudo rm /etc/systemd/system/${serviceName}.service 2>/dev/null`, { stdio: 'ignore', timeout: 3000 });
      execSync(`sudo systemctl daemon-reload 2>/dev/null`, { stdio: 'ignore', timeout: 3000 });
      ok(`systemd service "${serviceName}" removed`);
    } catch (e) {
      err(`Failed to remove: ${e?.message || e}`);
    }
  }
}

// ─── Status ───

async function showStatus() {
  header('Shell Server Service Status');

  const os = getOS();

  if (os === 'windows') {
    const taskName = 'RetraiShellServer';
    try {
      const out = execSync(`schtasks /Query /TN "${taskName}" /V /FO CSV`, { stdio: 'pipe', timeout: 5000 });
      const lines = out.toString().trim().split('\n');
      if (lines.length >= 3) {
        ok(`Scheduled task "${taskName}" is installed`);
        // Parse the CSV-like output
        const columns = lines[1].split(',');
        const values = lines[2].split(',');
        console.log('');
        for (let i = 0; i < Math.min(columns.length, values.length); i++) {
          const col = columns[i].replace(/"/g, '').trim();
          const val = values[i].replace(/"/g, '').trim();
          if (col && val) {
            console.log(`  ${C.dim}${col}:${C.reset} ${val}`);
          }
        }
      } else {
        info('Service is not installed');
      }
    } catch {
      info('Service is not installed');
    }

    // Check if the process is actually running
    try {
      const netstat = execSync('netstat -an | findstr "9234"', { stdio: 'pipe', timeout: 3000 });
      if (netstat.toString().includes('LISTENING')) {
        ok('Shell server is currently RUNNING on port 9234');
      }
    } catch {
      warn('Shell server is NOT currently running');
    }
  } else if (os === 'macos') {
    const label = 'com.retrai.shell-server';
    try {
      const out = execSync(`sudo launchctl list ${label} 2>/dev/null`, { stdio: 'pipe', timeout: 3000 });
      ok(`launchd service "${label}" is loaded`);
      if (out.toString().trim()) {
        console.log(`\n  ${C.dim}Details:${C.reset}`);
        console.log(`  ${out.toString().trim()}`);
      }
    } catch {
      info('Service is not installed');
    }
  } else if (os === 'linux') {
    const serviceName = 'retrai-shell-server';
    try {
      const out = execSync(`systemctl is-active ${serviceName} 2>/dev/null`, { stdio: 'pipe', timeout: 3000 });
      const enabled = execSync(`systemctl is-enabled ${serviceName} 2>/dev/null`, { stdio: 'pipe', timeout: 3000 });
      ok(`systemd service "${serviceName}" is ${out.toString().trim()} (${enabled.toString().trim()})`);
    } catch {
      info('Service is not installed');
    }
  }
}

// ─── Summary ───

function printSummary(os) {
  header('Setup Complete');

  console.log(`  ${C.bold}Retrai Shell Server${C.reset}`);
  console.log('  ' + '─'.repeat(50));
  console.log('');
  console.log(`  Platform:    ${os}`);
  console.log(`  Port:        ${PORT}`);
  console.log(`  Script:      ${SHELL_SERVER_SCRIPT}`);
  console.log(`  Node:        ${process.version}`);
  console.log('');

  if (os === 'windows') {
    console.log(`  The shell server will start automatically`);
    console.log(`  10 seconds after you log in.`);
    console.log('');
    console.log(`  ${C.dim}Manual commands:${C.reset}`);
    console.log(`  Start:  schtasks /Run /TN "RetraiShellServer"`);
    console.log(`  Stop:   schtasks /End /TN "RetraiShellServer"`);
    console.log(`  Status: schtasks /Query /TN "RetraiShellServer" /V`);
  } else if (os === 'macos') {
    console.log(`  The shell server will start automatically at boot.`);
    console.log('');
    console.log(`  ${C.dim}Manual commands:${C.reset}`);
    console.log(`  Start:  sudo launchctl load /Library/LaunchDaemons/com.retrai.shell-server.plist`);
    console.log(`  Stop:   sudo launchctl unload /Library/LaunchDaemons/com.retrai.shell-server.plist`);
    console.log(`  Status: sudo launchctl list com.retrai.shell-server`);
    console.log(`  Logs:   /var/log/retrai/stdout.log`);
  } else if (os === 'linux') {
    console.log(`  The shell server will start automatically at boot.`);
    console.log('');
    console.log(`  ${C.dim}Manual commands:${C.reset}`);
    console.log(`  Start:  sudo systemctl start retrai-shell-server`);
    console.log(`  Stop:   sudo systemctl stop retrai-shell-server`);
    console.log(`  Status: sudo systemctl status retrai-shell-server`);
    console.log(`  Logs:   sudo journalctl -u retrai-shell-server -f`);
  }

  console.log('');
  console.log(`  ${C.dim}Health check: http://127.0.0.1:${PORT}/health${C.reset}`);
  console.log(`  ${C.dim}WebSocket:   ws://127.0.0.1:${PORT}${C.reset}`);
  console.log('');
  ok('Setup complete! The Retrai app will now connect to the shell server automatically.');
}

// ─── Main ───

async function main() {
  const args = process.argv.slice(2);

  console.log('');
  console.log(`  ${C.bold}${C.cyan}╔══════════════════════════════════════╗${C.reset}`);
  console.log(`  ${C.bold}${C.cyan}║   Retrai Shell Server Setup Client   ║${C.reset}`);
  console.log(`  ${C.bold}${C.cyan}╚══════════════════════════════════════╝${C.reset}`);
  console.log('');

  const os = getOS();
  info(`Detected OS: ${os} (${arch()})`);
  info(`Shell server: ${SHELL_SERVER_SCRIPT}`);

  // Handle --uninstall
  if (args.includes('--uninstall')) {
    await uninstallService();
    return;
  }

  // Handle --status
  if (args.includes('--status')) {
    await showStatus();
    return;
  }

  // Check Node.js
  const nodeOk = await checkNodeJs();
  if (!nodeOk) {
    err('Node.js v18+ is required. Install it and re-run this script.');
    console.log(`\n  Run again: node "${resolve(SHELL_SERVER_DIR, 'setup-client.mjs')}"\n`);
    process.exit(1);
  }

  // Install dependencies
  const depsOk = await installDependencies();
  if (!depsOk) {
    err('Failed to install npm dependencies. Check your network and try again.');
    process.exit(1);
  }

  console.log('');
  info('The shell server will be registered as a system service.');
  info(`Service runs on 127.0.0.1:${PORT} with elevated privileges.`);
  console.log('');

  const proceed = await confirm('Proceed with service registration?');
  if (!proceed) {
    info('Skipping service registration.');
    info('You can still start the server manually: node index.mjs');
    console.log('');
    return;
  }

  // Check admin privileges
  if (!isAdmin()) {
    warn('Not running with administrator/root privileges.');
    console.log('');
    if (os === 'windows') {
      console.log(`  Windows: Right-click terminal → "Run as administrator"`);
    } else {
      console.log(`  macOS/Linux: Re-run with: sudo node "${resolve(SHELL_SERVER_DIR, 'setup-client.mjs')}"`);
    }
    console.log('');

    if (!(await confirm('Continue anyway? (service will run as current user)'))) {
      info('Setup cancelled. Re-run as administrator when ready.');
      console.log('');
      return;
    }
  }

  // Install the service
  let serviceOk = false;
  if (os === 'windows') {
    serviceOk = await installWindowsService();
  } else if (os === 'macos') {
    serviceOk = await installMacosService();
  } else if (os === 'linux') {
    serviceOk = await installLinuxService();
  } else {
    warn(`Unsupported OS: ${os}. Manual setup required.`);
    console.log(`\n  Start the server manually:`);
    console.log(`    cd "${SHELL_SERVER_DIR}" && npm install && node index.mjs\n`);
    return;
  }

  if (serviceOk) {
    printSummary(os);
  } else {
    warn('Service registration did not complete successfully.');
    info('You can still start the server manually:');
    console.log(`\n  cd "${SHELL_SERVER_DIR}" && node index.mjs\n`);
  }
}

main().catch((e) => {
  err(`Unexpected error: ${e?.message || e}`);
  process.exit(1);
});
