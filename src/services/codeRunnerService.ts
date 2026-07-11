/**
 * codeRunnerService.ts — Multi-language Code Execution via Judge0 (proxied through Puter Worker)
 *
 * Runs code in 60+ languages (Java, C++, Go, Rust, Python, JS, etc.) using a
 * **self-hosted Judge0 CE** instance proxied through a **Puter Worker**.
 *
 * The Puter Worker holds the Judge0 auth token server-side so it never
 * leaks to the client bundle. All requests go through the Worker.
 *
 * ## Architecture
 *   Browser (this service)  →  Puter Worker (judge0-proxy)  →  Judge0 CE server
 *
 * ## Setup
 * 1. Deploy Judge0 on your server: https://github.com/judge0/judge0#deployment-via-docker
 * 2. Deploy the Puter Worker from workers/judge0-proxy.js
 * 3. Set JUDGE0_WORKER_URL below to the deployed Worker's URL
 *
 * ## Security
 * - Judge0 auth token is stored ONLY in the Worker (server-side), never in the bundle
 * - The Worker applies rate limiting (10 req/min per IP)
 * - The Judge0 server should be firewalled to only accept connections from Puter's IP range
 */

// ─── Puter Worker URL ───
// After deploying the judge0-proxy Worker, set this to its actual URL.
//
// To deploy, open browser devtools console and run:
//   const src = await fetch('/workers/judge0-proxy.js').then(r => r.text());
//   const { url } = await puter.workers.create('judge0-proxy', src);
//   console.log('Worker live at:', url);  // ← copy this URL below
//
// Or import { deployWorker } from '@/services/workerService' and use it.
const JUDGE0_WORKER_URL = '__DEPLOYED_WORKER_URL__';

/** Maximum total time to wait for execution (ms) */
const EXECUTION_TIMEOUT = 30_000;
/** Polling interval between status checks (ms) */
const POLL_INTERVAL = 500;

/** Result from a code execution request */
export interface CodeRunResult {
  success: boolean;
  /** Combined stdout + stderr output */
  output: string;
  /** Compilation/runtime error message */
  error?: string;
  /** Raw stdout from the run */
  stdout: string;
  /** Raw stderr from the run */
  stderr: string;
  /** Exit code */
  code: number;
  /** Execution duration in ms */
  durationMs: number;
}

/** Helper: decode a base64 string, returning empty string on failure */
function decodeB64(s: string | null | undefined): string {
  if (!s) return '';
  try {
    return atob(s);
  } catch {
    return s;
  }
}

/** Helper: encode a string to base64 */
function encodeB64(s: string): string {
  try {
    return btoa(s);
  } catch {
    return s;
  }
}

/** Human-readable label for a Judge0 status ID */
function statusLabel(id: number): string {
  const labels: Record<number, string> = {
    1: 'In queue',
    2: 'Processing',
    3: 'Accepted',
    4: 'Wrong answer',
    5: 'Time limit exceeded',
    6: 'Compilation error',
    7: 'Runtime error (SIGSEGV)',
    8: 'Runtime error (SIGXFSZ)',
    9: 'Runtime error (SIGFPE)',
    10: 'Runtime error (SIGABRT)',
    11: 'Runtime error (NZEC)',
    12: 'Runtime error (other)',
    13: 'Internal error',
    14: 'Exec format error',
  };
  return labels[id] || `Unknown status (${id})`;
}

/**
 * Language → Judge0 language ID mapping.
 * Judge0 uses integer IDs from the table at:
 *   https://ce.judge0.com/#status-substatus-and-language-ids
 */
