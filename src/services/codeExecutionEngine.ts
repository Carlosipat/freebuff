/**
 * codeExecutionEngine.ts — Sandboxed Code Execution Engine
 *
 * Runs JavaScript/TypeScript in a Web Worker sandbox and Python via Pyodide (WASM).
 * Inspired by Claude Code's task execution system.
 *
 * Features:
 * - JS/TS: Web Worker sandbox with console capture and timeout
 * - Python: Pyodide WASM-based runtime with console capture
 * - HTML: Renders in srcdoc iframe (reuses previewEngine patterns)
 * - Cancellation via AbortSignal
 * - Execution history per session
 */

import type { CodeExecutionResult, ExecutionLogEntry, ExecutionRequest, ExecutableLanguage } from '@/types';

// ─── Constants ───
const JS_TIMEOUT_MS = 10_000;
const PYTHON_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_LENGTH = 50_000; // chars

// ─── Execution History (per-session, in-memory) ───
interface HistoryEntry {
  id: string;
  code: string;
  language: ExecutableLanguage;
  result: CodeExecutionResult;
  logs: ExecutionLogEntry[];
  timestamp: number;
}

const executionHistory = new Map<string, HistoryEntry[]>();

export function getExecutionHistory(sessionId: string): HistoryEntry[] {
  return executionHistory.get(sessionId) || [];
}

export function addToHistory(sessionId: string, entry: HistoryEntry): void {
  const history = executionHistory.get(sessionId) || [];
  history.unshift(entry);
  if (history.length > 50) history.length = 50; // cap
  executionHistory.set(sessionId, history);
}

export function clearHistory(sessionId: string): void {
  executionHistory.delete(sessionId);
}

// ─── Worker Blob URL Cache ───
let workerUrl: string | null = null;

function getWorkerUrl(): string {
  if (workerUrl) return workerUrl;

  const workerCode = `
    self.onmessage = function(e) {
      var data = e.data;
      var code = data.code;
      var logs = [];
      var startTime = performance.now();

      function formatValue(v) {
        if (v === null) return 'null';
        if (v === undefined) return 'undefined';
        if (typeof v === 'string') return v;
        if (typeof v === 'number') return String(v);
        if (typeof v === 'boolean') return String(v);
        if (typeof v === 'function') return '[Function: ' + (v.name || 'anonymous') + ']';
        try { return JSON.stringify(v, null, 2); }
        catch { return String(v); }
      }

      var origConsole = {
        log: self.console.log,
        error: self.console.error,
        warn: self.console.warn,
        info: self.console.info
      };

      self.console.log = function() {
        var args = Array.from(arguments).map(formatValue).join(' ');
        logs.push({ type: 'log', text: args, timestamp: Date.now() });
        origConsole.log.apply(self.console, arguments);
      };
      self.console.error = function() {
        var args = Array.from(arguments).map(formatValue).join(' ');
        logs.push({ type: 'error', text: args, timestamp: Date.now() });
        origConsole.error.apply(self.console, arguments);
      };
      self.console.warn = function() {
        var args = Array.from(arguments).map(formatValue).join(' ');
        logs.push({ type: 'warn', text: args, timestamp: Date.now() });
        origConsole.warn.apply(self.console, arguments);
      };
      self.console.info = function() {
        var args = Array.from(arguments).map(formatValue).join(' ');
        logs.push({ type: 'info', text: args, timestamp: Date.now() });
        origConsole.info.apply(self.console, arguments);
      };

      try {
        var result;
        if (data.tsTranspile) {
          // For TypeScript, use Function constructor after transpilation hint
          // (actual TS transpilation happens on the main thread)
          result = new Function(code)();
        } else {
          result = new Function(code)();
        }
        var duration = performance.now() - startTime;

        if (result !== undefined) {
          logs.push({ type: 'result', text: '=> ' + formatValue(result), timestamp: Date.now() });
        }

        self.postMessage({
          success: true,
          logs: logs,
          durationMs: Math.round(duration),
          output: logs.map(function(l) { return l.text; }).join('\\n')
        });
      } catch (err) {
        var duration = performance.now() - startTime;
        var errMsg = err.message || String(err);
        logs.push({ type: 'error', text: 'Error: ' + errMsg, timestamp: Date.now() });

        self.postMessage({
          success: false,
          logs: logs,
          durationMs: Math.round(duration),
          error: errMsg,
          output: logs.map(function(l) { return l.text; }).join('\\n')
        });
      }
    };
  `;

  const blob = new Blob([workerCode], { type: 'application/javascript' });
  workerUrl = URL.createObjectURL(blob);
  return workerUrl;
}

