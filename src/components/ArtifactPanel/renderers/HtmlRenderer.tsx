import { useMemo, useState, useEffect } from 'react';

interface HtmlRendererProps {
  content: string;
  /** Trigger re-render by incrementing this value */
  reloadKey?: number;
}

/** Basic CSS reset injected if the HTML lacks <style> or <link> tags */
const DEFAULT_RESET = `
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; }
    body { padding: 16px; }
    img { max-width: 100%; height: auto; }
    pre { overflow-x: auto; }
  </style>
`;

export function HtmlRenderer({ content, reloadKey = 0 }: HtmlRendererProps) {
  const [loading, setLoading] = useState(true);
  const [iframeKey, setIframeKey] = useState(0);

  useEffect(() => {
    setIframeKey(prev => prev + 1);
    setLoading(true);
  }, [reloadKey, content]);

  const srcDoc = useMemo(() => {
    // If the content is a full HTML document, use it as-is
    if (/<html[\s>]/i.test(content) || /<!DOCTYPE\s+html/i.test(content)) {
      return content;
    }

    // If it already has style tags, inject minimal wrapper
    if (/<style/i.test(content)) {
      return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${content}</body></html>`;
    }

    // No style tags: inject default reset
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${DEFAULT_RESET}</head><body>${content}</body></html>`;
  }, [content]);

  return (
    <div className="relative w-full h-full flex flex-col bg-[#0d0d0d]">
      {/* Top bar */}
      <div className="flex items-center gap-1.5 px-3 py-1 bg-bg-3 border-b border-border text-[10px] text-text3/60 flex-shrink-0">
        <span className="w-2 h-2 rounded-full bg-red-500/60" />
        <span className="w-2 h-2 rounded-full bg-yellow-500/60" />
        <span className="w-2 h-2 rounded-full bg-green-500/60" />
        <span className="ml-2 font-medium">🌐 Live Preview</span>
      </div>

      {/* Loading overlay */}
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0d0d0d]">
          <div className="flex flex-col items-center gap-2">
            <div className="w-5 h-5 border-2 border-accent/30 border-t-accent rounded-full animate-spin" />
            <span className="text-[10px] text-text3">Loading preview…</span>
          </div>
        </div>
      )}

      {/* Sandboxed iframe */}
      <iframe
        key={iframeKey}
        className="w-full flex-1 border-none"
        srcDoc={srcDoc}
        title="HTML Preview"
        sandbox="allow-scripts"
        onLoad={() => setLoading(false)}
      />
    </div>
  );
}
