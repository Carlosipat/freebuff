import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import * as Babel from '@babel/standalone';
import { getSandboxTemplate, extractPreviewCode } from '@/lib/sandboxTemplate';

interface InteractivePreviewProps {
  /** Raw AI-generated code, possibly wrapped in markdown code fences */
  rawAiCode: string;
  /** Optional initial width for the preview container */
  minHeight?: string;
}

/**
 * InteractivePreview — Layer 3 of the 4-Layer Architecture for Interactive Previews.
 *
 * 1. Takes raw AI output (may contain ```jsx fences)
 * 2. Strips markdown and extracts the code block
 * 3. Transpiles JSX/TSX to vanilla JS using @babel/standalone
 * 4. Creates a sandboxed iframe via blob URL with React, ReactDOM, and Tailwind pre-loaded
 */
export function InteractivePreview({ rawAiCode, minHeight = '500px' }: InteractivePreviewProps) {
  const [state, setState] = useState<'compiling' | 'ready' | 'error'>('compiling');
  const [error, setError] = useState<string | null>(null);
  const [iframeSrc, setIframeSrc] = useState<string>('');
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const blobUrlRef = useRef<string | null>(null);
  const reloadKeyRef = useRef(0);

  // Clean up blob URLs on unmount
  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  const compileAndRender = useCallback(() => {
    if (!rawAiCode) {
      setState('ready');
      return;
    }

    // Revoke previous blob URL
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }

    setState('compiling');
    setError(null);

    try {
      // Step 1: Extract clean code from markdown fences
      const cleanCode = extractPreviewCode(rawAiCode);

      if (!cleanCode) {
        setState('error');
        setError('No code block found in AI output. Wrap your component in ```jsx ... ```');
        return;
      }

      // Step 2: Transpile JSX/TSX to vanilla JavaScript
      const transpiled = Babel.transform(cleanCode, {
        presets: [
          ['react', { runtime: 'automatic' }],
          'typescript',
        ].filter(Boolean),
        filename: 'Component.tsx',
        retainLines: false,
        compact: true,
      }).code;

      if (!transpiled) {
        setState('error');
        setError('Babel transpilation returned empty output.');
        return;
      }

      // Step 3: Generate the sandboxed HTML template
      const completeHtml = getSandboxTemplate(transpiled);

      // Step 4: Create a blob URL for secure iframe loading
      const blob = new Blob([completeHtml], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      blobUrlRef.current = url;
      setIframeSrc(url);
      setState('ready');
    } catch (err: any) {
      setState('error');
      setError(err?.message || String(err));
    }
  }, [rawAiCode]);

  // Recompile whenever rawAiCode changes (with debounce)
  useEffect(() => {
    reloadKeyRef.current += 1;
    const timer = setTimeout(() => {
      compileAndRender();
    }, 300); // debounce to avoid recompiling on every stream chunk
    return () => clearTimeout(timer);
  }, [rawAiCode, compileAndRender]);

  const handleIframeLoad = useCallback(() => {
    // Fallback: if no postMessage received within 2s, mark as ready
    setTimeout(() => {
      setState(prev => (prev === 'compiling' ? 'ready' : prev));
    }, 2000);
  }, []);

  return (
    <div className="w-full flex flex-col border border-border rounded-xl overflow-hidden shadow-sm bg-bg">
      {/* macOS-style window controls header */}
      <div className="bg-bg-2 border-b border-border px-4 py-2.5 flex items-center justify-between select-none">
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full bg-red-500/80" />
          <span className="w-3 h-3 rounded-full bg-yellow-500/80" />
          <span className="w-3 h-3 rounded-full bg-green-500/80" />
          <span className="ml-2.5 text-xs font-semibold text-text2 tracking-wide uppercase">
            Live App Preview
          </span>
        </div>

        <div className="flex items-center gap-2">
          {state === 'compiling' && (
            <span className="flex items-center gap-1.5 text-[10px] text-text3">
              <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
              Compiling&hellip;
            </span>
          )}
          {state === 'ready' && (
            <span className="flex items-center gap-1.5 text-[10px] text-green-500/70">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
              Ready
            </span>
          )}
          {state === 'error' && (
            <span className="flex items-center gap-1.5 text-[10px] text-red-400">
              <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
              Error
            </span>
          )}
        </div>
      </div>

      {/* Content area */}
      <div
        className="flex-1 relative"
        style={{ minHeight }}
      >
        {error ? (
          <div className="absolute inset-0 p-6 bg-amber-50/10 text-amber-300 font-mono text-xs overflow-auto border-t border-amber-500/10">
            <div className="flex items-center gap-2 mb-3">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <h4 className="font-bold tracking-wide">Compilation Error</h4>
            </div>
            <pre className="whitespace-pre-wrap break-all text-amber-200/80">{error}</pre>
          </div>
        ) : iframeSrc ? (
          <iframe
            ref={iframeRef}
            src={iframeSrc}
            title="Interactive Preview"
            sandbox="allow-scripts"
            className="w-full h-full min-h-[inherit] border-none bg-white dark:bg-[#0a0a0a]"
            onLoad={handleIframeLoad}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-text3 text-sm">
            <div className="flex flex-col items-center gap-2">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="animate-spin">
                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
              </svg>
              <span>Waiting for code&hellip;</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
