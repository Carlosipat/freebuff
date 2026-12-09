/**
 * AttachmentChip.tsx — Single file preview chip.
 *
 * Two variants:
 * - Image chips: full-size image preview with progress overlay
 * - File chips: 160×52px pill shape with icon + name + progress bar
 *
 * States: pending, uploading, ready, error
 */

import { useState, useEffect } from 'react';
import type { Attachment, AttachmentKind } from '@/types/attachment';
import { UploadProgressRing } from './UploadProgressRing';
import { FilePreviewModal } from './FilePreviewModal';
import { FilePreviewViewer, type PreviewFile } from './FilePreviewViewer';
import { loadPdf, renderPdfPageToDataUrl } from '@/utils/pdfRender';
import { formatFileSize } from '@/utils/helpers';

interface AttachmentChipProps {
  attachment: Attachment
  onRemove: (id: string) => void
  onRetry?: (id: string) => void
}

function kindIcon(kind: AttachmentKind): string {
  switch (kind) {
    case 'pdf': return '📄';
    case 'code': return '</>';
    case 'text': return '≡';
    default: return '📎';
  }
}

export function AttachmentChip({ attachment, onRemove, onRetry }: AttachmentChipProps) {
  const [hovered, setHovered] = useState(false);
  const [caption, setCaption] = useState(attachment.caption || '');
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const isImage = attachment.kind === 'image';
  const isUploading = attachment.status === 'uploading';
  const isError = attachment.status === 'error';
  const isReady = attachment.status === 'ready';
  const isPending = attachment.status === 'pending';

  const previewFile: PreviewFile = {
    name: attachment.name,
    size: attachment.size,
    type: attachment.kind === 'image' ? 'image/png' : attachment.kind === 'pdf' ? 'application/pdf' : 'text/plain',
    dataUrl: attachment.base64 || attachment.previewUrl,
    file: attachment.file,
  };

  const truncatedName = attachment.name.length > 20
    ? attachment.name.slice(0, 17) + '…'
    : attachment.name;

  // Render the first PDF page for the document card thumbnail
  useEffect(() => {
    if (attachment.kind !== 'pdf' || !attachment.file) return;
    let cancelled = false;
    (async () => {
      try {
        const pdf = await loadPdf(await attachment.file.arrayBuffer());
        const url = await renderPdfPageToDataUrl(pdf, 1, 260);
        if (!cancelled) setThumbnail(url);
      } catch {
        // keep the placeholder card
      }
    })();
    return () => { cancelled = true; };
  }, [attachment.id, attachment.kind]);

  // ─── Image Chip (80×80 preview square + caption input) ───
  if (isImage) {
    return (
      <>
      <div className="flex-shrink-0">
        <div
          className="relative w-[80px] h-[80px] rounded-[6px] border border-border bg-bg-3 overflow-hidden group"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
        >
          {/* Image preview — cropped to fill the square */}
          <img
            src={attachment.previewUrl || attachment.base64}
            alt={attachment.name}
            className={`w-full h-full object-cover transition-opacity duration-200 ${
              isUploading ? 'opacity-40' : 'opacity-100'
            }`}
          />

          {/* Uploading spinner overlay */}
          {isUploading && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40 rounded-[6px]">
              <UploadProgressRing progress={attachment.progress} />
            </div>
          )}

          {/* Error overlay */}
          {isError && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-[6px]">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth={2}>
                <circle cx="12" cy="12" r="10" />
                <path d="M12 8v4m0 4h.01" />
              </svg>
            </div>
          )}

          {/* Green checkmark when ready */}
          {isReady && (
            <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-green-500 flex items-center justify-center shadow">
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3}>
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
          )}

          {/* Open preview on click */}
          <div className="absolute inset-0" onClick={() => setViewerOpen(true)} />

          {/* Close (×) button — always visible on hover, always visible on error */}
          {(hovered || isError) && (
            <button
              className="absolute top-0.5 right-0.5 w-[18px] h-[18px] rounded-full bg-black/60 flex items-center justify-center text-white hover:bg-danger/80 transition-colors text-[12px] font-bold leading-none"
              onClick={() => onRemove(attachment.id)}
              title="Remove"
            >
              ×
            </button>
          )}

          {/* Retry button on error */}
          {isError && onRetry && hovered && (
            <button
              className="absolute inset-0 flex items-center justify-center bg-black/40 text-white text-[11px] font-medium rounded-[6px]"
              onClick={() => onRetry(attachment.id)}
            >
              Retry
            </button>
          )}
        </div>

        {/* Caption input — appears below the image chip */}
        <div className="mt-1">
          <input
            type="text"
            value={caption}
            onChange={(e) => {
              setCaption(e.target.value);
              attachment.caption = e.target.value;
            }}
            placeholder="Add caption…"
            className="w-full px-1.5 py-1 text-[10px] rounded-[4px] bg-bg-3 border border-border text-text2 placeholder-text3/50 outline-none focus:border-accent/50 transition-colors"
            maxLength={200}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      </div>
      {viewerOpen && <FilePreviewViewer file={previewFile} onClose={() => setViewerOpen(false)} />}
      </>
    );
  }

  // ─── Document Card (PDF thumbnail, opens full-screen preview) ───
  if (attachment.kind === 'pdf') {
    return (
      <>
        <div className="relative flex-shrink-0" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
          <div
            role="button"
            tabIndex={0}
            className="relative w-[128px] h-[166px] rounded-[14px] border border-border2 bg-white overflow-hidden cursor-pointer transition-transform duration-150 hover:scale-[1.02] active:scale-[0.99]"
            onClick={() => setPreviewOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setPreviewOpen(true);
              }
            }}
            title={`Preview ${attachment.name}`}
          >
            {thumbnail ? (
              <img src={thumbnail} alt={attachment.name} className="w-full h-full object-cover object-top" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-white text-[#9a9a9a]">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                </svg>
                <span className="text-[10px] font-medium">Loading preview…</span>
              </div>
            )}

            {/* File-type badge */}
            <span className="absolute top-2 left-2 px-2 py-[3px] rounded-full bg-black/70 text-white text-[9px] font-semibold tracking-wide">
              PDF
            </span>

            {/* Remove */}
            <button
              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 flex items-center justify-center text-white hover:bg-danger/80 transition-colors"
              onClick={(e) => { e.stopPropagation(); onRemove(attachment.id); }}
              title="Remove"
              aria-label="Remove attachment"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              </svg>
            </button>

            {/* Uploading overlay */}
            {isUploading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                <UploadProgressRing progress={attachment.progress} />
              </div>
            )}

            {/* Error overlay */}
            {isError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/50 text-white text-[10px] font-medium">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth={2}>
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 8v4m0 4h.01" />
                </svg>
                <span>{attachment.error || 'Upload failed'}</span>
                {onRetry && (
                  <button
                    className="mt-1 px-2 py-0.5 rounded bg-white/15 hover:bg-white/25"
                    onClick={(e) => { e.stopPropagation(); onRetry(attachment.id); }}
                  >
                    Retry
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {previewOpen && (
          <FilePreviewModal
            file={attachment.file}
            name={attachment.name}
            onClose={() => setPreviewOpen(false)}
          />
        )}
      </>
    );
  }

  // ─── File Chip (160×52 pill) ───
  return (
    <>
    <div
      onClick={() => setViewerOpen(true)}
      className={`relative w-[160px] h-[52px] rounded-xl border flex-shrink-0 group cursor-pointer ${
        isError
          ? 'border-danger/40 bg-danger/5'
          : 'border-gray-700 bg-gray-900'
      }`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="flex items-center gap-2 px-2.5 py-1.5 h-full">
        {/* Icon */}
        <span className="text-[16px] leading-none flex-shrink-0">
          {kindIcon(attachment.kind)}
        </span>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-medium truncate text-text">
            {truncatedName}
          </div>
          <div className="text-[9px] text-text3">
            {formatFileSize(attachment.size)}
          </div>

          {/* Progress bar (uploading only) */}
          {isUploading && (
            <div className="mt-0.5 h-1 rounded-full bg-gray-700 overflow-hidden">
              <div
                className="h-full rounded-full bg-amber-500 transition-all duration-300 ease-out"
                style={{ width: `${attachment.progress}%` }}
              />
            </div>
          )}
        </div>

        {/* Status indicator */}
        {isReady && (
          <span className="text-green-500 flex-shrink-0">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>
        )}
        {isError && (
          <span className="text-danger flex-shrink-0" title={attachment.error}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <circle cx="12" cy="12" r="10" />
              <path d="M12 8v4m0 4h.01" />
            </svg>
          </span>
        )}
        {isPending && (
          <span className="w-2 h-2 rounded-full bg-gray-500 flex-shrink-0" />
        )}
      </div>

      {/* Remove button (hover) */}
      {hovered && !isUploading && (
        <button
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-bg-2 border border-border flex items-center justify-center text-text3 hover:text-danger hover:border-danger/40 transition-colors shadow"
          onClick={(e) => { e.stopPropagation(); onRemove(attachment.id); }}
          title="Remove"
        >
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
            <path d="M6 18 18 6M6 6l12 12" />
          </svg>
        </button>
      )}

      {/* Error tooltip */}
      {isError && attachment.error && (
        <div className="absolute -bottom-1 left-0 right-0 translate-y-full px-1 pt-1 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
          <div className="text-[10px] text-danger bg-danger/10 border border-danger/20 rounded px-1.5 py-0.5 truncate">
            {attachment.error}
          </div>
        </div>
      )}
    </div>
    {viewerOpen && <FilePreviewViewer file={previewFile} onClose={() => setViewerOpen(false)} />}
    </>
  );
}
