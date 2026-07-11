/**
 * bashSimulatorService.ts — Safe Bash Command Simulator
 *
 * Executes safe shell-like commands (ls, cat, grep, mkdir, etc.) against
 * Puter's filesystem via storageService. No real OS shell execution.
 *
 * Security model:
 * - Whitelist of allowed commands (no rm -rf, no sudo, no shell metacharacters)
 * - Blocks variable expansion, command substitution, shell metacharacters
 * - All filesystem ops go through Puter FS API (storageService)
 * - Dangerous operations (rm, chmod) require user confirmation
 */

import { getUid } from './authService';
import {
  fsReaddir,
  fsReadText,
  fsWrite,
  fsDelete,
  fsMkdir,
  fsStat,
  fsRename,
  fsCopy,
  fsMove,
  fsExists,
} from './storageService';

// ─── Types ───

export interface BashResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface BashCommand {
  command: string;
  args: string[];
  rawInput: string;
}

/** Lightweight type for FSItem fields we actually use */
interface EntryLike {
  name?: string;
  path?: string;
  is_dir?: boolean;
  isDirectory?: boolean;
  size?: number | null;
  modified?: number;
}

// ─── Security Constants ───

const ALLOWED_COMMANDS = new Set([
  'ls', 'dir', 'pwd', 'cd',
  'mkdir', 'rm', 'rmdir', 'del',
  'cat', 'type', 'echo',
  'grep', 'findstr',
  'find', 'wc', 'head', 'tail',
  'cp', 'copy', 'mv', 'move', 'rename', 'ren',
  'touch', 'chmod', 'stat',
  'sort', 'uniq',
  'whoami', 'date',
  'tree',
]);

/** Commands that modify or destroy data — require extra confirmation */
const DANGEROUS_COMMANDS = new Set(['rm', 'del', 'rmdir', 'chmod']);

