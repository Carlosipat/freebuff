import { useState, useCallback, useRef, useEffect } from 'react'
import { executeCode, isExecutable } from '@/services/codeExecutionEngine'
import { runCode, isJudge0Supported } from '@/services/codeRunnerService'
import type { ExecutionLogEntry } from '@/types'

interface ArtifactTerminalProps {
  code: string
  language: string
  filename: string
}

type ExecStatus = 'idle' | 'running' | 'completed' | 'error';

export function ArtifactTerminal({ code, language, filename }: ArtifactTerminalProps) {
  const [status, setStatus] = useState<ExecStatus>('idle');
  const [output, setOutput] = useState<ExecutionLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const outputRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const lang = language?.toLowerCase() || '';
  const canExec = isExecutable(lang);
  const canPistonRun = !canExec && isJudge0Supported(lang);
  const langLabel = lang || 'code';

  // Shared execution logic — runs the code via the appropriate engine
  const runCodeAction = useCallback(async () => {
    setShowConfirm(false);
    setStatus('running');
    setOutput([{ type: 'info' as const, text: `$ Running ${filename}...`, timestamp: Date.now() }]);
    setError(null);
    setElapsed(0);

    timerRef.current = setInterval(() => {
      setElapsed(prev => prev + 1);
    }, 100);

    try {
      // Path A: Browser sandbox for JS/TS/Python/HTML
      // Path B: Piston API for Java, C++, Go, Rust, etc.
      const result = canExec
        ? await executeCode({ code, language: lang as any })
        : await runCode(code, lang, filename);

      if (timerRef.current) clearInterval(timerRef.current);

      if (result.success) {
        const lines = result.output ? result.output.split('\n').filter(Boolean) : [];
        const entries: ExecutionLogEntry[] = lines.map(text => ({
          type: 'log' as const,
          text,
          timestamp: Date.now(),
        }));
        entries.push({
          type: 'system' as const,
          text: `\n✓ Program completed in ${result.durationMs}ms`,
          timestamp: Date.now(),
        });
        setOutput(entries);
        setStatus('completed');
      } else {
        setOutput([
          { type: 'error' as const, text: result.error || 'Execution failed', timestamp: Date.now() },
        ]);
        setStatus('error');
        setError(result.error || 'Execution failed');
      }
    } catch (err: any) {
      if (timerRef.current) clearInterval(timerRef.current);
      const errMsg = err.message || String(err);
      setOutput([{ type: 'error' as const, text: `Error: ${errMsg}`, timestamp: Date.now() }]);
      setStatus('error');
      setError(errMsg);
    }
  }, [code, lang, filename, canExec]);

  // Auto-scroll output on new entries
  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [output]);

  // Cleanup timer
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const handleRun = useCallback(async () => {
    if (!confirmed) {
      setShowConfirm(true);
      return;
    }
    await runCodeAction();
  }, [confirmed, runCodeAction]);

  const handleCancelConfirm = useCallback(() => {
    setShowConfirm(false);
  }, []);

  const handleConfirmRun = useCallback(async () => {
    setConfirmed(true);
    await runCodeAction();
  }, [runCodeAction]);

  const handleReset = useCallback(() => {
    setStatus('idle');
    setOutput([]);
    setError(null);
    setShowConfirm(false);
    setElapsed(0);
    if (timerRef.current) clearInterval(timerRef.current);
  }, []);

  const handleDownload = useCallback(() => {
    const blob = new Blob([code], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, [code, filename]);

  return (
    <div className="flex-1 flex flex-col overflow-hidden" style={{ position: 'relative' }}>
      {/* Terminal toolbar */}
      <div className="flex items-center justify-between px-3 py-2 bg-bg-3 border-b border-border flex-shrink-0 gap-2">
        <div className="flex items-center gap-2">
          {/* Language badge */}
          <span
            className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase"
            style={{ backgroundColor: 'rgba(255,255,255,0.06)', color: 'var(--text3)' }}
          >
            {langLabel}
          </span>

          {/* Run button */}
          {status === 'idle' && (
            <button
              onClick={handleRun}
              className="flex items-center gap-1.5 px-3 py-1 rounded-[6px] text-[11px] font-semibold transition-all hover:brightness-110 active:scale-95"
              style={{ backgroundColor: 'rgba(34,197,94,0.12)', color: '#22c55e' }}
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
              Run
            </button>
          )}

          {/* Stop / Running indicator */}
          {status === 'running' && (
            <div className="flex items-center gap-2 px-3 py-1 rounded-[6px] text-[11px] font-medium"
              style={{ backgroundColor: 'rgba(251,191,36,0.1)', color: '#fbbf24' }}>
              <span className="w-1.5 h-1.5 rounded-full bg-[#fbbf24] animate-pulse" />
              Running… {elapsed > 0 && <span className="text-[10px] opacity-60">({elapsed}s)</span>}
            </div>
          )}

          {/* Completed indicator */}
          {status === 'completed' && (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-[6px] text-[11px] font-medium"
              style={{ backgroundColor: 'rgba(34,197,94,0.1)', color: '#22c55e' }}>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <polyline points="20 6 9 17 4 12" />
              </svg>
              Completed
            </div>
          )}

          {/* Error indicator */}
          {status === 'error' && (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-[6px] text-[11px] font-medium"
              style={{ backgroundColor: 'rgba(239,68,68,0.1)', color: '#f87171' }}>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <circle cx="12" cy="12" r="10" />
                <line x1="15" y1="9" x2="9" y2="15" />
                <line x1="9" y1="9" x2="15" y2="15" />
              </svg>
              Error
            </div>
          )}
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-1">
          {(status === 'completed' || status === 'error') && (
            <button
              onClick={handleReset}
              className="px-2 py-1 rounded-[4px] text-[10px] font-medium text-text3 hover:text-text hover:bg-bg-4 transition-colors"
            >
              Clear
            </button>
          )}
          <button
            onClick={handleDownload}
            className="flex items-center gap-1 px-2 py-1 rounded-[4px] text-[10px] font-medium text-text3 hover:text-text hover:bg-bg-4 transition-colors"
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Download
          </button>
        </div>
      </div>

      {/* Terminal output area */}
      <div
        ref={outputRef}
        className="flex-1 overflow-auto p-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap"
        style={{
          backgroundColor: '#0d1117',
          color: '#e6edf3',
        }}
      >
        {status === 'idle' && !canExec && canPistonRun && (
          /* Piston API ready state — can run via external API */
          <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-6">
            <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{ backgroundColor: 'rgba(99,102,241,0.08)' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#818cf8" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z" />
              </svg>
            </div>
            <div>
              <p className="text-[13px] font-medium" style={{ color: 'rgba(255,255,255,0.7)' }}>
                Ready to run <span className="font-mono">{filename}</span>
              </p>
              <p className="text-[11px] mt-1" style={{ color: 'rgba(255,255,255,0.4)' }}>
                This {langLabel.toUpperCase()} code will execute on a remote sandbox server
                on a self-hosted Judge0 server. Click <span className="text-[#818cf8] font-medium">Run</span> above to start.
              </p>
            </div>
            <button
              onClick={handleDownload}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-[6px] text-[11px] font-medium transition-all hover:brightness-110 active:scale-95"
              style={{ backgroundColor: 'rgba(99,102,241,0.15)', color: '#818cf8' }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Download {filename}
            </button>
          </div>
        )}

        {status === 'idle' && !canExec && !canPistonRun && (
          /* Non-executable language — show download guidance */
          <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-6">
            <div className="w-12 h-12 rounded-full flex items-center justify-center" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} style={{ color: 'rgba(255,255,255,0.4)' }}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
              </svg>
            </div>
            <div>
              <p className="text-[13px] font-medium" style={{ color: 'rgba(255,255,255,0.7)' }}>
                Execution unavailable for {langLabel.toUpperCase()}
              </p>
              <p className="text-[11px] mt-1.5" style={{ color: 'rgba(255,255,255,0.4)' }}>
                {langLabel.toUpperCase()} code cannot be executed via the available runtimes.
                Download the source and run it locally.
              </p>
            </div>
            <button
              onClick={handleDownload}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-[6px] text-[11px] font-medium transition-all hover:brightness-110 active:scale-95"
              style={{ backgroundColor: 'rgba(99,102,241,0.15)', color: '#818cf8' }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Download {filename}
            </button>
          </div>
        )}

        {status === 'idle' && canExec && (
          /* Ready to run state */
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center px-6">
            <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{ backgroundColor: 'rgba(34,197,94,0.08)' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z" />
              </svg>
            </div>
            <div>
              <p className="text-[13px] font-medium" style={{ color: 'rgba(255,255,255,0.7)' }}>
                Ready to run <span className="font-mono">{filename}</span>
              </p>
              <p className="text-[11px] mt-1" style={{ color: 'rgba(255,255,255,0.4)' }}>
                Click <span className="text-[#22c55e] font-medium">Run</span> above to execute this {langLabel} script in the browser sandbox.
              </p>
            </div>
          </div>
        )}

        {/* Output lines */}
        {output.length > 0 && (
          <div>
            {output.map((entry, i) => {
              let color = '#e6edf3';
              let prefix = '';
              if (entry.type === 'error') { color = '#f87171'; prefix = '✖ '; }
              else if (entry.type === 'warn') { color = '#fbbf24'; prefix = '⚠ '; }
              else if (entry.type === 'info') { color = '#8b949e'; }
              else if (entry.type === 'system') { color = '#8b949e'; prefix = '• '; }
              else if (entry.type === 'result') { color = '#d2a8ff'; prefix = '⇒ '; }
              return (
                <div key={i} style={{ color }} className="py-[1px]">
                  {prefix}{entry.text}
                </div>
              );
            })}
            {status === 'running' && (
              <span className="inline-block w-2 h-4 ml-0.5 animate-pulse" style={{ backgroundColor: '#22c55e' }} />
            )}
          </div>
        )}
      </div>

      {/* Confirmation dialog overlay */}
      {showConfirm && (
        <div className="absolute inset-0 flex items-center justify-center z-10" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}>
          <div
            className="rounded-xl p-5 mx-4 max-w-sm w-full"
            style={{ backgroundColor: '#1c2128', border: '1px solid rgba(255,255,255,0.08)' }}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'rgba(251,191,36,0.12)' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fbbf24" strokeWidth={2}>
                  <path d="M12 8v4m0 4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                </svg>
              </div>
              <div>
                <p className="text-[13px] font-semibold" style={{ color: 'rgba(255,255,255,0.9)' }}>
                  Run this code?
                </p>
                <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.5)' }}>
                  {filename} · {langLabel.toUpperCase()}
                </p>
              </div>
            </div>
            <p className="text-[11px] mb-4 leading-relaxed" style={{ color: 'rgba(255,255,255,0.45)' }}>
              {canExec ? (
                <>The code will be executed in a sandboxed browser environment.
                {lang === 'python' && ' Python runs via Pyodide (WASM).'}
                {['javascript', 'js', 'typescript', 'ts'].includes(lang) && ' JS/TS runs in a Web Worker sandbox.'}</>
              ) : (
                <>The code will be sent to your self-hosted Judge0 server for compilation
                and execution. Supports Java, C++, Go, Rust, and 60+ languages.
                The code runs in a sandboxed Docker container on your server.</>
              )}
              Review the code before running if you're unsure.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={handleCancelConfirm}
                className="px-3 py-1.5 rounded-[6px] text-[11px] font-medium transition-colors"
                style={{ backgroundColor: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.6)' }}
                onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.1)')}
                onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.05)')}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmRun}
                className="px-3 py-1.5 rounded-[6px] text-[11px] font-semibold transition-all hover:brightness-110 active:scale-95"
                style={{ backgroundColor: '#22c55e', color: 'white' }}
              >
                <span className="flex items-center gap-1.5">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                  Run
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