const LANGUAGE_IDS: Record<string, number> = {
  // C family
  c: 50,
  cpp: 54,
  'c++': 54,
  csharp: 51,
  'c#': 51,
  cs: 51,
  objectivec: 85,
  'objective-c': 85,
  // Java
  java: 62,
  java8: 62,
  java11: 62,
  java17: 62,
  java19: 62,
  // Python
  python: 71,
  py: 71,
  python3: 71,
  python2: 70,
  // JavaScript / TypeScript
  javascript: 63,
  js: 63,
  typescript: 74,
  ts: 74,
  // Go
  go: 60,
  golang: 60,
  // Rust
  rust: 73,
  rs: 73,
  // Ruby
  ruby: 72,
  rb: 72,
  // PHP
  php: 68,
  // Swift
  swift: 76,
  // Kotlin
  kotlin: 66,
  kt: 66,
  // Scala
  scala: 80,
  // Dart
  dart: 75,
  // Lua
  lua: 77,
  // R
  r: 78,
  rscript: 78,
  // Perl
  perl: 79,
  pl: 79,
  // Bash / Shell
  bash: 87,
  sh: 87,
  // SQL
  sql: 82,
  // Other JVM
  groovy: 81,
  clojure: 52,
  clj: 52,
  cljs: 52,
  // Functional
  elixir: 57,
  exs: 57,
  erlang: 58,
  erl: 58,
  haskell: 61,
  hs: 61,
  ocaml: 83,
  ml: 83,
  // Systems
  nim: 84,
  pascal: 84,
  // Other
  julia: 67,
  prolog: 69,
  html: 63,
  css: 63,
};

/** Languages that Judge0 supports */
export function isJudge0Supported(language: string): boolean {
  return !!LANGUAGE_IDS[language.toLowerCase()];
}

/**
 * Extract the public class name from Java code for the filename.
 * Returns 'Main' as fallback.
 */
function getJavaClassName(code: string): string {
  const match = code.match(/public\s+class\s+(\w+)/);
  return match?.[1] || 'Main';
}

/**
 * Execute code via the Puter Worker → Judge0 proxy.
 *
 * The Worker handles:
 *   - Rate limiting (10 req/min per IP)
 *   - Judge0 auth token injection (server-side only)
 *   - Forwarding to the self-hosted Judge0 instance
 *
 * All data is base64-encoded for transit through the Worker (matches
 * Judge0's base64_encoded=true mode).
 *
 * @param code     - The source code to execute
 * @param language - Language identifier (java, cpp, go, python, etc.)
 * @param filename - Optional filename (used as class name for Java)
 * @param signal   - Optional AbortSignal for cancellation
 * @returns CodeRunResult with stdout, stderr, exit code, and error info
 */
