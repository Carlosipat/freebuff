import { useEffect, useCallback, useState } from 'react';

interface ImageLightboxProps {
  src: string;
  alt: string;
  onClose: () => void;
}

/**
 * Full-screen image lightbox overlay.
 * - Click anywhere or press Escape to close.
 * - Shows the full-resolution image centered on a dark backdrop.
 * - Download and copy-to-clipboard buttons in a toolbar at the bottom.
 */
export function ImageLightbox({ src, alt, onClose }: ImageLightboxProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    },
    [onClose],
  );

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    // Prevent body scroll while lightbox is open
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [handleKeyDown]);

  /** Convert image src to a Blob for clipboard or alternative download */
  const srcToBlob = useCallback(async (): Promise<Blob | null> => {
    try {
      const resp = await fetch(src);
      if (!resp.ok) throw new Error('Fetch failed');
      return await resp.blob();
    } catch {
      // If src is a data URL, fetch may fail in some browsers — try XMLHttpRequest fallback
      try {
        return await new Promise<Blob>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('GET', src, true);
          xhr.responseType = 'blob';
          xhr.onload = () => resolve(xhr.response);
          xhr.onerror = reject;
          xhr.send();
        });
      } catch {
        return null;
      }
    }
  }, [src]);

  const handleCopy = useCallback(async () => {
    try {
      const blob = await srcToBlob();
      if (!blob) throw new Error('Could not fetch image');

      const mime = blob.type || 'image/png';

      // ClipboardItem may not be available in all browsers (e.g. Firefox)
      if (typeof ClipboardItem !== 'undefined') {
        const clipboardItem = new ClipboardItem({ [mime]: blob });
        await navigator.clipboard.write([clipboardItem]);
      } else {
        // Fallback: copy the image URL as text
        await navigator.clipboard.writeText(src);
      }
      setCopyState('copied');
      setTimeout(() => setCopyState('idle'), 2000);
    } catch (err) {
      console.warn('[ImageLightbox] Copy failed:', err);
      setCopyState('error');
      setTimeout(() => setCopyState('idle'), 2000);
    }
  }, [srcToBlob, src]);

  // Extract filename from alt text or generate one
  const filename = alt
    ? alt.replace(/[^a-zA-Z0-9._-]/g, '_')
    : `image-${Date.now()}`;

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-black/85 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      {/* Close button */}
      <button
        className="absolute top-4 right-4 w-10 h-10 rounded-full bg-black/50 flex items-center justify-center text-white/80 hover:text-white hover:bg-black/70 transition-all z-10"
        onClick={onClose}
        aria-label="Close preview"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" d="M6 18 18 6M6 6l12 12" />
        </svg>
      </button>

      {/* Image */}
      <div className="max-w-[90vw] max-h-[85vh] flex items-center justify-center">
        <img
          src={src}
          alt={alt}
          className="max-w-full max-h-[85vh] object-contain rounded-[12px] shadow-[0_20px_60px_rgba(0,0,0,0.6)] select-none"
          onClick={(e) => e.stopPropagation()}
          draggable={false}
        />
      </div>

      {/* Toolbar: Download + Copy */}
      <div
        className="flex items-center gap-2 mt-4 px-4 py-2 rounded-full bg-black/50 backdrop-blur-sm"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Download button */}
        <a
          href={src}
          download={filename}
          className="flex items-center gap-2 px-4 py-2 rounded-[8px] text-[13px] font-medium text-white/80 hover:text-white hover:bg-white/10 transition-all active:scale-95"
          title="Download image"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
          </svg>
          <span>Download</span>
        </a>

        {/* Divider */}
        <div className="w-px h-5 bg-white/10" />

        {/* Copy button */}
        <button
          onClick={handleCopy}
          className={`flex items-center gap-2 px-4 py-2 rounded-[8px] text-[13px] font-medium transition-all active:scale-95 ${
            copyState === 'copied'
              ? 'text-green-400'
              : copyState === 'error'
                ? 'text-red-400'
                : 'text-white/80 hover:text-white hover:bg-white/10'
          }`}
          title={copyState === 'copied' ? 'Copied!' : copyState === 'error' ? 'Copy failed' : 'Copy image to clipboard'}
        >
          {copyState === 'copied' ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
            </svg>
          ) : copyState === 'error' ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.666 3.888A2.25 2.25 0 0 0 13.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 0 1-.75.75H9a.75.75 0 0 1-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 0 1-2.25 2.25H6.75A2.25 2.25 0 0 1 4.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 0 1 1.927-.184" />
            </svg>
          )}
          <span>{copyState === 'copied' ? 'Copied!' : copyState === 'error' ? 'Failed' : 'Copy'}</span>
        </button>
      </div>
    </div>
  );
}
