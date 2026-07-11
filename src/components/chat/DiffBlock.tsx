import { useMemo, useRef, useState, useEffect, useCallback } from 'react';
import type { DiffArtifact, DiffLine } from '@/types/artifact';

interface DiffBlockProps {
  diff: DiffArtifact;
}

/**
 * DiffBlock — renders a unified diff with red/green lines, copy button,
 * horizontal scroll indicator, and a 50ms stagger entrance animation per hunk.
 */
export function DiffBlock({ diff }: DiffBlockProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const [showCopied, setShowCopied] = useState(false);
  const [visibleHunks, setVisibleHunks] = useState<Set<number>>(new Set());
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isScrolledToEnd, setIsScrolledToEnd] = useState(true);

  // Staggered reveal: show each hunk 50ms apart
  useEffect(() => {
    const indices = new Set<number>();
    diff.hunks.forEach((_, i) => {
      setTimeout(() => {
        indices.add(i);
        setVisibleHunks(new Set(indices));
      }, i * 50);
    });
  }, [diff.hunks]);

  // Check horizontal scroll position after each render
  const checkScroll = useCallback(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    setCanScrollRight(el.scrollWidth > el.clientWidth);
    setIsScrolledToEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    checkScroll();
    // Re-check after hunks animate in (layout may shift)
    const timer = setTimeout(checkScroll, diff.hunks.length * 50 + 100);
    return () => clearTimeout(timer);
  }, [diff.hunks, checkScroll]);

  const handleScroll = useCallback(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    setIsScrolledToEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
  }, []);

  // Build raw diff text for clipboard
  const rawDiff = useMemo(() => {
    const lines: string[] = [];
    lines.push(`--- a/${diff.filePath}`);
    lines.push(`+++ b/${diff.filePath}`);
    for (const hunk of diff.hunks) {
      for (const line of hunk.lines) {
        if (line.type === 'added') lines.push('+' + line.content);
        else if (line.type === 'removed') lines.push('-' + line.content);
        else lines.push(' ' + line.content);
      }
    }
    return lines.join('\n');
  }, [diff]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(rawDiff);
      setShowCopied(true);
      setTimeout(() => setShowCopied(false), 2000);
    } catch {
      // Fallback for older browsers
      const textarea = document.createElement('textarea');
      textarea.value = rawDiff;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setShowCopied(true);
      setTimeout(() => setShowCopied(false), 2000);
    }
  }, [rawDiff]);

  const lineCount = diff.hunks.reduce((sum, h) => sum + h.lines.length, 0);

  return (
    <div
      className="font-mono text-sm rounded-xl overflow-hidden border mb-2 mt-1"
      style={{ borderColor: 'var(--border)', position: 'relative' }}
      ref={containerRef}
    >
      {/* Header bar */}
      <div
        className="flex items-center justify-between px-4 py-2"
        style={{
          backgroundColor: 'var(--bg3)',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <span style={{ color: 'var(--text3)' }} className="text-xs">
          {lineCount} line{diff.filePath ? ` — ${diff.filePath}` : ''}
        </span>
        <button
          onClick={handleCopy}
          className="w-7 h-7 flex items-center justify-center rounded-md transition-colors"
          style={{ color: 'var(--text3)' }}
          onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text)')}
          onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text3)')}
          title={showCopied ? 'Copied' : 'Copy diff'}
        >
          {showCopied ? (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path d="m4 12 5 5 11-11" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          )}
        </button>
      </div>

      {/* Scroll indicator — gradient fade on the right edge when content overflows */}
      {canScrollRight && !isScrolledToEnd && (
        <div
          className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 z-10"
          style={{
            background: 'linear-gradient(to left, var(--bg), transparent)',
          }}
        />
      )}

      {/* Diff lines */}
      <div
        ref={scrollAreaRef}
        onScroll={handleScroll}
        className="overflow-x-auto"
        style={{
          backgroundColor: 'var(--bg)',
          position: 'relative',
        }}
      >
        {diff.hunks.map((hunk, hunkIdx) => (
          <div
            key={hunkIdx}
            className="transition-all duration-300"
            style={{
              opacity: visibleHunks.has(hunkIdx) ? 1 : 0,
              transform: visibleHunks.has(hunkIdx) ? 'translateY(0)' : 'translateY(4px)',
            }}
          >
            {hunk.lines.map((line, lineIdx) => (
              <DiffRow key={lineIdx} line={line} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Individual diff row ───

const PREFIX_STYLES: Record<DiffLine['type'], React.CSSProperties> = {
  added: { backgroundColor: 'rgba(34,197,94,0.12)', color: '#86efac' },
  removed: { backgroundColor: 'rgba(239,68,68,0.12)', color: '#fca5a5' },
  context: { backgroundColor: 'transparent', color: 'var(--text3)' },
};

const PREFIX_SYMBOL: Record<DiffLine['type'], string> = {
  added: '+',
  removed: '-',
  context: ' ',
};

function DiffRow({ line }: { line: DiffLine }) {
  const style = PREFIX_STYLES[line.type];
  const prefix = PREFIX_SYMBOL[line.type];

  return (
    <div
      className="flex px-4 py-px leading-relaxed whitespace-pre text-xs"
      style={style}
    >
      <span className="w-4 flex-shrink-0 select-none text-center opacity-50">
        {prefix}
      </span>
      <span className="min-w-0 flex-1">{line.content}</span>
    </div>
  );
}