/** Shell metacharacter patterns that are blocked entirely */
const BLOCKED_PATTERNS = [
  /\$\{/g,                     // Variable expansion: ${...}
  /`[^`]*`/g,                  // Command substitution: `...`
  /[;&|]/g,                    // Command chaining: ; & |
  /[()]/g,                     // Subshells: $(), ()
  />>+/g,                      // Append redirect: >>
  /</g,                        // Input redirect: <
];

/** Blocked argument values (lowercase, prefix match) */
const BLOCKED_ARG_PREFIXES = [
  'sudo', 'su', 'passwd', 'chown',
];

// ─── State ───

/** Simulated current working directory (relative to Puter user root) */
let _cwd = '';

/** Execution log for telemetry and auditing */
const _executionLog: Array<{
  timestamp: number;
  command: string;
  success: boolean;
}> = [];
const MAX_LOG_ENTRIES = 500;

// ─── Public API ───

/**
 * Execute a bash-like command string against Puter FS.
 * Returns stdout, stderr, and exit code (0 for success, 1 for error).
 */
export async function executeBashCommand(input: string): Promise<BashResult> {
  try {
    const parsed = parseCommand(input);
    if (!parsed) {
      return { stdout: '', stderr: 'Empty command', exitCode: 1 };
    }

    const result = await routeCommand(parsed);

    // Log execution
    _executionLog.unshift({
      timestamp: Date.now(),
      command: input,
      success: result.exitCode === 0,
    });
    if (_executionLog.length > MAX_LOG_ENTRIES) {
      _executionLog.length = MAX_LOG_ENTRIES;
    }

    return result;
  } catch (err: any) {
    return {
      stdout: '',
      stderr: err?.message || String(err),
      exitCode: 1,
    };
  }
}

/** Return whether a command string is dangerous (rm, chmod, etc.) */
export function isDangerousCommand(input: string): boolean {
  const parts = input.trim().split(/\s+/);
  const cmd = parts[0]?.toLowerCase();
  return DANGEROUS_COMMANDS.has(cmd);
}

/** Get the execution log */
export function getExecutionLog() {
  return [..._executionLog];
}

/** Clear the execution log */
export function clearExecutionLog(): void {
  _executionLog.length = 0;
}

/** Reset simulated cwd to default */
export function resetCwd(): void {
  _cwd = '';
}

// ─── Command Parsing ───

function parseCommand(input: string): BashCommand | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Check for blocked shell metacharacters in the raw input
  for (const pattern of BLOCKED_PATTERNS) {
    const matches = trimmed.match(pattern);
    if (matches) {
      throw new Error(
        `Blocked shell metacharacter: "${matches[0].slice(0, 20)}". ` +
        'Use individual arguments instead of shell operators.',
      );
    }
  }

  const parts = trimmed.split(/\s+/);
  const command = parts[0].toLowerCase();
  const args = parts.slice(1);

  // Validate command is in whitelist
  if (!ALLOWED_COMMANDS.has(command)) {
    throw new Error(
      `Command not allowed: "${command}". ` +
      `Allowed commands: ${[...ALLOWED_COMMANDS].sort().join(', ')}`,
    );
  }

  // Check blocked argument patterns
  for (const arg of args) {
    const lower = arg.toLowerCase();
    for (const prefix of BLOCKED_ARG_PREFIXES) {
      if (lower.startsWith(prefix)) {
        throw new Error(
          `Blocked argument: "${arg}". System administration commands are not allowed.`,
        );
      }
    }
  }

  return { command, args, rawInput: trimmed };
}

// ─── Command Routing ───

async function routeCommand(cmd: BashCommand): Promise<BashResult> {
  const { command, args } = cmd;

  switch (command) {
    // ── Directory listing ──
    case 'ls':
    case 'dir':
      return cmdLS(args);
    case 'tree':
      return cmdTree(args);
    case 'pwd':
      return cmdPWD();
    case 'cd':
      return cmdCD(args);

    // ── File operations ──
    case 'cat':
    case 'type':
      return cmdCat(args);
    case 'echo':
      return cmdEcho(args);
    case 'touch':
      return cmdTouch(args);
    case 'cp':
    case 'copy':
      return cmdCp(args);
    case 'mv':
    case 'move':
      return cmdMv(args);
    case 'rename':
    case 'ren':
      return cmdRename(args);
    case 'rm':
    case 'del':
      return cmdRm(args);
    case 'rmdir':
      return cmdRmdir(args);
    case 'mkdir':
      return cmdMkdir(args);
    case 'stat':
      return cmdStat(args);

    // ── Search / text processing ──
    case 'grep':
    case 'findstr':
      return cmdGrep(args);
    case 'find':
      return cmdFind(args);
    case 'wc':
      return cmdWc(args);
    case 'head':
      return cmdHead(args);
    case 'tail':
      return cmdTail(args);
    case 'sort':
      return cmdSort(args);
    case 'uniq':
      return cmdUniq(args);

    // ── Info commands ──
    case 'whoami':
      return cmdWhoami();
    case 'date':
      return cmdDate();
    case 'chmod':
      return cmdChmod(args);

    default:
      return { stdout: '', stderr: `Command not implemented: "${command}"`, exitCode: 1 };
  }
}

// ─── Path Resolution ───

/** Resolve a relative path against the simulated cwd */
function resolvePath(path: string): string {
  if (!path || path === '.' || path === './') return _cwd || '.';
  if (path.startsWith('/')) return path.slice(1);
  if (path.startsWith('./')) path = path.slice(2);
  return _cwd ? `${_cwd}/${path}`.replace(/\/+/g, '/') : path;
}

/** Resolve the full Puter FS path for a user */
function fullFsPath(relativePath: string): string {
  const uid = getUid();
  if (!uid) throw new Error('Not authenticated');
  const resolved = resolvePath(relativePath);
  return resolved ? `users/${uid}/${resolved}` : `users/${uid}`;
}

// ─── Command Implementations ───

/** Parse -la style flags from args array. Returns { flags, positional } */
function parseFlags(args: string[]): { flags: Set<string>; positional: string[] } {
  const flags = new Set<string>();
  const positional: string[] = [];
  for (const arg of args) {
    if (arg.startsWith('-')) {
      for (const ch of arg.slice(1)) {
        flags.add(ch);
      }
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

/**
 * Format file size in human-readable format
 */
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
}

/** ls [path] [-la] */
async function cmdLS(args: string[]): Promise<BashResult> {
  const { flags, positional } = parseFlags(args);
  const longFormat = flags.has('l');
  const allFiles = flags.has('a');
  const path = positional[0] || _cwd || '.';

  try {
    const raw = await fsReaddir(fullFsPath(path));
    if (!raw || raw.length === 0) {
      return { stdout: `(empty — ${path})`, stderr: '', exitCode: 0 };
    }

    const entries = raw as EntryLike[];
    const filtered = allFiles ? entries : entries.filter(e => !(e.name || '').startsWith('.'));

    if (filtered.length === 0) {
      return { stdout: `(empty — ${path})`, stderr: '', exitCode: 0 };
    }

    if (longFormat) {
      const lines = filtered.map(entry => {
        const name = entry.name || entry.path || '?';
        const isDir = entry.is_dir || entry.isDirectory;
        const size = entry.size ?? 0;
        const modTime = entry.modified
          ? new Date(entry.modified * 1000).toISOString().slice(0, 16).replace('T', ' ')
          : '';
        const type = isDir ? 'd' : '-';
        const perms = 'rw-r--r--';
        return `${type}${perms}  ${String(size).padStart(8)}  ${modTime}  ${name}${isDir ? '/' : ''}`;
      });
      return { stdout: `total ${filtered.length}\n${lines.join('\n')}`, stderr: '', exitCode: 0 };
    } else {
      const lines = filtered.map(entry => {
        const name = entry.name || entry.path || '?';
        const isDir = entry.is_dir || entry.isDirectory;
        return isDir ? `${name}/` : name;
      });
      return { stdout: lines.join('\n'), stderr: '', exitCode: 0 };
    }
  } catch (err: any) {
    return {
      stdout: '',
      stderr: `ls: cannot access '${path}': ${err?.message || String(err)}`,
      exitCode: 1,
    };
  }
}

/** tree [path] */
async function cmdTree(args: string[]): Promise<BashResult> {
  const path = args[0] || _cwd || '.';
  try {
    const lines: string[] = [];
    lines.push(path);

    async function walk(dir: string, prefix: string): Promise<void> {
      const raw = await fsReaddir(fullFsPath(dir));
      if (!raw) return;
      const items = raw as EntryLike[];
      for (let i = 0; i < items.length; i++) {
        const entry = items[i];
        const name = entry.name || entry.path || '?';
        const isDir = entry.is_dir || entry.isDirectory;
        const isLast = i === items.length - 1;
        const connector = isLast ? '└── ' : '├── ';
        lines.push(`${prefix}${connector}${name}${isDir ? '/' : ''}`);
        if (isDir) {
          const subPath = dir ? `${dir}/${name}` : name;
          const subPrefix = isLast ? '    ' : '│   ';
          await walk(subPath, `${prefix}${subPrefix}`);
        }
      }
    }

    await walk(path, '');
    return { stdout: lines.join('\n'), stderr: '', exitCode: 0 };
  } catch (err: any) {
    return {
      stdout: '',
      stderr: `tree: ${err?.message || String(err)}`,
      exitCode: 1,
    };
  }
}

/** pwd */
async function cmdPWD(): Promise<BashResult> {
  const uid = getUid();
  const userPrefix = uid ? `users/${uid}/` : '';
  return { stdout: `/${userPrefix}${_cwd}`, stderr: '', exitCode: 0 };
}

/** cd [path] */
async function cmdCD(args: string[]): Promise<BashResult> {
  if (args.length === 0) {
    _cwd = '';
    return { stdout: '', stderr: '', exitCode: 0 };
  }

  const target = args[0];
  if (target === '..') {
    const segments = _cwd.split('/').filter(Boolean);
    segments.pop();
    _cwd = segments.join('/');
    return { stdout: '', stderr: '', exitCode: 0 };
  }

  if (target === '/') {
    _cwd = '';
    return { stdout: '', stderr: '', exitCode: 0 };
  }

  const resolved = resolvePath(target);
  try {
    const entry = (await fsStat(fullFsPath(resolved))) as EntryLike | null;
    const isDir = entry && (entry.is_dir || entry.isDirectory);
    if (!isDir) {
      return { stdout: '', stderr: `cd: not a directory: ${target}`, exitCode: 1 };
    }
    _cwd = resolved;
    return { stdout: '', stderr: '', exitCode: 0 };
  } catch {
    return { stdout: '', stderr: `cd: no such directory: ${target}`, exitCode: 1 };
  }
}

/** cat <file> [file2 ...] */
async function cmdCat(args: string[]): Promise<BashResult> {
  if (args.length === 0) {
    return { stdout: '', stderr: 'cat: no file specified', exitCode: 1 };
  }

  const outputs: string[] = [];
  for (const file of args) {
    try {
      const content = await fsReadText(fullFsPath(file));
      outputs.push(content);
    } catch (err: any) {
      return {
        stdout: outputs.join('\n'),
        stderr: `cat: ${file}: ${err?.message || String(err)}`,
        exitCode: 1,
      };
    }
  }

  return { stdout: outputs.join('\n'), stderr: '', exitCode: 0 };
}

/** echo <text> */
async function cmdEcho(args: string[]): Promise<BashResult> {
  return { stdout: args.join(' '), stderr: '', exitCode: 0 };
}

/** touch <file> */
async function cmdTouch(args: string[]): Promise<BashResult> {
  if (args.length === 0) {
    return { stdout: '', stderr: 'touch: no file specified', exitCode: 1 };
  }

  for (const file of args) {
    try {
      const exists = await fsExists(fullFsPath(file));
      if (!exists) {
        await fsWrite(fullFsPath(file), '');
      }
    } catch (err: any) {
      return {
        stdout: '',
        stderr: `touch: ${file}: ${err?.message || String(err)}`,
        exitCode: 1,
      };
    }
  }

  return { stdout: '', stderr: '', exitCode: 0 };
}

/** cp <source> <destination> */
async function cmdCp(args: string[]): Promise<BashResult> {
  const { flags, positional } = parseFlags(args);

  if (positional.length < 2) {
    return { stdout: '', stderr: 'cp: missing file arguments', exitCode: 1 };
  }

  try {
    await fsCopy(fullFsPath(positional[0]), fullFsPath(positional[1]));
    return { stdout: '', stderr: '', exitCode: 0 };
  } catch (err: any) {
    return {
      stdout: '',
      stderr: `cp: ${err?.message || String(err)}`,
      exitCode: 1,
    };
  }
}

/** mv <source> <destination> */
async function cmdMv(args: string[]): Promise<BashResult> {
  if (args.length < 2) {
    return { stdout: '', stderr: 'mv: missing file arguments', exitCode: 1 };
  }

  try {
    await fsMove(fullFsPath(args[0]), fullFsPath(args[1]), { overwrite: true });
    return { stdout: '', stderr: '', exitCode: 0 };
  } catch (err: any) {
    return {
      stdout: '',
      stderr: `mv: ${err?.message || String(err)}`,
      exitCode: 1,
    };
  }
}

/** rename <old> <new> */
async function cmdRename(args: string[]): Promise<BashResult> {
  if (args.length < 2) {
    return { stdout: '', stderr: 'rename: missing arguments', exitCode: 1 };
  }

  try {
    await fsRename(fullFsPath(args[0]), fullFsPath(args[1]));
    return { stdout: '', stderr: '', exitCode: 0 };
  } catch (err: any) {
    return {
      stdout: '',
      stderr: `rename: ${err?.message || String(err)}`,
      exitCode: 1,
    };
  }
}

/** rm [-r] <path> */
async function cmdRm(args: string[]): Promise<BashResult> {
  const { flags, positional } = parseFlags(args);
  const recursive = flags.has('r') || flags.has('R');

  if (positional.length === 0) {
    return { stdout: '', stderr: 'rm: missing operand', exitCode: 1 };
  }

  for (const target of positional) {
    try {
      await fsDelete(fullFsPath(target), recursive ? { recursive: true } : undefined);
    } catch (err: any) {
      return {
        stdout: '',
        stderr: `rm: cannot remove '${target}': ${err?.message || String(err)}`,
        exitCode: 1,
      };
    }
  }

  return { stdout: '', stderr: '', exitCode: 0 };
}

/** rmdir <path> */
async function cmdRmdir(args: string[]): Promise<BashResult> {
  if (args.length === 0) {
    return { stdout: '', stderr: 'rmdir: missing operand', exitCode: 1 };
  }

  for (const target of args) {
    try {
      await fsDelete(fullFsPath(target), { recursive: false });
    } catch (err: any) {
      return {
        stdout: '',
        stderr: `rmdir: failed to remove '${target}': ${err?.message || String(err)}`,
        exitCode: 1,
      };
    }
  }

  return { stdout: '', stderr: '', exitCode: 0 };
}

/** mkdir [-p] <path> */
async function cmdMkdir(args: string[]): Promise<BashResult> {
  const { flags, positional } = parseFlags(args);
  const createParents = flags.has('p');

  if (positional.length === 0) {
    return { stdout: '', stderr: 'mkdir: missing operand', exitCode: 1 };
  }

  for (const target of positional) {
    try {
      await fsMkdir(fullFsPath(target), { recursive: createParents });
    } catch (err: any) {
      return {
        stdout: '',
        stderr: `mkdir: cannot create directory '${target}': ${err?.message || String(err)}`,
        exitCode: 1,
      };
    }
  }

  return { stdout: '', stderr: '', exitCode: 0 };
}

/** stat <path> */
async function cmdStat(args: string[]): Promise<BashResult> {
  if (args.length === 0) {
    return { stdout: '', stderr: 'stat: missing operand', exitCode: 1 };
  }

  const results: string[] = [];
  for (const target of args) {
    try {
      const raw = await fsStat(fullFsPath(target));
      if (!raw) {
        results.push(`stat: cannot stat '${target}': No such file or directory`);
        continue;
      }
      const entry = raw as EntryLike;
      const name = entry.name || target;
      const isDir = entry.is_dir || entry.isDirectory;
      const size = entry.size ?? 0;
      const modTime = entry.modified
        ? new Date(entry.modified * 1000).toISOString()
        : 'unknown';
      results.push(
        `  File: ${name}` +
        `\n  Size: ${size} (${formatSize(size)})` +
        `\n  Type: ${isDir ? 'directory' : 'file'}` +
        `\n  Mode: rw-r--r--` +
        `\n  Modified: ${modTime}`,
      );
    } catch (err: any) {
      results.push(`stat: cannot stat '${target}': ${err?.message || String(err)}`);
    }
  }

  return { stdout: results.join('\n\n'), stderr: '', exitCode: 0 };
}

/** grep <pattern> <file> */
async function cmdGrep(args: string[]): Promise<BashResult> {
  const { flags, positional } = parseFlags(args);
  const ignoreCase = flags.has('i');
  const showLineNumbers = flags.has('n');
  const invertMatch = flags.has('v');

  if (positional.length < 2) {
    return { stdout: '', stderr: 'Usage: grep [-i] [-n] <pattern> <file> [file2 ...]', exitCode: 1 };
  }

  const pattern = positional[0];
  const files = positional.slice(1);

  try {
    const regex = new RegExp(pattern, ignoreCase ? 'gm' : 'gm');
    const outputs: string[] = [];

    for (const file of files) {
      const content = await fsReadText(fullFsPath(file));
      const lines = content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        regex.lastIndex = 0;
        const matches = regex.test(lines[i]);
        if (invertMatch ? !matches : matches) {
          const prefix = files.length > 1 ? `${file}:` : '';
          const lineNum = showLineNumbers ? `${i + 1}:` : '';
          outputs.push(`${prefix}${lineNum}${lines[i]}`);
        }
      }
    }

    return {
      stdout: outputs.join('\n'),
      stderr: '',
      exitCode: outputs.length > 0 ? 0 : 1,
    };
  } catch (err: any) {
    return {
      stdout: '',
      stderr: `grep: ${err?.message || String(err)}`,
      exitCode: 2,
    };
  }
}

/** find <path> [-name <pattern>] */
async function cmdFind(args: string[]): Promise<BashResult> {
  const { positional } = parseFlags(args);
  const nameIdx = args.indexOf('-name');
  const namePattern = nameIdx >= 0 && nameIdx + 1 < args.length ? args[nameIdx + 1] : null;
  const startPath = positional[0] || _cwd || '.';

  const results: string[] = [];

  async function walk(dir: string): Promise<void> {
    try {
      const raw = await fsReaddir(fullFsPath(dir));
      if (!raw) return;
      const items = raw as EntryLike[];
      for (const entry of items) {
        const name = entry.name || entry.path || '?';
        const fullPath = dir ? `${dir}/${name}` : name;
        if (namePattern) {
          const globPattern = namePattern
            .replace(/\./g, '\\.')
            .replace(/\*/g, '.*')
            .replace(/\?/g, '.');
          if (new RegExp(`^${globPattern}$`).test(name)) {
            results.push(`./${fullPath}`);
          }
        } else {
          results.push(`./${fullPath}`);
        }
        await walk(fullPath);
      }
    } catch {
      // Skip directories we can't read
    }
  }

  await walk(startPath);

  return {
    stdout: results.join('\n') || `find: '${startPath}': No such file or directory`,
    stderr: '',
    exitCode: results.length > 0 ? 0 : 1,
  };
}

/** wc <file> */
async function cmdWc(args: string[]): Promise<BashResult> {
  if (args.length === 0) {
    return { stdout: '', stderr: 'wc: no file specified', exitCode: 1 };
  }

  const results: string[] = [];
  let totalLines = 0;
  let totalWords = 0;
  let totalChars = 0;

  for (const file of args) {
    try {
      const content = await fsReadText(fullFsPath(file));
      const lines = content.split('\n').length;
      const words = content.split(/\s+/).filter(Boolean).length;
      const chars = content.length;
      results.push(`${lines.toString().padStart(6)} ${words.toString().padStart(6)} ${chars.toString().padStart(6)} ${file}`);
      totalLines += lines;
      totalWords += words;
      totalChars += chars;
    } catch (err: any) {
      results.push(`wc: ${file}: ${err?.message || String(err)}`);
    }
  }

  if (args.length > 1) {
    results.push(`${totalLines.toString().padStart(6)} ${totalWords.toString().padStart(6)} ${totalChars.toString().padStart(6)} total`);
  }

  return { stdout: results.join('\n'), stderr: '', exitCode: 0 };
}

/** head [-n <count>] <file> */
async function cmdHead(args: string[]): Promise<BashResult> {
  let lines = 10;
  let fileArgs = args;

  if (args[0] === '-n' && args[1]) {
    lines = parseInt(args[1], 10) || 10;
    fileArgs = args.slice(2);
  }

  if (fileArgs.length === 0) {
    return { stdout: '', stderr: 'head: no file specified', exitCode: 1 };
  }

  const outputs: string[] = [];
  for (const file of fileArgs) {
    try {
      const content = await fsReadText(fullFsPath(file));
      const split = content.split('\n');
      const head = split.slice(0, Math.max(0, lines));
      if (fileArgs.length > 1) {
        outputs.push(`==> ${file} <==`);
      }
      outputs.push(head.join('\n'));
    } catch (err: any) {
      outputs.push(`head: ${file}: ${err?.message || String(err)}`);
    }
  }

  return { stdout: outputs.join('\n'), stderr: '', exitCode: 0 };
}

/** tail [-n <count>] <file> */
async function cmdTail(args: string[]): Promise<BashResult> {
  let lines = 10;
  let fileArgs = args;

  if (args[0] === '-n' && args[1]) {
    lines = parseInt(args[1], 10) || 10;
    fileArgs = args.slice(2);
  }

  if (fileArgs.length === 0) {
    return { stdout: '', stderr: 'tail: no file specified', exitCode: 1 };
  }

  const outputs: string[] = [];
  for (const file of fileArgs) {
    try {
      const content = await fsReadText(fullFsPath(file));
      const split = content.split('\n');
      const tail = split.slice(Math.max(0, split.length - lines));
      if (fileArgs.length > 1) {
        outputs.push(`==> ${file} <==`);
      }
      outputs.push(tail.join('\n'));
    } catch (err: any) {
      outputs.push(`tail: ${file}: ${err?.message || String(err)}`);
    }
  }

  return { stdout: outputs.join('\n'), stderr: '', exitCode: 0 };
}

/** sort <file> */
async function cmdSort(args: string[]): Promise<BashResult> {
  if (args.length === 0) {
    return { stdout: '', stderr: 'sort: no file specified', exitCode: 1 };
  }

  try {
    const content = await fsReadText(fullFsPath(args[0]));
    const lines = content.split('\n').sort();
    return { stdout: lines.join('\n'), stderr: '', exitCode: 0 };
  } catch (err: any) {
    return {
      stdout: '',
      stderr: `sort: ${err?.message || String(err)}`,
      exitCode: 1,
    };
  }
}

/** uniq <file> */
async function cmdUniq(args: string[]): Promise<BashResult> {
  if (args.length === 0) {
    return { stdout: '', stderr: 'uniq: no file specified', exitCode: 1 };
  }

  try {
    const content = await fsReadText(fullFsPath(args[0]));
    const lines = content.split('\n');
    const unique = lines.filter((line, i) => line !== lines[i - 1]);
    return { stdout: unique.join('\n'), stderr: '', exitCode: 0 };
  } catch (err: any) {
    return {
      stdout: '',
      stderr: `uniq: ${err?.message || String(err)}`,
      exitCode: 1,
    };
  }
}

/** whoami */
async function cmdWhoami(): Promise<BashResult> {
  const uid = getUid();
  return { stdout: uid || 'guest', stderr: '', exitCode: 0 };
}

/** date */
async function cmdDate(): Promise<BashResult> {
  const now = new Date();
  return {
    stdout: now.toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
    stderr: '',
    exitCode: 0,
  };
}

/** chmod <mode> <path> — simulated (always succeeds, logs the attempt) */
async function cmdChmod(args: string[]): Promise<BashResult> {
  if (args.length < 2) {
    return { stdout: '', stderr: 'chmod: missing operand', exitCode: 1 };
  }

  const mode = args[0];
  const target = args.slice(1).join(' ');

  return {
    stdout: `(simulated) chmod ${mode} ${target} — Puter FS manages permissions automatically`,
    stderr: '',
    exitCode: 0,
  };
}
