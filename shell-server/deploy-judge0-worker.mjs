#!/usr/bin/env node
/**
 * deploy-judge0-worker.mjs — Deploy the judge0-proxy Worker to Puter
 *
 * Uses @heyputer/puter.js with token-based auth so this can run from any
 * Node.js environment — no browser DevTools needed.
 *
 * Usage:
 *   PUTER_AUTH_TOKEN=your_token node deploy-judge0-worker.mjs
 *   PUTER_AUTH_TOKEN=your_token node deploy-judge0-worker.mjs --source workers/judge0-proxy.js --name judge0-proxy
 *
 * Prerequisites:
 *   1. A Puter account with Workers API access
 *   2. Your Puter auth token (from puter.com settings or browser DevTools:
 *      localStorage.getItem('puter_token'))
 *   3. npm install @heyputer/puter.js (or this script auto-installs it)
 *
 * What this does:
 *   1. Installs @heyputer/puter.js if not already present
 *   2. Reads the Judge0 Worker source file
 *   3. Writes it to Puter FS
 *   4. Deploys it as a Puter Worker
 *   5. Prints the Worker URL to update codeRunnerService.ts
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const DEFAULT_SOURCE = resolve(__dirname, '..', 'workers', 'judge0-proxy.js');
const DEFAULT_NAME = 'judge0-proxy';

// ─── Colors ───

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
};

function log(msg)  { console.log(`${C.dim}│${C.reset} ${msg}`); }
function step(msg) { console.log(`\n${C.bold}${C.cyan}◆${C.reset} ${C.bold}${msg}${C.reset}`); }
function ok(msg)   { console.log(`  ${C.green}✔${C.reset} ${msg}`); }
function warn(msg) { console.log(`  ${C.yellow}⚠${C.reset} ${msg}`); }
function fail(msg) { console.log(`  ${C.red}✖${C.reset} ${msg}`); }

function run(cmd, opts = {}) {
  try {
    const stdout = execSync(cmd, {
      encoding: 'utf-8',
      maxBuffer: 10 * 1024 * 1024,
      timeout: opts.timeout || 60000,
      windowsHide: true,
      ...opts,
    });
    return { stdout: stdout.trim(), exitCode: 0 };
  } catch (err) {
    return {
      stdout: (err.stdout || '').toString().trim(),
      stderr: (err.stderr || '').toString().trim(),
      exitCode: err.status ?? 1,
    };
  }
}

// ─── Main ───

async function main() {
  const args = process.argv.slice(2);
  const help = args.includes('--help') || args.includes('-h');

  let sourcePath = DEFAULT_SOURCE;
  let workerName = DEFAULT_NAME;

  // Parse --source and --name
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--source' && args[i + 1]) sourcePath = resolve(args[++i]);
    if (args[i] === '--name' && args[i + 1]) workerName = args[++i];
  }

  if (help) {
    console.log(`
${C.bold}Usage:${C.reset}  PUTER_AUTH_TOKEN=<token> node deploy-judge0-worker.mjs [options]

${C.bold}Options:${C.reset}
  --source <path>   Path to the Worker source JS file (default: workers/judge0-proxy.js)
  --name <name>     Worker name on Puter (default: judge0-proxy)
  --help            Show this help message

${C.bold}Environment:${C.reset}
  PUTER_AUTH_TOKEN  Your Puter API auth token (required)

${C.bold}Example:${C.reset}
  PUTER_AUTH_TOKEN=abc123 node deploy-judge0-worker.mjs
`);
    process.exit(0);
  }

  console.log(`\n${C.bold}${C.cyan}╔════════════════════════════════════════╗${C.reset}`);
  console.log(`${C.bold}${C.cyan}║${C.reset}  ${C.bold}Judge0 Worker Deployer${C.reset}              ${C.bold}${C.cyan}║${C.reset}`);
  console.log(`${C.bold}${C.cyan}╚════════════════════════════════════════╝${C.reset}\n`);

  // ── Check auth token ──
  const authToken = process.env.PUTER_AUTH_TOKEN;
  if (!authToken) {
    fail('PUTER_AUTH_TOKEN environment variable is required.');
    log('');
    log('Get your token from the browser DevTools console:');
    log('  localStorage.getItem(\'puter_token\')');
    log('');
    log('Then re-run:');
    log('  PUTER_AUTH_TOKEN=<token> node deploy-judge0-worker.mjs');
    process.exit(1);
  }
  ok('Auth token found.');

  // ── Check source file exists ──
  step(`Reading Worker source from: ${sourcePath}`);
  if (!existsSync(sourcePath)) {
    fail(`Source file not found: ${sourcePath}`);
    process.exit(1);
  }
  const workerCode = readFileSync(sourcePath, 'utf-8');
  ok(`Read ${workerCode.length} bytes`);

  // ── Check @heyputer/puter.js is installed, install if not ──
  step('Checking @heyputer/puter.js dependency...');
  const checkResult = run('node -e "require.resolve(\'@heyputer/puter.js\')"');
  if (checkResult.exitCode !== 0) {
    log('Not found — installing...');
    const installResult = run('npm install --no-save @heyputer/puter.js', { timeout: 60000 });
    if (installResult.exitCode !== 0) {
      fail('Failed to install @heyputer/puter.js');
      log(installResult.stderr);
      process.exit(1);
    }
    ok('Installed @heyputer/puter.js');
  } else {
    ok('@heyputer/puter.js is available');
  }

  // ── Write source to Puter FS and deploy ──
  step('Initializing Puter client...');
  const { init } = await import('@heyputer/puter.js/src/init.cjs');
  const puter = init(authToken);

  // Write source file to Puter FS
  const fsPath = `workers/${workerName}.js`;
  step(`Writing source to Puter FS: ${fsPath}`);
  await puter.fs.write(fsPath, workerCode);
  ok(`File written to: ${fsPath}`);

  // Deploy the Worker
  step(`Deploying worker: ${workerName}...`);
  try {
    const result = await puter.workers.create(workerName, fsPath);
    const workerUrl = result.url?.startsWith('http') ? result.url : `https://${result.url}`;

    ok(`Worker deployed!`);
    console.log('');
    log(`  ${C.bold}Name:${C.reset}       ${workerName}`);
    log(`  ${C.bold}URL:${C.reset}         ${workerUrl}`);
    log(`  ${C.bold}Source:${C.reset}      puter:${fsPath}`);
    console.log('');

    // ── Print update instructions ──
    step('Next step: Update codeRunnerService.ts');
    log('Set this URL in src/services/codeRunnerService.ts:');
    log('');
    log(`  ${C.bold}${C.cyan}const JUDGE0_WORKER_URL = '${workerUrl}';${C.reset}`);
    log('');
    log('Then test with a Java Hello World:');
    log('');
    log('  const { runCode } = await import(\'@/services/codeRunnerService\');');
    log('  const result = await runCode(');
    log('    \'public class HelloWorld { public static void main(String[] args) { System.out.println("Hello, World!"); } }\',');
    log('    \'java\'');
    log('  );');
    log('');
    log(`  console.log(result.output);  // → "Hello, World!"`);

    return workerUrl;
  } catch (err) {
    // If worker already exists, try updating it by re-writing the source
    if (err?.message?.includes('already exists') || err?.message?.includes('exists')) {
      warn('Worker already exists — updating by re-deploying...');
      const result = await puter.workers.create(workerName, fsPath);
      const workerUrl = result.url?.startsWith('http') ? result.url : `https://${result.url}`;
      ok(`Worker updated: ${workerUrl}`);
      return workerUrl;
    }
    throw err;
  }
}

main().catch(err => {
  console.error(`\n${C.red}${C.bold}✖ Error:${C.reset} ${err.message}`);
  process.exit(1);
});
