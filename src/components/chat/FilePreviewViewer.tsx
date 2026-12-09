import { useEffect, useMemo, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { formatFileSize } from '@/utils/helpers';
import { fileToArrayBuffer, loadPdf, renderPdfPageToDataUrl } from '@/utils/pdfRender';

export interface PreviewFile {
  name: string;
  size: number;
  type: string; // mime or extension
  /** data URL for images */
  dataUrl?: string;
  /** raw text content */
  text?: string;
  /** remote/puter url */
  url?: string;
  /** original File if available */
  file?: File;
}

interface Props {
  file: PreviewFile;
  files?: PreviewFile[];
  index?: number;
  onNavigate?: (i: number) => void;
  onClose: () => void;
}

function isImage(type: string, name: string) {
  return /^image\//.test(type) || /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(name);
}
function isPdf(type: string, name: string) {
  return type === 'application/pdf' || /\.pdf$/i.test(name);
}
function isCsv(name: string) { return /\.csv$/i.test(name); }
function isTextLike(type: string, name: string) {
  return /^(text\/|application\/(json|xml|javascript|xhtml))/i.test(type) ||
    /\.(txt|md|markdown|json|xml|yaml|yml|toml|ini|cfg|js|ts|jsx|tsx|py|go|rs|java|c|cpp|rb|php|sh|bash|sql|html|css|scss|less|vue|svelte)$/i.test(name);
}

export function FilePreviewViewer({ file, files, index = 0, onNavigate, onClose }: Props) {
  const [scale, setScale] = useState(1);
  const [translate, setTranslate] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const [pages, setPages] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileText, setFileText] = useState<string | undefined>(undefined);

  const hasPrev = !!files && index > 0;
  const hasNext = !!files && index < files.length - 1;

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Reset view on file change
  useEffect(() => {
    setScale(1); setTranslate({ x: 0, y: 0 });
    setPages([]); setPage(1); setPageCount(0); setError(null);
    setFileText(file.text);
    if (!file.text && file.file && isTextLike(file.type, file.name)) {
      file.file.text().then(setFileText).catch(() => {});
    }
  }, [file.name, file.dataUrl, file.url, file.text, file.file, file.type]);

  // PDF rendering
  useEffect(() => {
    if (!isPdf(file.type, file.name)) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        let buf: ArrayBuffer;
        if (file.file) buf = await file.file.arrayBuffer();
        else if (file.url) { const r = await fetch(file.url); buf = await r.arrayBuffer(); }
        else if (file.dataUrl) {
          const r = await fetch(file.dataUrl); buf = await r.arrayBuffer();
        } else { throw new Error('No source'); }
        const pdf = await loadPdf(buf);
        if (cancelled) return;
        setPageCount(pdf.numPages);
        const count = Math.min(pdf.numPages, 25);
        const rendered: string[] = [];
        for (let i = 1; i <= count; i++) {
          const url = await renderPdfPageToDataUrl(pdf, i, 1100);
          if (cancelled) return;
          rendered.push(url);
          setPages([...rendered]);
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Could not render PDF');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [file]);

  const downloadUrl = useMemo(() => {
    if (file.dataUrl) return file.dataUrl;
    if (file.url) return file.url;
    if (file.file) return URL.createObjectURL(file.file);
    if (file.text) return 'data:text/plain;charset=utf-8,' + encodeURIComponent(file.text);
    return '';
  }, [file]);

  useEffect(() => {
    if (file.file && !file.dataUrl && !file.url) {
      const u = URL.createObjectURL(file.file);
      return () => URL.revokeObjectURL(u);
    }
  }, [file.file, file.dataUrl, file.url]);

  // Image zoom handlers
  const onWheel = useCallback((e: React.WheelEvent) => {
    if (!isImage(file.type, file.name)) return;
    e.preventDefault();
    setScale(s => Math.min(4, Math.max(0.5, s + (e.deltaY < 0 ? 0.2 : -0.2))));
  }, [file]);
  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if (scale <= 1) return;
    setDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY, tx: translate.x, ty: translate.y };
  }, [scale, translate]);
  const onMouseMove = useCallback((e: React.MouseEvent) => {
    if (!dragging) return;
    setTranslate({ x: dragStart.current.tx + (e.clientX - dragStart.current.x), y: dragStart.current.ty + (e.clientY - dragStart.current.y) });
  }, [dragging]);
  const onMouseUp = useCallback(() => setDragging(false), []);

  // pinch
  const lastPinch = useRef<number | null>(null);
  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (lastPinch.current) {
        const delta = d - lastPinch.current;
        setScale(s => Math.min(4, Math.max(0.5, s + delta * 0.01)));
      }
      lastPinch.current = d;
    }
  }, []);
  const onTouchEnd = useCallback(() => { lastPinch.current = null; }, []);

  const renderBody = () => {
    if (isImage(file.type, file.name)) {
      const src = file.dataUrl || file.url || (file.file ? URL.createObjectURL(file.file) : '');
      return (
        <div className="flex-1 flex items-center justify-center overflow-hidden bg-black/40"
          onWheel={onWheel} onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={onMouseUp}
          onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
          <img src={src} alt={file.name} draggable={false}
            style={{ transform: `translate(${translate.x}px,${translate.y}px) scale(${scale})`, transformOrigin: 'center', transition: dragging ? 'none' : 'transform 0.1s', maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
        </div>
      );
    }
    if (isPdf(file.type, file.name)) {
      return (
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          {loading && pages.length === 0 && <div className="h-full flex items-center justify-center text-text3">Loading PDF…</div>}
          {error && <div className="text-center text-text3 py-8">{error}</div>}
          <div className="flex flex-col items-center gap-3">
            {pages.map((src, i) => (
              <img key={i} src={src} alt={`${file.name} page ${i + 1}`} className="w-full max-w-[820px] rounded shadow" />
            ))}
          </div>
          {pageCount > 0 && (
            <div className="sticky bottom-2 text-center text-text3 text-sm mt-2">Page {page} of {pageCount}</div>
          )}
        </div>
      );
    }
    if (isCsv(file.name) && file.text) {
      const rows = file.text.trim().split(/\r?\n/).map(r => r.split(','));
      return (
        <div className="flex-1 overflow-auto p-3">
          <table className="border-collapse text-sm">
            <tbody>
              {rows.map((row, i) => (
                <tr key={i} className={i === 0 ? 'font-semibold' : ''}>
                  {row.map((c, j) => <td key={j} className="border border-border px-2 py-1">{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    if (isTextLike(file.type, file.name)) {
      let text = fileText || file.text;
      if (!text && file.dataUrl) {
        // best effort: not fetchable for data urls? try
        text = '';
      }
      return (
        <div className="flex-1 overflow-auto p-3">
          <pre className="font-mono text-[12px] whitespace-pre-wrap text-text">{text}</pre>
        </div>
      );
    }
    // unsupported
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-6">
        <div className="w-16 h-16 rounded-full bg-bg-3 flex items-center justify-center text-text3">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" /></svg>
        </div>
        <div className="text-[14px] text-text2 font-medium">{file.name}</div>
        <div className="text-[12px] text-text3">Preview not available for this file type.</div>
      </div>
    );
  };

  return createPortal(
    <div className="fixed inset-0 z-[700] flex flex-col bg-bg" role="dialog" aria-modal="true" aria-label={`Preview of ${file.name}`}>
      <div className="flex items-center gap-3 px-3 pt-3 pb-3 flex-shrink-0 border-b border-border">
        <button className="w-11 h-11 rounded-full flex items-center justify-center text-text hover:bg-bg-3" onClick={onClose} aria-label="Close preview">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
        </button>
        <div className="flex-1 min-w-0 text-center">
          <div className="text-[16px] font-semibold text-text truncate">{file.name}</div>
          <div className="text-[12px] text-text3">{file.type || 'file'} · {formatFileSize(file.size)}</div>
        </div>
        {downloadUrl && (
          <a href={downloadUrl} download={file.name} className="w-11 h-11 rounded-full flex items-center justify-center text-text hover:bg-bg-3" aria-label="Download">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M4.5 17v1.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V17" /></svg>
          </a>
        )}
      </div>
      {renderBody()}
      {/* nav arrows */}
      {(hasPrev || hasNext) && (
        <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-4">
          <button disabled={!hasPrev} onClick={() => onNavigate?.(index - 1)} className="px-4 py-2 rounded-full bg-bg-3 text-text disabled:opacity-40" aria-label="Previous">←</button>
          <button disabled={!hasNext} onClick={() => onNavigate?.(index + 1)} className="px-4 py-2 rounded-full bg-bg-3 text-text disabled:opacity-40" aria-label="Next">→</button>
        </div>
      )}
    </div>,
    document.body,
  );
}
