/**
 * replService.ts — Persistent REPL (Read-Eval-Print Loop) Service
 *
 * Maintains persistent execution contexts for JavaScript and Python
 * across tool calls. Variables, functions, and imports survive between executions.
 *
 * JavaScript: Uses a hidden iframe with a persistent `window` object.
 * Python: Leverages the existing Pyodide singleton (which already persists globals).
 *
 * This enables the AI to build up state incrementally across multiple turns.
 */

import type { CodeExecutionResult, ReplState, ReplLanguage } from '@/types';

// ─── Module State ───

const _replState = new Map<ReplLanguage, ReplState>();

// ─── JavaScript REPL (Persistent Iframe) ───

let _jsIframe: HTMLIFrameElement | null = null;
let _jsInitialized = false;

/**
 * Get or create the hidden iframe used as a persistent JS evaluation context.
 */
function getJsIframe(): HTMLIFrameElement {
  if (_jsIframe && _jsIframe.contentWindow) return _jsIframe;

  const iframe = document.createElement('iframe');
  iframe.style.display = 'none';
  iframe.sandbox.add('allow-scripts');
  iframe.sandbox.add('allow-same-origin');
  document.body.appendChild(iframe);

  // Write a minimal document into the iframe
  iframe.contentDocument!.write('<html><body><script>var _retrai_repl = true;</script></body></html>');
  iframe.contentDocument!.close();

  _jsIframe = iframe;
  _jsInitialized = true;

  // Initialize REPL state
  if (!_replState.has('javascript')) {
    // Collect initial global variables
    const initialVars = getJsGlobals(iframe);
    _replState.set('javascript', {
      language: 'javascript',
      initialized: true,
      variables: initialVars,
      executionCount: 0,
    });
  }

  return iframe;
}

/**
 * Get variable names defined in the iframe's global scope.
 */
function getJsGlobals(iframe: HTMLIFrameElement): string[] {
  try {
    const win = iframe.contentWindow!;
    const names: string[] = [];
    for (const key of Object.keys(win)) {
      if (
        !key.startsWith('_retrai') &&
        !key.startsWith('on') &&
        !['window', 'self', 'document', 'top', 'parent', 'frames', 'length',
          'constructor', 'prototype', 'name', 'location', 'navigator',
          'localStorage', 'sessionStorage', 'history', 'screen',
          'closed', 'opener', 'status', 'origin', 'innerWidth',
          'innerHeight', 'outerWidth', 'outerHeight', 'scrollX',
          'scrollY', 'pageXOffset', 'pageYOffset', 'screenLeft',
          'screenTop', 'screenX', 'screenY', 'event', 'isSecureContext',
          'console', 'Math', 'Date', 'Array', 'Object', 'Function',
          'String', 'Number', 'Boolean', 'Symbol', 'Map', 'Set',
          'Promise', 'RegExp', 'Error', 'JSON', 'parseInt', 'parseFloat',
          'isNaN', 'isFinite', 'undefined', 'NaN', 'Infinity',
          'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval',
          'requestAnimationFrame', 'cancelAnimationFrame',
          'fetch', 'WebSocket', 'Worker', 'Blob', 'File', 'FileReader',
          'FormData', 'Headers', 'Request', 'Response', 'URL', 'URLSearchParams',
          'TextEncoder', 'TextDecoder', 'crypto', 'performance',
          'atob', 'btoa', 'escape', 'unescape', 'encodeURI',
          'encodeURIComponent', 'decodeURI', 'decodeURIComponent',
          'Proxy', 'Reflect', 'WeakMap', 'WeakSet', 'Intl',
          'ArrayBuffer', 'SharedArrayBuffer', 'Uint8Array', 'Int8Array',
          'Uint16Array', 'Int16Array', 'Uint32Array', 'Int32Array',
          'Float32Array', 'Float64Array', 'BigInt', 'BigInt64Array',
          'BigUint64Array', 'DataView', 'TypedArray',
          'globalThis', 'eval', 'print', 'open', 'close', 'stop',
          'alert', 'confirm', 'prompt', 'focus', 'blur',
          'scroll', 'scrollTo', 'scrollBy', 'moveTo', 'moveBy',
          'resizeTo', 'resizeBy', 'postMessage', 'captureEvents',
          'releaseEvents', 'getComputedStyle', 'matchMedia',
          'getSelection', 'createImageBitmap', 'structuredClone',
          'queueMicrotask', 'reportError', 'CrossOriginIsolated',
          'customElements', 'styleMedia', 'toolbar', 'statusbar',
          'scrollbars', 'menubar', 'personalbar', 'locationbar',
          'external', 'chrome', 'caches', 'indexedDB',
          'webkitRequestAnimationFrame', 'webkitCancelAnimationFrame'].includes(key) &&
        win.hasOwnProperty?.(key)
      ) {
        names.push(key);
      }
    }
    return names.sort();
  } catch {
    return [];
  }
}

