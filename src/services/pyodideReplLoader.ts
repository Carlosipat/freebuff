/**
 * pyodideReplLoader.ts — Standalone Pyodide Loader for REPL
 *
 * Loads Pyodide for use by the persistent Python REPL.
 * Since Pyodide's loadPyodide() creates a singleton at the window level,
 * this shares the same instance with codeExecutionEngine.ts.
 */

let _pyodideInstance: any = null;

export async function getPyodideFromRepl(): Promise<any> {
  if (_pyodideInstance) return _pyodideInstance;

  if (typeof (window as any).loadPyodide === 'undefined') {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/pyodide/v0.25.0/full/pyodide.js';
    await new Promise<void>((resolve, reject) => {
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Failed to load Pyodide'));
      document.head.appendChild(script);
    });
  }

  _pyodideInstance = await (window as any).loadPyodide({
    indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.25.0/full/',
  });

  return _pyodideInstance;
}
