import { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Extract a Puter FS path from various input formats:
 * - "puter_path::~/..." → "~/..."
 * - "~/..." → "~/..."
 * - "/users/uid/..." → "/users/uid/..."
 * - null/undefined → undefined
 */
function extractPuterPath(src: string | undefined | null): string | undefined {
  if (!src) return undefined;
  const PUTER_PATH_PREFIX = 'puter_path::';
  if (src.startsWith(PUTER_PATH_PREFIX)) {
    return src.slice(PUTER_PATH_PREFIX.length);
  }
  if (src.startsWith('~') || src.startsWith('/')) {
    return src;
  }
  return undefined;
}

/**
 * Hook to resolve a Puter FS path to a browser-readable HTTP download URL.
 * 
 * @param puterPath - A Puter FS path like "~/_retrai_uploads/..." or "puter_path::~/..."
 * @returns The resolved HTTP URL (empty string while loading)
 */
function usePuterImage(puterPath: string | undefined): { resolvedUrl: string; loading: boolean; error: boolean } {
  const [resolvedUrl, setResolvedUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const cancelledRef = useRef(false);

  useEffect(() => {
    const path = extractPuterPath(puterPath);
    if (!path) {
      setLoading(false);
      setError(false);
      setResolvedUrl('');
      return;
    }

    cancelledRef.current = false;
    setLoading(true);
    setError(false);
    setResolvedUrl('');

    async function resolve() {
      try {
        const { getPuter } = await import('@/services/puter');
        const puter = getPuter();
        if (!puter?.fs?.getDownloadUrl) {
          throw new Error('puter.fs.getDownloadUrl not available');
        }
        const url: string = await puter.fs.getDownloadUrl(path);
        if (!cancelledRef.current) {
          setResolvedUrl(url);
          setLoading(false);
          setError(false);
        }
      } catch (err) {
        console.warn('[PuterImage] Failed to resolve Puter path:', err);
        if (!cancelledRef.current) {
          setLoading(false);
          setError(true);
        }
      }
    }

    resolve();

    return () => {
      cancelledRef.current = true;
    };
  }, [puterPath]);

  return { resolvedUrl, loading, error };
}

interface PuterImageProps {
  /** Puter FS path or content string containing puter_path:: prefix */
  puterPath?: string;
  /** Fallback base64 data URL */
  base64?: string;
  /** Fallback blob/preview URL */
  fallbackUrl?: string;
  /** Alt text */
  alt: string;
  /** Class name for the img element */
  className?: string;
  /** Called with the resolved HTTP URL when available */
  onResolved?: (url: string) => void;
}

/**
 * Renders an image from a Puter FS path with automatic URL resolution,
 * loading skeleton, and error fallback states.
 * 
 * Resolution priority: puter.fs.getDownloadUrl → base64 → fallbackUrl
 */
export function PuterImage({
  puterPath,
  base64,
  fallbackUrl,
  alt,
  className = '',
  onResolved,
}: PuterImageProps) {
  const { resolvedUrl, loading, error } = usePuterImage(puterPath);
  const [imageLoaded, setImageLoaded] = useState(false);

  // Use the best available source
  const src = resolvedUrl || base64 || fallbackUrl || '';

  // Notify parent when resolved URL becomes available
  useEffect(() => {
    if (resolvedUrl && onResolved) {
      onResolved(resolvedUrl);
    }
  }, [resolvedUrl, onResolved]);

  // Reset imageLoaded when src changes
  useEffect(() => {
    setImageLoaded(false);
  }, [src]);

  const handleImageLoad = useCallback(() => {
    setImageLoaded(true);
  }, []);

  const hasSource = !!src;
  const showShimmer = (loading && !hasSource) || (hasSource && !imageLoaded);

  // Error / no source state (no shimmer, just error display)
  if (error && !hasSource) {
    return (
      <div
        className={`rounded-[10px] bg-[rgba(255,255,255,0.04)] border border-[rgba(255,255,255,0.08)] flex flex-col items-center justify-center gap-1.5 p-4 ${className}`}
        style={{ minWidth: 120, minHeight: 80 }}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          className="text-text3/50"
        >
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="m21 15-5-5L5 21" />
          <path d="M3 3l18 18" />
        </svg>
        <span className="text-[10px] text-text3/60 truncate max-w-full px-2">{alt}</span>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden ${className}`} style={{ minWidth: 120, minHeight: 80 }}>
      {/* Shimmer overlay — visible while URL resolves or image loads */}
      {showShimmer && (
        <div
          className="absolute inset-0 z-10"
          style={{
            background: 'linear-gradient(90deg, #1a1a1a 25%, #2a2a2a 50%, #1a1a1a 75%)',
            backgroundSize: '200% 100%',
            animation: 'shimmer 1.5s infinite linear',
            borderRadius: 'inherit',
          }}
        />
      )}

      {/* Actual image — hidden until loaded, then fades in */}
      {hasSource && (
        <img
          src={src}
          alt={alt}
          className="w-full h-full"
          style={{
            objectFit: 'contain',
            opacity: imageLoaded ? 1 : 0,
            transition: 'opacity 0.3s ease',
          }}
          loading="lazy"
          onLoad={handleImageLoad}
          onError={(e) => {
            // If the resolved URL fails to load, try falling back to base64
            if (src === resolvedUrl && base64) {
              (e.currentTarget as HTMLImageElement).src = base64;
            }
            // Even on error, hide the shimmer and show what we have
            setImageLoaded(true);
          }}
        />
      )}
    </div>
  );
}

export { usePuterImage, extractPuterPath };