// ─── Pyodide instance (lazy-loaded singleton) ───
let pyodideSingleton: any = null;
let pyodideLoadingPromise: Promise<any> | null = null;

async function getPyodide(): Promise<any> {
  if (pyodideSingleton) return pyodideSingleton;
  if (pyodideLoadingPromise) return pyodideLoadingPromise;

  pyodideLoadingPromise = (async () => {
    try {
      // Load Pyodide from CDN
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/pyodide/v0.25.0/full/pyodide.js';
      script.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load Pyodide script'));
        document.head.appendChild(script);
      });

      const pyodide = await (window as any).loadPyodide({
        indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.25.0/full/',
      });

      pyodideSingleton = pyodide;
      pyodideLoadingPromise = null;
      return pyodide;
    } catch (err) {
      pyodideLoadingPromise = null;
      throw err;
    }
  })();

  return pyodideLoadingPromise;
}

// ─── JavaScript/TypeScript execution via Web Worker ───
function executeJavaScriptInternal(code: string, signal?: AbortSignal, isTypeScript?: boolean): Promise<CodeExecutionResult> {
  return new Promise((resolve, reject) => {
    const startTime = performance.now();
    const worker = new Worker(getWorkerUrl());
    let completed = false;

    const timeoutId = setTimeout(() => {
      if (!completed) {
        completed = true;
        worker.terminate();
        const duration = performance.now() - startTime;
        resolve({
          success: false,
          output: '',
          error: 'Execution timed out after ' + (JS_TIMEOUT_MS / 1000) + 's',
          durationMs: Math.round(duration),
          lineCount: 0,
        });
      }
    }, JS_TIMEOUT_MS);

    const abortHandler = () => {
      if (!completed) {
        completed = true;
        clearTimeout(timeoutId);
        worker.terminate();
        const duration = performance.now() - startTime;
        resolve({
          success: false,
          output: '',
          error: 'Execution cancelled',
          durationMs: Math.round(duration),
          lineCount: 0,
        });
      }
    };

    if (signal) {
      if (signal.aborted) {
        abortHandler();
        return;
      }
      signal.addEventListener('abort', abortHandler, { once: true });
    }

    worker.onmessage = (e) => {
      if (completed) return;
      completed = true;
      clearTimeout(timeoutId);
      if (signal) signal.removeEventListener('abort', abortHandler);
      worker.terminate();

      const result = e.data as {
        success: boolean;
        logs: ExecutionLogEntry[];
        durationMs: number;
        output: string;
        error?: string;
      };

      const output = result.output.slice(0, MAX_OUTPUT_LENGTH);

      resolve({
        success: result.success,
        output,
        error: result.error,
        durationMs: result.durationMs,
        lineCount: result.logs.length,
      });
    };

    worker.onerror = (err) => {
      if (completed) return;
      completed = true;
      clearTimeout(timeoutId);
      if (signal) signal.removeEventListener('abort', abortHandler);
      worker.terminate();

      const duration = performance.now() - startTime;
      resolve({
        success: false,
        output: '',
        error: err.message || 'Worker error',
        durationMs: Math.round(duration),
        lineCount: 0,
      });
    };

    worker.postMessage({
      code,
      tsTranspile: !!isTypeScript,
    });
  });
}