export async function runCode(
  code: string,
  language: string,
  filename?: string,
  signal?: AbortSignal,
): Promise<CodeRunResult> {
  const startTime = performance.now();

  // --- Step 1: Resolve language ID ---
  const langId = LANGUAGE_IDS[language.toLowerCase()];
  if (!langId) {
    return {
      success: false,
      output: '',
      error: `Language "${language}" is not supported by the code execution service.`,
      stdout: '',
      stderr: '',
      code: 1,
      durationMs: Math.round(performance.now() - startTime),
    };
  }

  // --- Step 2: Determine filename for context ---
  let fileName = filename || 'script';
  if (langId === 62) {
    const className = getJavaClassName(code);
    fileName = `${className}.java`;
  } else if (!fileName.includes('.')) {
    const extMap: Record<number, string> = {
      50: '.c', 54: '.cpp', 51: '.cs', 62: '.java',
      71: '.py', 63: '.js', 74: '.ts', 60: '.go',
      73: '.rs', 72: '.rb', 68: '.php', 76: '.swift',
      66: '.kt', 80: '.scala', 75: '.dart', 77: '.lua',
      78: '.r', 79: '.pl', 87: '.sh',
    };
    fileName += extMap[langId] || '.txt';
  }

  // --- Step 3: Submit to the Puter Worker (which proxies to Judge0) ---
  const workerUrl = JUDGE0_WORKER_URL.replace(/\/+$/, '');

  async function submit(): Promise<{ token: string }> {
    const res = await fetch(`${workerUrl}/api/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source_code: encodeB64(code),
        language_id: langId,
        stdin: '',
      }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      const errMsg = body.error || body.message || `HTTP ${res.status}`;
      throw new Error(`Submission failed: ${errMsg}`);
    }
    return res.json();
  }

  // --- Step 4: Poll for results via the Worker ---
  async function poll(token: string, abortSignal: AbortSignal): Promise<any> {
    const deadline = Date.now() + EXECUTION_TIMEOUT;

    while (Date.now() < deadline) {
      abortSignal.throwIfAborted();

      const res = await fetch(`${workerUrl}/api/status?token=${encodeURIComponent(token)}`);

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const errMsg = body.error || `HTTP ${res.status}`;
        throw new Error(`Status check failed: ${errMsg}`);
      }

      const data = await res.json();

      // Decode base64 fields from Judge0 (Worker passes them through raw)
      if (data.stdout) data.stdout = decodeB64(data.stdout);
      if (data.stderr) data.stderr = decodeB64(data.stderr);
      if (data.compile_output) data.compile_output = decodeB64(data.compile_output);
      if (data.message) data.message = decodeB64(data.message);

      // status.id === 3 means Accepted (completed)
      if (data.status?.id === 3) {
        return data;
      }

      // Terminal error statuses
      if (data.status?.id === 6) {
        return { ...data, _compileError: true };
      }
      if (data.status && data.status.id >= 4 && data.status.id <= 14) {
        return data;
      }

      // Still in queue / processing — wait and retry
      await new Promise(r => setTimeout(r, POLL_INTERVAL));
    }

    throw new Error('Execution timed out');
  }

  // --- Step 5: Orchestrate with timeout + abort handling ---
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), EXECUTION_TIMEOUT + 2000);

    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });

    const { token } = await submit();
    const result = await poll(token, controller.signal);

    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onAbort);

    const durationMs = Math.round(performance.now() - startTime);

    // Extract outputs (already decoded from base64 in poll())
    const stdout = (result.stdout || '').trim();
    const stderr = (result.stderr || '').trim();
    const compileOutput = (result.compile_output || '').trim();
    const message = (result.message || '').trim();
    const statusId = result.status?.id || 0;
    const exitCode = result.exit_code ?? 0;

    const hasCompileError = result._compileError || statusId === 6;
    const hasRuntimeError = statusId >= 4 && statusId <= 14 && statusId !== 6;

    // Build combined output
    const parts: string[] = [];
    if (compileOutput) parts.push(compileOutput);
    if (stdout) parts.push(stdout);
    if (stderr && !hasCompileError) parts.push(stderr);
    const output = parts.join('\n');

    // Build error message
    let error: string | undefined;
    if (hasCompileError) {
      error = `Compilation error:\n${compileOutput || stderr || 'Unknown compilation error'}`;
    } else if (hasRuntimeError) {
      const label = statusLabel(statusId);
      error = `${label}${stderr ? `:\n${stderr}` : ''}${message ? `\n${message}` : ''}`;
    } else if (statusId === 5) {
      error = 'Time limit exceeded';
    } else if (statusId === 13) {
      error = `Internal server error: ${message || 'Unknown error'}`;
    }

    const success = !hasCompileError && !hasRuntimeError && exitCode === 0;

    return {
      success,
      output: output.trim(),
      error: error ? error.trim() : undefined,
      stdout,
      stderr: hasCompileError ? compileOutput : stderr,
      code: exitCode,
      durationMs,
    };
  } catch (err: any) {
    const durationMs = Math.round(performance.now() - startTime);

    if (err?.name === 'AbortError' || err?.message?.includes('timed out') || err?.message?.includes('Timed out')) {
      return {
        success: false,
        output: '',
        error: 'Execution timed out after 30 seconds. The server may be overloaded.',
        stdout: '',
        stderr: '',
        code: 1,
        durationMs,
      };
    }

    if (err?.message?.includes('Failed to fetch') || err?.message?.includes('NetworkError')) {
      return {
        success: false,
        output: '',
        error: `Cannot connect to the code execution Worker at ${workerUrl}. Make sure the Puter Worker is deployed.`,
        stdout: '',
        stderr: '',
        code: 1,
        durationMs,
      };
    }

    return {
      success: false,
      output: '',
      error: `Execution failed: ${err?.message || 'Unknown error'}`,
      stdout: '',
      stderr: '',
      code: 1,
      durationMs,
    };
  }
}
