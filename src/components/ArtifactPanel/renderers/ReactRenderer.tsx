import { useState, useEffect, useRef, useCallback } from 'react';
import * as Babel from '@babel/standalone';
import { getSandboxTemplate, extractPreviewCode } from '@/lib/sandboxTemplate';

interface ReactRendererProps {
  content: string;
  /** Trigger re-render by incrementing this value */
  reloadKey?: number;
}

/**
 * ReactRenderer — Transpile JSX/TSX at runtime using @babel/standalone,
 * then render in a sandboxed iframe with React + ReactDOM.
 *
 * Architecture (4-Layer Interactive Preview):
 *   1. Extract clean code from markdown fences
 *   2. Transpile JSX/TSX → vanilla JS via @babel/standalone (bundled)
 *   3. Wrap in full HTML document via getSandboxTemplate()
 *   4. Render via blob URL in a sandboxed iframe
 *   5. Error detection via postMessage from the iframe
 */
export function ReactRenderer({ content, reloadKey = 0 }: ReactRendererProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [status, setStatus] = useState<'compiling' | 'ready' | 'error'>('compiling');
  const [error, setError] = useState<string | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const iframeKeyRef = useRef(0);
  const prevContentRef = useRef('');
  const blobUrlForCleanupRef = useRef<string | null>(null);

  // Listen for postMessage errors from the iframe
  const handleMessage = useCallback((event: MessageEvent) => {
    if (event.data && event.data.type === 'react-error') {
      setError(event.data.message || 'Unknown error');
      setStatus('error');
    }
    if (event.data && event.data.type === 'react-ready') {
      setError(null);
      setStatus('ready');
    }
  }, []);

  useEffect(() => {
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [handleMessage]);

  // Clean up blob URLs on unmount — uses ref so closure captures the latest URL
  useEffect(() => {
    return () => {
      if (blobUrlForCleanupRef.current) {
        URL.revokeObjectURL(blobUrlForCleanupRef.current);
      }
    };
  }, []);

  // Compile whenever content or reloadKey changes
  useEffect(() => {
    if (content === prevContentRef.current && reloadKey === 0) return;
    prevContentRef.current = content;

    iframeKeyRef.current += 1;
    setStatus('compiling');
    setError(null);
    setBlobUrl(null);

    // Revoke previous blob URL
    const prevUrl = blobUrl;
    if (prevUrl) {
      URL.revokeObjectURL(prevUrl);
    }

    if (!content) {
      setStatus('ready');
      return;
    }

    const timer = setTimeout(() => {
      try {
        // Step 1: Extract clean code from markdown fences (if present)
        const cleanCode = extractPreviewCode(content);

        if (!cleanCode) {
          setStatus('error');
          setError('No code block found. Wrap your component in ```jsx ... ```');
          return;
        }

        // Step 2: Transpile JSX/TSX to vanilla JS
        const result = Babel.transform(cleanCode, {
          presets: [
            ['react', { runtime: 'automatic' }],
          ],
          filename: 'Component.tsx',
          retainLines: false,
          compact: true,
        });

        if (!result.code) {
          setStatus('error');
          setError('Babel transpilation returned empty output.');
          return;
        }

        // Step 3: Generate sandboxed HTML with compiled code
        const html = getSandboxTemplate(result.code);

        // Step 4: Create blob URL for the iframe — this triggers a re-render
        const blob = new Blob([html], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        setBlobUrl(url);
        blobUrlForCleanupRef.current = url;
        // Status will update via postMessage from inside the iframe
      } catch (err: any) {
        setStatus('error');
        setError(err?.message || String(err));
      }
    }, 50);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, reloadKey]);

  const handleIframeLoad = () => {
    // Status will be updated via postMessage from inside the iframe.
    // Fallback: if no message received within 2s, mark as ready.
    setTimeout(() => {
      setStatus(prev => (prev === 'compiling' ? 'ready' : prev));
    }, 2000);
  };

  return (
    <div className="relative w-full h-full flex flex-col bg-[#0d0d0d]">
      {/* Top status bar */}
      <div className="flex items-center gap-2 px-3 py-1.5 bg-bg-3 border-b border-border text-[10px] text-text3 flex-shrink-0">
        {status === 'compiling' && (
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
            Compiling with Babel&hellip;
          </span>
        )}
        {status === 'ready' && (
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
            Component rendered
          </span>
        )}
        {status === 'error' && (
          <span className="flex items-center gap-1.5 text-[#f87171]">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
            Compilation error
          </span>
        )}
        <span className="ml-auto font-medium">&ldquo; React Component</span>
      </div>

      {/* Error display */}
      {error && (
        <div className="m-3 p-3 rounded-lg bg-[rgba(239,68,68,0.08)] border border-[rgba(239,68,68,0.2)] text-[11px] text-[#f87171] font-mono whitespace-pre-wrap max-h-[200px] overflow-y-auto flex-shrink-0">
          {error}
        </div>
      )}

      {/* Sandboxed iframe */}
      <iframe
        ref={iframeRef}
        key={iframeKeyRef.current}
        className="w-full flex-1 border-none bg-white dark:bg-[#0a0a0a]"
        src={blobUrl || undefined}
        title="React Preview"
        sandbox="allow-scripts"
        onLoad={handleIframeLoad}
      />
    </div>
  );
}
