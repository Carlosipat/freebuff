import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { getUid } from '@/services/authService';
import { fsWriteUserFile } from '@/services/storageService';
import { publishPreviewSite } from '@/services/hostingService';
import { IconGlobe, IconRefresh, IconCode } from '@/components/Icons';
import { LivePreview } from './LivePreviewRenderer';
import type { Artifact } from '@/types';

const DEFAULT_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Live Preview</title>
    <style>
      body { margin: 0; font-family: ui-sans-serif, system-ui, sans-serif; background: #0f172a; color: #e2e8f0; }
      .hero { min-height: 100vh; display: grid; place-items: center; text-align: center; padding: 2rem; }
      h1 { font-size: clamp(2rem, 4vw, 4rem); margin-bottom: 0.5rem; }
      p { color: #cbd5e1; }
      a { color: #7dd3fc; }
    </style>
  </head>
  <body>
    <div class="hero">
      <div>
        <h1>Live Preview</h1>
        <p>Update the HTML editor to see changes instantly.</p>
      </div>
    </div>
  </body>
</html>
`;

export function LivePreviewView() {
  const { actions } = useApp();
  const [filename, setFilename] = useState('index.html');
  const [code, setCode] = useState(DEFAULT_HTML);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [hostedUrl, setHostedUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'published' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [localBlobUrl, setLocalBlobUrl] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const debounceRef = useRef<number | null>(null);
  const previewIframeRef = useRef<HTMLIFrameElement>(null);

  const uid = useMemo(() => getUid(), []);
  const isGuest = useMemo(() => uid === 'guest', [uid]);
  const userRootDir = useMemo(() => `users/${uid}/live-preview`, [uid]);
  const siteName = useMemo(() => `live-preview-${uid}`, [uid]);

  const fileExtension = useMemo(
    () => filename.trim().split('.').pop()?.toLowerCase() || '',
    [filename],
  );
  const isHtml = useMemo(
    () => fileExtension === 'html' || fileExtension === 'htm',
    [fileExtension],
  );

  const lastPublishAttemptRef = useRef<number>(0);

  const openPreview = useCallback(() => {
    if (previewUrl) {
      window.open(previewUrl, '_blank');
    } else if (localBlobUrl) {
      window.open(localBlobUrl, '_blank');
    }
  }, [previewUrl, localBlobUrl]);

  const updateLocalBlob = useCallback((html: string) => {
    if (localBlobUrl) {
      URL.revokeObjectURL(localBlobUrl);
    }
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    setLocalBlobUrl(url);
    setPreviewUrl(url);
  }, [localBlobUrl]);

  const savePreview = useCallback(async () => {
    if (isGuest) {
      const guestMessage = 'Sign in to publish live previews with Puter hosting.';
      setStatus('error');
      setError(guestMessage);
      actions.showToast(guestMessage, 'info');
      return;
    }

    setStatus('saving');
    setError(null);

    try {
      await fsWriteUserFile(uid, `live-preview/${filename}`, code);
      updateLocalBlob(code);
      setLastSavedAt(Date.now());

      if (isHtml) {
        // Only attempt hosting if enough time has passed since last attempt (prevent API spam)
        const now = Date.now();
        if (now - lastPublishAttemptRef.current > 3000) {
          lastPublishAttemptRef.current = now;
          try {
            const url = await publishPreviewSite(siteName, userRootDir);
            setHostedUrl(url);
            setPreviewUrl(url);
            setStatus('published');
          } catch (publishError: any) {
            // Suppress hosting errors silently - local preview still works
            console.warn('Hosting publish failed (non-critical):', publishError?.message);
            setStatus('idle');
          }
        } else {
          setStatus('idle');
        }
      } else {
        setStatus('idle');
      }
    } catch (err: any) {
      setStatus('error');
      setError(String(err?.message || err || 'Save failed.'));
      actions.showToast('Failed to save live preview file', 'error');
    }
  }, [actions, code, filename, isHtml, siteName, uid, updateLocalBlob, userRootDir]);

  useEffect(() => {
    const hydratePayload = (payload: any) => {
      if (!payload?.code) return;
      setFilename(payload.filename || 'index.html');
      setCode(payload.code);
      delete (window as any).__retraiLivePreviewPayload;
    };

    hydratePayload((window as any).__retraiLivePreviewPayload);

    const handleOpenLivePreview = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      hydratePayload(detail);
    };

    window.addEventListener('retrai-open-live-preview', handleOpenLivePreview as unknown as EventListener);
    return () => {
      window.removeEventListener('retrai-open-live-preview', handleOpenLivePreview as unknown as EventListener);
    };
  }, []);

  useEffect(() => {
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      if (isGuest) {
        updateLocalBlob(code);
        setStatus('idle');
        setError(null);
      } else {
        void savePreview();
      }
    }, 300);
    return () => {
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, [code, filename, savePreview, isGuest, updateLocalBlob]);

  useEffect(() => {
    return () => {
      if (localBlobUrl) {
        URL.revokeObjectURL(localBlobUrl);
      }
    };
  }, [localBlobUrl]);

  return (
    <div className="flex flex-col h-full overflow-hidden" data-testid="live-preview-view">
      <div className="flex flex-col gap-3 px-6 py-5 border-b border-border bg-bg-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-text">Live Preview</p>
            <p className="text-[13px] text-text3 max-w-2xl">Edit an HTML file on the left and watch Puter publish it automatically. A live URL is generated when hosting succeeds.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={savePreview}
              className="inline-flex items-center gap-2 rounded-[10px] border border-border bg-bg py-2 px-3 text-sm font-medium text-text2 hover:bg-bg-3"
            >
              <IconRefresh className="w-4 h-4" />
              Save now
            </button>
            <button
              type="button"
              onClick={openPreview}
              disabled={!previewUrl}
              className="inline-flex items-center gap-2 rounded-[10px] bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-accent2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <IconGlobe className="w-4 h-4" />
              Open preview
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 items-center text-[13px] text-text3">
          <span>Auto-run debounce: 300ms</span>
          <span>Preview path: <code className="rounded-[6px] bg-bg-3 px-2 py-1 text-text2">{userRootDir}/{filename}</code></span>
          {hostedUrl && (
            <span>Hosted URL: <a href={hostedUrl} target="_blank" rel="noreferrer" className="text-accent hover:text-accent2">{hostedUrl}</a></span>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-hidden">
        <div className="grid h-full grid-cols-1 gap-4 p-6 xl:grid-cols-[1.05fr_1fr]">
          <div className="flex h-full flex-col rounded-[22px] border border-border bg-bg-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.03)]">
            <div className="flex flex-col gap-2 border-b border-border/60 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-2 rounded-full bg-bg px-3 py-1 text-[12px] text-text3 ring-1 ring-white/5">
                  <IconCode className="w-4 h-4" />
                  HTML Editor
                </div>
                <span className="text-[12px] text-text3">File: </span>
                <input
                  value={filename}
                  onChange={(event) => setFilename(event.target.value)}
                  className="min-w-[160px] rounded-[12px] border border-border bg-bg px-3 py-2 text-sm text-text outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
                />
              </div>
              <div className="flex items-center gap-2 text-[12px] text-text3">
                <span>Status: </span>
                <span className={`rounded-full px-2 py-1 font-medium ${status === 'published' ? 'bg-emerald-500/10 text-emerald-300' : status === 'saving' ? 'bg-sky-500/10 text-sky-300' : status === 'error' ? 'bg-red-500/10 text-red-300' : 'bg-bg-2 text-text3'}`}>
                  {status === 'published' ? 'Published' : status === 'saving' ? 'Saving' : status === 'error' ? 'Error' : 'Ready'}
                </span>
              </div>
            </div>

            <textarea
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className="h-full min-h-[320px] w-full resize-none border-0 bg-transparent px-4 py-4 text-sm leading-6 text-text outline-none focus:outline-none"
              spellCheck={false}
            />
          </div>

          <div className="flex h-full flex-col overflow-hidden rounded-[22px] border border-border bg-bg-3">
            <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-4">
              <div>
                <p className="text-sm font-semibold text-text">Preview frame</p>
                <p className="text-[12px] text-text3">Hosted preview updates automatically for HTML files.</p>
              </div>
              {error && <p className="text-[12px] text-red-300">{error}</p>}
            </div>
            <div className="flex-1 bg-[#020617]">
              {isHtml ? (
                <iframe
                  ref={previewIframeRef}
                  src={previewUrl || undefined}
                  title="Live code preview"
                  className="h-full w-full border-0 bg-[#020617]"
                  sandbox="allow-scripts allow-forms"
                />
              ) : (
                <LivePreview artifact={{
                  id: 'live-preview',
                  filename,
                  language: fileExtension,
                  code,
                  createdAt: Date.now(),
                  type: 'code',
                  fsPath: previewUrl || undefined,
                }} />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
