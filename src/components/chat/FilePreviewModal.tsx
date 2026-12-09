/**
 * FilePreviewModal.tsx — full-screen document preview.
 *
 * Renders a PDF's pages as images with a header (close, filename + page count,
 * share) and a floating Download button, matching the reference viewer.
 */

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { fileToArrayBuffer, loadPdf, renderPdfPageToDataUrl } from '@/utils/pdfRender';

const MAX_RENDERED_PAGES = 25;

interface FilePreviewModalProps {
  file: File;
  name: string;
  onClose: () => void;
}

export function FilePreviewModal({ file, name, onClose }: FilePreviewModalProps) {
  const [pages, setPages] = useState<string[]>([]);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const downloadUrl = useMemo(() => URL.createObjectURL(file), [file]);

  useEffect(() => () => URL.revokeObjectURL(downloadUrl), [downloadUrl]);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Render pages
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const pdf = await loadPdf(await fileToArrayBuffer(file));
        if (cancelled) return;
        setPageCount(pdf.numPages);
        const rendered: string[] = [];
        const count = Math.min(pdf.numPages, MAX_RENDERED_PAGES);
        for (let i = 1; i <= count; i++) {
          const url = await renderPdfPageToDataUrl(pdf, i, 1100);
          if (cancelled) return;
          rendered.push(url);
          setPages([...rendered]);
        }
      } catch (err: any) {
        if (!cancelled) setError(err?.message || 'Could not render this document');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [file]);

  const handleShare = async () => {
    const nav = navigator as Navigator & { canShare?: (data: any) => boolean };
    try {
      if (nav.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        return;
      }
    } catch {
      // fall through to download
    }
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = name;
    a.click();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[700] flex flex-col bg-bg"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview of ${name}`}
    >
      {/* Header */}
      <div className="flex items-start gap-3 px-3 pt-3 pb-3 flex-shrink-0">
        <button
          className="w-11 h-11 rounded-full flex items-center justify-center text-text hover:bg-bg-3 transition-colors flex-shrink-0"
          onClick={onClose}
          title="Close"
          aria-label="Close preview"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
          </svg>
        </button>

        <div className="flex-1 min-w-0 text-center pt-0.5">
          <div className="text-[17px] font-semibold text-text truncate">{name}</div>
          {pageCount > 0 && (
            <div className="text-[13px] text-text3 mt-0.5">
              {pageCount} page{pageCount === 1 ? '' : 's'}
            </div>
          )}
        </div>

        <button
          className="w-11 h-11 rounded-full flex items-center justify-center text-text hover:bg-bg-3 transition-colors flex-shrink-0"
          onClick={handleShare}
          title="Share"
          aria-label="Share document"
        >
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0L8 8m4-4 4 4M4.5 14v3.75A2.25 2.25 0 0 0 6.75 20h10.5a2.25 2.25 0 0 0 2.25-2.25V14" />
          </svg>
        </button>
      </div>

      {/* Document */}
      <div className="flex-1 overflow-y-auto px-3 pb-28">
        {loading && pages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-text3">
            <span className="w-5 h-5 rounded-full border-2 border-text3/40 border-t-text2 animate-spin" />
            <span className="text-[13px]">Loading document…</span>
          </div>
        )}

        {error && (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-center px-6">
            <div className="text-[14px] text-text2">{error}</div>
            <div className="text-[12px] text-text3">You can still download the file below.</div>
          </div>
        )}

        <div className="flex flex-col items-center gap-3">
          {pages.map((src, i) => (
            <img
              key={i}
              src={src}
              alt={`${name} page ${i + 1}`}
              className="w-full max-w-[820px] rounded-[6px] bg-white shadow-[0_2px_18px_rgba(0,0,0,0.4)]"
            />
          ))}
        </div>
      </div>

      {/* Floating Download */}
      <div className="absolute bottom-0 left-0 right-0 flex justify-center pb-[calc(20px+env(safe-area-inset-bottom))] pt-4 bg-gradient-to-t from-bg via-bg/90 to-transparent">
        <a
          href={downloadUrl}
          download={name}
          className="flex items-center gap-2.5 px-7 py-3.5 rounded-[999px] bg-bg-3 border border-border2 text-text text-[17px] font-medium hover:bg-bg-4 transition-colors active:scale-[0.98]"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M4.5 17v1.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V17" />
          </svg>
          Download
        </a>
      </div>
    </div>,
    document.body,
  );
}