// ─── TypeScript transpilation (use Babel standalone) ───
async function transpileTypeScript(code: string): Promise<string> {
  // Check if Babel is loaded
  if (typeof (window as any).Babel === 'undefined') {
    // Load Babel standalone
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/@babel/standalone/babel.min.js';
      script.crossOrigin = 'anonymous';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Failed to load Babel'));
      document.head.appendChild(script);
    });
  }

  const result = (window as any).Babel.transform(code, {
    presets: ['typescript'],
    filename: 'script.ts',
  });

  return result.code;
}

// ─── Python package tracking (cumulative across the page session) ───
const _installedPythonPkgs = new Set<string>();
const _pkgSubscribers = new Set<() => void>();

// Cached snapshot for useSyncExternalStore (avoids infinite re-render)
let _cachedPkgs: string[] | null = null;

/** Get the list of all Python packages installed via micropip in this session */
export function getInstalledPythonPackages(): string[] {
  if (_cachedPkgs === null) {
    _cachedPkgs = Array.from(_installedPythonPkgs).sort();
  }
  return _cachedPkgs;
}

/** Subscribe to package install changes. Returns unsubscribe function. */
export function onPkgsChange(fn: () => void): () => void {
  _pkgSubscribers.add(fn);
  return () => { _pkgSubscribers.delete(fn); };
}

function _notifyPkgChange(): void {
  _cachedPkgs = null; // Invalidate snapshot cache
  _pkgSubscribers.forEach(fn => fn());
}

// ─── Pyodide install event notifications (for UI toasts) ───
export type PyodideInstallEvent =
  | { type: 'installing'; packages: string[] }
  | { type: 'success'; packages: string[] }
  | { type: 'error'; packages: string[]; error: string };

const _installEventSubscribers = new Set<(event: PyodideInstallEvent) => void>();

export function onPyodideInstallEvent(fn: (event: PyodideInstallEvent) => void): () => void {
  _installEventSubscribers.add(fn);
  return () => { _installEventSubscribers.delete(fn); };
}

function _emitInstallEvent(event: PyodideInstallEvent): void {
  _installEventSubscribers.forEach(fn => fn(event));
}

/** Reset the installed packages tracking */
export function clearInstalledPythonPackages(): void {
  _installedPythonPkgs.clear();
  _notifyPkgChange();
}