/**
 * Execute JavaScript code in the persistent iframe context.
 * Variables declared with var, let, const, or assigned to window persist.
 */
export async function executeJsRepl(code: string): Promise<CodeExecutionResult> {
  const startTime = performance.now();
  const logs: string[] = [];

  try {
    const iframe = getJsIframe();
    const win = iframe.contentWindow!;

    // Capture console output
    const captureCode = `
      (function() {
        var _logs = [];
        var _origLog = console.log;
        var _origError = console.error;
        var _origWarn = console.warn;
        var _origInfo = console.info;

        console.log = function() {
          var msg = Array.from(arguments).map(function(v) {
            try { return typeof v === 'string' ? v : JSON.stringify(v, null, 2); }
            catch { return String(v); }
          }).join(' ');
          _logs.push(msg);
          _origLog.apply(console, arguments);
          return msg;
        };
        console.error = function() {
          var msg = 'Error: ' + Array.from(arguments).map(function(v) {
            try { return typeof v === 'string' ? v : JSON.stringify(v); }
            catch { return String(v); }
          }).join(' ');
          _logs.push(msg);
          _origError.apply(console, arguments);
          return msg;
        };
        console.warn = function() {
          var msg = Array.from(arguments).map(function(v) {
            try { return typeof v === 'string' ? v : JSON.stringify(v); }
            catch { return String(v); }
          }).join(' ');
          _logs.push(msg);
          _origWarn.apply(console, arguments);
          return msg;
        };
        console.info = function() {
          var msg = Array.from(arguments).map(function(v) {
            try { return typeof v === 'string' ? v : JSON.stringify(v); }
            catch { return String(v); }
          }).join(' ');
          _logs.push(msg);
          _origInfo.apply(console, arguments);
          return msg;
        };

        window.__retraiLogs = _logs;
      })();
    `;

    // Set up console capture (run in a separate eval to not affect user code)
    try {
      (win as any).eval(captureCode);
    } catch { /* ignore if already set up */ }

    // Execute user code
    let result: any;
    try {
      result = (win as any).eval(code);
    } catch (evalErr: any) {
      const duration = performance.now() - startTime;
      const errMsg = evalErr.message || String(evalErr);
      logs.push('Error: ' + errMsg);

      // Collect variables after error too
      updateJsReplState(iframe);

      return {
        success: false,
        output: logs.join('\n'),
        error: errMsg,
        durationMs: Math.round(duration),
        lineCount: logs.length,
      };
    }

    // Handle promises (await them if the result is a promise)
    if (result instanceof Promise) {
      try {
        const resolved = await Promise.race([
          result,
          new Promise((_, reject) => setTimeout(() => reject(new Error('Promise timed out after 10s')), 10000)),
        ]);
        if (resolved !== undefined) {
          logs.push('=> ' + formatReplValue(resolved));
        }
      } catch (promiseErr: any) {
        logs.push('Promise rejected: ' + (promiseErr.message || String(promiseErr)));
      }
    } else if (result !== undefined) {
      logs.push('=> ' + formatReplValue(result));
    }

    // Collect captured logs (dedup from the result)
    try {
      const capturedLogs: string[] = (win as any).__retraiLogs || [];
      for (const log of capturedLogs) {
        if (!logs.includes(log)) {
          logs.push(log);
        }
      }
      (win as any).__retraiLogs = [];
    } catch { /* ignore */ }

    // Update REPL state
    updateJsReplState(iframe);

    const duration = performance.now() - startTime;
    const output = logs.join('\n');

    return {
      success: true,
      output,
      durationMs: Math.round(duration),
      lineCount: logs.length,
    };
  } catch (err: any) {
    const duration = performance.now() - startTime;
    return {
      success: false,
      output: '',
      error: 'REPL execution failed: ' + (err.message || String(err)),
      durationMs: Math.round(duration),
      lineCount: 0,
    };
  }
}

function updateJsReplState(iframe: HTMLIFrameElement): void {
  const vars = getJsGlobals(iframe);
  const state = _replState.get('javascript');
  if (state) {
    state.variables = vars;
    state.executionCount++;
  }
}

// ─── Python REPL (Pyodide Singleton) ───

let _pyInitialized = false;