// ─── Python stdlib modules (skip micropip install for these) ───
const PYODIDE_STDLIB_MODULES = new Set([
  'abc', 'aifc', 'argparse', 'array', 'ast', 'asynchat', 'asyncio', 'asyncore',
  'atexit', 'base64', 'bdb', 'binascii', 'binhex', 'bisect', 'builtins',
  'bz2', 'calendar', 'cgi', 'cgitb', 'chunk', 'cmath', 'cmd', 'code',
  'codecs', 'codeop', 'collections', 'colorsys', 'compileall', 'concurrent',
  'configparser', 'contextlib', 'contextvars', 'copy', 'copyreg', 'cProfile',
  'crypt', 'csv', 'ctypes', 'curses', 'dataclasses', 'datetime', 'dbm',
  'decimal', 'difflib', 'dis', 'distutils', 'doctest', 'email', 'encodings',
  'enum', 'errno', 'faulthandler', 'fcntl', 'filecmp', 'fileinput',
  'fnmatch', 'fractions', 'ftplib', 'functools', 'gc', 'getopt', 'getpass',
  'gettext', 'glob', 'graphlib', 'grp', 'gzip', 'hashlib', 'heapq', 'hmac',
  'html', 'http', 'idlelib', 'imaplib', 'imghdr', 'imp', 'importlib',
  'inspect', 'io', 'ipaddress', 'itertools', 'json', 'keyword', 'lib2to3',
  'linecache', 'locale', 'logging', 'lzma', 'mailbox', 'mailcap', 'marshal',
  'math', 'mimetypes', 'mmap', 'modulefinder', 'multiprocessing', 'netrc',
  'nis', 'nntplib', 'numbers', 'operator', 'optparse', 'os', 'ossaudiodev',
  'pathlib', 'pdb', 'pickle', 'pickletools', 'pipes', 'pkgutil', 'platform',
  'plistlib', 'poplib', 'posix', 'posixpath', 'pprint', 'profile', 'pstats',
  'pty', 'pwd', 'py_compile', 'pyclbr', 'pydoc', 'queue', 'quopri',
  'random', 're', 'readline', 'reprlib', 'resource', 'rlcompleter', 'runpy',
  'sched', 'secrets', 'select', 'selectors', 'shelve', 'shlex', 'shutil',
  'signal', 'site', 'smtpd', 'smtplib', 'sndhdr', 'socket', 'socketserver',
  'sqlite3', 'ssl', 'stat', 'statistics', 'string', 'stringprep', 'struct',
  'subprocess', 'sunau', 'symtable', 'sys', 'sysconfig', 'syslog', 'tabnanny',
  'tarfile', 'telnetlib', 'tempfile', 'termios', 'test', 'textwrap',
  'threading', 'time', 'timeit', 'tkinter', 'token', 'tokenize', 'tomllib',
  'trace', 'traceback', 'tracemalloc', 'tty', 'turtle', 'turtledemo',
  'types', 'typing', 'unicodedata', 'unittest', 'urllib', 'uu', 'uuid',
  'venv', 'warnings', 'wave', 'weakref', 'webbrowser', 'winreg', 'winsound',
  'wsgiref', 'xdrlib', 'xml', 'xmlrpc', 'zipapp', 'zipfile', 'zipimport',
  'zlib', 'zoneinfo',
]);

// ─── Pyodide-native (compiled WASM) packages loaded via loadPackage() ───
// These have C/C++/Fortran extensions compiled to WebAssembly.
// Using loadPackage() is faster and more reliable than micropip for these.
// Only canonical Pyodide package names — import aliases route to micropip.
const PYODIDE_NATIVE_PACKAGES = new Set([
  'numpy', 'scipy', 'pandas', 'matplotlib',
  'pillow', 'lxml',
  'scikit_learn',
  'opencv_python',
  'scikit_image',
  'pywavelets', 'imageio',
  'numexpr', 'bottleneck',
  'joblib', 'threadpoolctl',
  'cftime', 'netcdf4', 'h5py', 'mpi4py',
  'statsmodels',
  'dask', 'distributed',
  'numba', 'llvmlite',
  'contourpy', 'kiwisolver', 'fonttools',
  'regex',
]);

/**
 * Separate imports into Pyodide-native (loadPackage) and pure-Python (micropip).
 */
function splitPyodideImports(imports: string[]): { native: string[]; pure: string[] } {
  const native: string[] = [];
  const pure: string[] = [];
  for (const pkg of imports) {
    if (PYODIDE_NATIVE_PACKAGES.has(pkg)) {
      native.push(pkg);
    } else {
      pure.push(pkg);
    }
  }
  return { native, pure };
}

/**
 * Extract top-level module names from Python import statements.
 * Handles:
 *   import requests
 *   import requests, json
 *   import numpy as np
 *   from requests import get
 *   from requests.auth import AuthBase
 */
function extractPythonImports(code: string): string[] {
  const modules = new Set<string>();
  const lines = code.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    // Skip comments, empty lines, string literals (simple heuristic)
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('"') || trimmed.startsWith("'") || trimmed.startsWith('f"') || trimmed.startsWith("f'")) continue;

      // import foo or import foo as bar or import foo, bar
      let m = trimmed.match(/^import\s+([\w,\s]+)/);
      if (m) {
        for (const part of m[1].split(',')) {
          // Strip 'as alias', then take first dotted component
          const name = part.trim().split(/\s+as\s+/)[0].split('.')[0];
          if (name && /^\w+$/.test(name)) modules.add(name);
        }
      }

      // from foo import bar
      m = trimmed.match(/^from\s+(\w+)/);
      if (m) modules.add(m[1]);
  }
  return Array.from(modules).filter(m => !PYODIDE_STDLIB_MODULES.has(m));
}

// ─── Python execution via Pyodide ───
async function executePythonInternal(code: string, signal?: AbortSignal): Promise<CodeExecutionResult> {
  const startTime = performance.now();
  const logs: ExecutionLogEntry[] = [];

  function addLog(type: ExecutionLogEntry['type'], text: string) {
    logs.push({ type, text, timestamp: Date.now() });
  }

  try {
    const pyodide = await getPyodide();

    // Set up timeout
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('Execution timed out after ' + (PYTHON_TIMEOUT_MS / 1000) + 's')), PYTHON_TIMEOUT_MS);
    });

    // Capture stdout
    const runPromise = (async () => {
      // Redirect stdout to capture prints
      pyodide.runPython(`
        import sys
        from io import StringIO
        _retrai_stdout = StringIO()
        sys.stdout = _retrai_stdout
      `);

      // ── Auto-install detected Python packages ──
      // Pyodide-native (WASM) packages are loaded via loadPackage() from JS.
      // Pure-Python packages are installed via micropip from Python.
      const imports = extractPythonImports(code);
      if (imports.length > 0) {
        const { native, pure } = splitPyodideImports(imports);
        const allPkgs = [...native, ...pure];
        addLog('info', '[pyodide] Installing dependencies: ' + allPkgs.join(', '));
        _emitInstallEvent({ type: 'installing', packages: allPkgs });

        // Ensure micropip is loaded before any step that needs it
        try {
          await pyodide.loadPackage('micropip');
        } catch { /* already loaded or not needed if no pure packages */ }

        let installFailed = false;
        let installError = '';

        // Step 1: Load native (WASM) packages via pyodide.loadPackage() from JS
        if (native.length > 0) {
          try {
            addLog('info', '[pyodide] Loading native modules: ' + native.join(', '));
            await pyodide.loadPackage(native);
            for (const pkg of native) _installedPythonPkgs.add(pkg);
            addLog('info', '[pyodide] Native modules loaded');
          } catch (nativeErr: any) {
            installError = 'Native loadPackage failed: ' + (nativeErr.message || String(nativeErr));
            addLog('warn', '[pyodide] ' + installError);
            // Fallback: retry via micropip for packages that failed loadPackage
            addLog('info', '[pyodide] Retrying native packages via micropip...');
            try {
              await pyodide.runPythonAsync(`
                import micropip
                await micropip.install(${JSON.stringify(native)})
              `);
              for (const pkg of native) _installedPythonPkgs.add(pkg);
              addLog('info', '[pyodide] Native packages installed via micropip fallback');
            } catch (fallbackErr: any) {
              installFailed = true;
              installError = (installError + '; micropip fallback also failed: ' + (fallbackErr.message || String(fallbackErr)));
              addLog('warn', '[pyodide] ' + installError);
            }
          }
        }

        // Step 2: Install pure-Python packages via micropip
        if (pure.length > 0) {
          try {
            addLog('info', '[pyodide] Installing pure-Python packages: ' + pure.join(', '));
            await pyodide.runPythonAsync(`
              import micropip
              await micropip.install(${JSON.stringify(pure)})
            `);
            for (const pkg of pure) _installedPythonPkgs.add(pkg);
            addLog('info', '[pyodide] Pure-Python packages installed');
          } catch (pureErr: any) {
            installFailed = true;
            installError = (installError ? installError + '; ' : '') + 'micropip failed: ' + (pureErr.message || String(pureErr));
            addLog('warn', '[pyodide] Failed to install some pure-Python packages: ' + (pureErr.message || String(pureErr)));
          }
        }

        _notifyPkgChange();
        if (installFailed) {
          _emitInstallEvent({ type: 'error', packages: allPkgs, error: installError });
        } else {
          addLog('info', '[pyodide] All dependencies installed successfully');
          _emitInstallEvent({ type: 'success', packages: allPkgs });
        }
      }

      try {
        await pyodide.runPythonAsync(code);
        const output = pyodide.runPython('_retrai_stdout.getvalue()').toString();
        if (output) addLog('log', output);
      } catch (pyErr: any) {
        // Ensure stdout is restored for error reporting
        const stdout = pyodide.runPython('_retrai_stdout.getvalue()').toString();
        if (stdout) addLog('log', stdout);
        throw pyErr;
      } finally {
        pyodide.runPython('sys.stdout = sys.__stdout__');
      }

      // Append installed-package summary at the end of output
      if (_installedPythonPkgs.size > 0) {
        addLog('system', `[pyodide] ${_installedPythonPkgs.size} package(s) installed: ${Array.from(_installedPythonPkgs).join(', ')}`);
      }

      // Also capture any expression result (last line)
      try {
        const lastResult = await pyodide.runPythonAsync(code.split('\n').filter(l => l.trim() && !l.trim().startsWith('#')).pop() || '');
        if (lastResult !== undefined && lastResult !== null && typeof lastResult !== 'undefined') {
          addLog('result', String(lastResult));
        }
      } catch { /* ignore */ }
    })();

    await Promise.race([runPromise, timeoutPromise]);

    const duration = performance.now() - startTime;
    const outputText = logs.map(l => l.text).join('\n');

    return {
      success: true,
      output: outputText.slice(0, MAX_OUTPUT_LENGTH),
      durationMs: Math.round(duration),
      lineCount: logs.length,
    };
  } catch (err: any) {
    const duration = performance.now() - startTime;
    const errMsg = err.message || String(err);
    addLog('error', 'Error: ' + errMsg);

    return {
      success: false,
      output: logs.map(l => l.text).join('\n').slice(0, MAX_OUTPUT_LENGTH),
      error: errMsg,
      lineCount: logs.length,
      durationMs: Math.round(duration),
    };
  }
}