/**
 * Execute Python code in the persistent Pyodide context.
 * Pyodide already maintains global state across calls, so we just
 * use the existing singleton.
 */
export async function executePythonRepl(code: string): Promise<CodeExecutionResult> {
  const startTime = performance.now();
  const logs: string[] = [];

  try {
    // Dynamically import the existing Pyodide setup
    const { getPyodideFromRepl } = await import('./pyodideReplLoader');
    const pyodide = await getPyodideFromRepl();

    // Capture stdout
    pyodide.runPython(`
      import sys, io as _io
      _retrai_stdout = _io.StringIO()
      sys.stdout = _retrai_stdout
    `);

    // Execute the code
    try {
      const result = pyodide.runPython(code);
      const stdout = pyodide.runPython('_retrai_stdout.getvalue()').toString();
      if (stdout) {
        logs.push(stdout.trimEnd());
      }
      if (result !== undefined && result !== null) {
        const str = String(result);
        if (str) logs.push('=> ' + str);
      }
    } catch (pyErr: any) {
      const stdout = pyodide.runPython('_retrai_stdout.getvalue()').toString();
      if (stdout) logs.push(stdout.trimEnd());
      logs.push('Error: ' + (pyErr.message || String(pyErr)));
    } finally {
      pyodide.runPython('sys.stdout = sys.__stdout__');
    }

    // Update REPL state
    if (!_replState.has('python')) {
      _replState.set('python', {
        language: 'python',
        initialized: true,
        variables: [],
        executionCount: 0,
      });
    }
    const state = _replState.get('python')!;
    state.executionCount++;

    // Get defined variables (non-dunder)
    try {
      const varsStr = pyodide.runPython(`
        ' '.join(k for k in dir() if not k.startswith('_') and k not in ('sys', 'io', 'In', 'Out'))
      `).toString();
      state.variables = varsStr ? varsStr.split(' ') : [];
    } catch { /* ignore */ }

    const duration = performance.now() - startTime;
    return {
      success: true,
      output: logs.join('\n'),
      durationMs: Math.round(duration),
      lineCount: logs.length,
    };
  } catch (err: any) {
    const duration = performance.now() - startTime;
    return {
      success: false,
      output: '',
      error: 'REPL execution failed: ' + (err.message || String(err)),
      durationMs: Math.round(duration),
      lineCount: 0,
    };
  }
}

// ─── Shared Utilities ───

function formatReplValue(v: any): string {
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  if (typeof v === 'string') {
    if (v.length > 500) return v.slice(0, 500) + '...';
    return v;
  }
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (typeof v === 'function') return '[Function: ' + (v.name || 'anonymous') + ']';
  try {
    const str = JSON.stringify(v, null, 2);
    if (str.length > 1000) return str.slice(0, 1000) + '...';
    return str;
  } catch {
    return String(v);
  }
}

// ─── Public API ───

/**
 * Execute code in a persistent REPL context.
 * Variables and state survive between calls.
 */
export async function executeRepl(
  code: string,
  language: ReplLanguage,
): Promise<CodeExecutionResult> {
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
      return executeJsRepl(code);
    case 'python':
    case 'py':
      return executePythonRepl(code);
    default:
      return {
        success: false,
        output: '',
        error: `Unsupported REPL language: "${language}". Supported: javascript, js, python, py`,
        durationMs: 0,
        lineCount: 0,
      };
  }
}

/**
 * Get the current state of a REPL session.
 */
export function getReplState(language: ReplLanguage): ReplState | undefined {
  return _replState.get(language);
}

/**
 * Get all REPL states.
 */
export function getAllReplStates(): ReplState[] {
  return Array.from(_replState.values());
}

/**
 * Reset a REPL session (destroy iframe for JS, clear globals for Python).
 */
export async function resetRepl(language: ReplLanguage): Promise<void> {
  _replState.delete(language);

  if ((language === 'javascript' || language === 'js') && _jsIframe) {
    _jsIframe.remove();
    _jsIframe = null;
    _jsInitialized = false;
  } else if (language === 'python' || language === 'py') {
    // Clear Python globals via Pyodide
    try {
      const { getPyodideFromRepl } = await import('./pyodideReplLoader');
      const pyodide = await getPyodideFromRepl();
      pyodide.runPython('globals().clear()');
    } catch { /* ignore */ }
  }
}

/**
 * Reset all REPL sessions.
 */
export async function resetAllRepls(): Promise<void> {
  if (_jsIframe) {
    _jsIframe.remove();
    _jsIframe = null;
    _jsInitialized = false;
  }
  _replState.clear();
}