// ─── Main execution entry point ───
export async function executeCode(
  request: ExecutionRequest
): Promise<CodeExecutionResult> {
  const { code, language, signal } = request;

  if (!code.trim()) {
    return {
      success: false,
      output: '',
      error: 'No code to execute',
      durationMs: 0,
      lineCount: 0,
    };
  }

  switch (language) {
    case 'javascript':
    case 'js':
      return executeJavaScriptInternal(code, signal, false);

    case 'typescript':
    case 'ts': {
      try {
        // Transpile TS to JS first (needs Babel loaded)
        const jsCode = await transpileTypeScript(code);
        return executeJavaScriptInternal(jsCode, signal, true);
      } catch (err: any) {
        return {
          success: false,
          output: '',
          error: 'TypeScript transpilation failed: ' + (err.message || String(err)),
          durationMs: 0,
          lineCount: 0,
        };
      }
    }

    case 'python':
    case 'py':
      return executePythonInternal(code, signal);

    case 'html':
      // HTML execution is handled by the preview system in previewEngine.ts
      return {
        success: true,
        output: 'HTML preview available in the Preview tab.',
        durationMs: 0,
        lineCount: 0,
      };

    default:
      return {
        success: false,
        output: '',
        error: `Language "${language}" is not supported for execution. Supported: JavaScript, TypeScript, Python, HTML`,
        durationMs: 0,
        lineCount: 0,
      };
  }
}

/**
 * Check if a language supports live code execution
 */
export function isExecutable(language: string): boolean {
  const execLangs: Set<string> = new Set([
    'javascript', 'js', 'typescript', 'ts', 'python', 'py', 'html',
  ]);
  return execLangs.has(language.toLowerCase());
}
