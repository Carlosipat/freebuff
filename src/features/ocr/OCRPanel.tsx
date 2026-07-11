/**
 * OCRPanel.tsx — OCR Processing Panel
 *
 * Standalone UI for extracting text from images using Puter's AI OCR.
 *
 * Features:
 *   - Single or multi-image selection via file picker, drag-drop, or paste
 *   - Image preview shown immediately on selection (before OCR starts)
 *   - Batch processing with per-file progress tracking
 *   - Results displayed inline per image
 *   - Save results to app-scoped Puter FS storage
 *   - "No text found" shown as a normal outcome (not an error)
 *   - One failed file never blocks the rest of the batch
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import {
  extractTextFromImage,
  batchExtractText,
  saveOCRResults,
  type OCRBatchResult,
} from '@/services/ocrService';
import { UploadProgressRing } from '@/components/chat/UploadProgressRing';
import { getCurrentSessionId } from '@/services/chatService';

// ─── Helpers ───

function fileToDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

/** Format bytes to a human-readable string */
function formatSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Result state for a single processed image */
interface ImageResult {
  id: string;
  file: File;
  dataURL: string;
  status: 'pending' | 'processing' | 'done' | 'error';
  text?: string;
  charCount?: number;
  error?: string;
}

export function OCRPanel() {
  const { actions } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  const [images, setImages] = useState<ImageResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      images.forEach(img => {
        if (img.dataURL.startsWith('blob:')) URL.revokeObjectURL(img.dataURL);
      });
    };
  }, []);

  // ─── File Loading ───

  const loadFiles = useCallback(async (files: FileList | File[]) => {
    const valid: ImageResult[] = [];
    let invalidCount = 0;

    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) {
        // Reject non-image files with an inline error entry
        valid.push({
          id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          file,
          dataURL: '',
          status: 'error',
          error: `Not an image file. Type: "${file.type || 'unknown'}"`,
        });
        invalidCount++;
        continue;
      }

      // Show preview immediately via blob URL
      const dataURL = await fileToDataURL(file);
      valid.push({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        dataURL,
        status: 'pending',
      });
    }

    setImages(prev => [...prev, ...valid]);
    setSavedPath(null);

    if (invalidCount > 0) {
      actions.showToast(`${invalidCount} non-image file(s) rejected`, 'error');
    }
  }, [actions]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      loadFiles(files);
    }
    e.target.value = '';
  }, [loadFiles]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length > 0) {
      loadFiles(e.dataTransfer.files);
    }
  }, [loadFiles]);

  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length > 0) {
      loadFiles(files);
    }
  }, [loadFiles]);

  // ─── OCR Processing ───

  const runOCR = useCallback(async () => {
    const pending = images.filter(img => img.status === 'pending');
    if (pending.length === 0) {
      actions.showToast('No pending images to process', 'info');
      return;
    }

    setIsProcessing(true);
    setSavedPath(null);

    // Mark all pending as processing
    setImages(prev => prev.map(img =>
      img.status === 'pending' ? { ...img, status: 'processing' as const } : img,
    ));

    try {
      const files = pending.map(img => img.file);
      let completed = 0;

      const batchResult = await batchExtractText(files, (done, total) => {
        // Update per-image status as they complete
        completed = done;
        // No need to update individual status here — batchExtractText handles it
      });

      // Map results back to our ImageResult array
      setImages(prev => prev.map(img => {
        const match = batchResult.items.find(
          (item: any) => item.filename === img.file.name,
        );
        if (!match || img.status === 'error') return img;

        return {
          ...img,
          status: match.status === 'done' ? ('done' as const) : ('error' as const),
          text: match.text,
          charCount: match.charCount,
          error: match.error,
        };
      }));

      // Save results to Puter FS
      const sessionId = getCurrentSessionId() || 'temp';
      try {
        const path = await saveOCRResults(sessionId, batchResult);
        setSavedPath(path);
      } catch (saveErr: any) {
        console.warn('[OCRPanel] Failed to save results to Puter FS:', saveErr);
      }

      // Show summary toast
      const s = batchResult.summary;
      if (s.failed === 0 && s.empty > 0) {
        actions.showToast(
          `OCR complete — ${s.succeeded - s.empty} with text, ${s.empty} empty`,
          'info',
        );
      } else if (s.failed > 0) {
        actions.showToast(
          `OCR complete — ${s.succeeded} succeeded, ${s.failed} failed`,
          s.failed === s.total ? 'error' : 'info',
        );
      } else {
        actions.showToast(
          `OCR complete — ${s.succeeded} image(s) processed`,
          'success',
        );
      }
    } catch (err: any) {
      actions.showToast('OCR batch failed: ' + (err?.message || 'Unknown error'), 'error');
    } finally {
      setIsProcessing(false);
    }
  }, [images, actions]);

  // ─── Single-image removal ───

  const removeImage = useCallback((id: string) => {
    setImages(prev => {
      const img = prev.find(i => i.id === id);
      if (img?.dataURL.startsWith('blob:')) URL.revokeObjectURL(img.dataURL);
      return prev.filter(i => i.id !== id);
    });
    setSavedPath(null);
  }, []);

  // ─── Clear all ───

  const handleClear = useCallback(() => {
    images.forEach(img => {
      if (img.dataURL.startsWith('blob:')) URL.revokeObjectURL(img.dataURL);
    });
    setImages([]);
    setSavedPath(null);
    setExpandedId(null);
  }, [images]);

  // ─── Copy text to clipboard ───

  const handleCopyAll = useCallback(() => {
    const text = images
      .filter(img => img.text)
      .map(img => `--- ${img.file.name} ---\n${img.text}`)
      .join('\n\n');
    if (text) {
      navigator.clipboard.writeText(text);
      actions.showToast('Copied all text', 'success');
    }
  }, [images, actions]);

  // ─── Derived state ───

  const pendingCount = images.filter(i => i.status === 'pending').length;
  const processingCount = images.filter(i => i.status === 'processing').length;
  const doneCount = images.filter(i => i.status === 'done').length;
  const errorCount = images.filter(i => i.status === 'error').length;
  const totalProgress = images.length > 0
    ? Math.round(((doneCount + errorCount) / images.length) * 100)
    : 0;

  return (
    <div className="flex flex-col h-full overflow-hidden bg-bg" onPaste={handlePaste}>
      {/* Header */}
      <div className="px-6 py-4 border-b border-border flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-[10px] bg-[#6366f1]/20 flex items-center justify-center text-[18px]">
            🔤
          </div>
          <div>
            <h1 className="text-[18px] font-bold">OCR Text Extraction</h1>
            <p className="text-[11px] text-text3">
              Extract text from images using AI-powered OCR
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Batch progress ring */}
          {isProcessing && (
            <UploadProgressRing progress={totalProgress} size={28} strokeWidth={2.5} />
          )}

          {images.length > 0 && (
            <>
              {doneCount > 0 && (
                <button
                  onClick={handleCopyAll}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium border border-border text-text3 hover:text-text hover:bg-bg-3 transition-colors active:scale-[0.97]"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.666 3.888A2.25 2.25 0 0 0 13.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 0 1-.75.75H9a.75.75 0 0 1-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 0 1-2.25 2.25H6.75A2.25 2.25 0 0 1 4.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 0 1 1.927-.184" />
                  </svg>
                  Copy All
                </button>
              )}
              <button
                onClick={handleClear}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium border border-border text-text3 hover:text-text hover:bg-bg-3 transition-colors active:scale-[0.97]"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
                Clear
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left panel — Upload area + Image grid */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Upload area (shown when no images loaded) */}
          {images.length === 0 ? (
            <div
              ref={dropRef}
              className="flex-1 flex flex-col items-center justify-center gap-3 m-4 rounded-[12px] border-2 border-dashed transition-colors cursor-pointer"
              style={{
                borderColor: dragOver ? '#6366f1' : 'var(--border2)',
                backgroundColor: dragOver ? 'rgba(99,102,241,0.04)' : 'transparent',
              }}
              onDragOver={e => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <div className="text-[40px] opacity-40">🔍</div>
              <div className="text-center">
                <p className="text-[14px] font-medium" style={{ color: 'var(--text2)' }}>
                  Drop images here
                </p>
                <p className="text-[11px] mt-1" style={{ color: 'var(--text3)' }}>
                  or click to browse · Ctrl+V to paste
                </p>
                <p className="text-[10px] mt-2" style={{ color: 'var(--text4)' }}>
                  Supports PNG, JPG, GIF, WebP, BMP · Multiple files supported
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleFileSelect}
              />
            </div>
          ) : (
            /* Image grid with results */
            <div className="flex-1 overflow-y-auto p-4">
              {/* Toolbar when images are loaded */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <label className="cursor-pointer px-3 py-1.5 rounded-[6px] text-[11px] font-medium border border-border text-text3 hover:text-text hover:bg-bg-3 transition-colors active:scale-[0.97] flex items-center gap-1.5">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                    </svg>
                    Add Images
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={handleFileSelect}
                    />
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  {/* Count badge */}
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text3)' }}>
                    {images.length} image{images.length !== 1 ? 's' : ''}
                    {doneCount > 0 && ` · ${doneCount} done`}
                    {errorCount > 0 && ` · ${errorCount} failed`}
                  </span>

                  {/* Run OCR button */}
                  <button
                    onClick={runOCR}
                    disabled={isProcessing || pendingCount === 0}
                    className="flex items-center gap-1.5 px-4 py-1.5 rounded-[6px] text-[12px] font-semibold transition-all hover:brightness-110 active:scale-[0.97] disabled:opacity-40 disabled:cursor-not-allowed"
                    style={{
                      backgroundColor: 'rgba(99,102,241,0.12)',
                      color: doneCount > 0 ? '#22c55e' : '#818cf8',
                    }}
                  >
                    {isProcessing ? (
                      <>
                        <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
                        </svg>
                        Processing {doneCount + errorCount}/{images.length}...
                      </>
                    ) : doneCount > 0 ? (
                      <>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        Re-run OCR
                      </>
                    ) : (
                      <>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09Z" />
                        </svg>
                        Run OCR on {pendingCount} pending
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Saved path indicator */}
              {savedPath && (
                <div className="mb-3 px-3 py-2 rounded-[6px] flex items-center gap-2 text-[11px]"
                  style={{ backgroundColor: 'rgba(34,197,94,0.08)', color: '#22c55e' }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                  </svg>
                  <span className="flex-1 truncate">Results saved to: {savedPath}</span>
                  <a
                    href="#"
                    onClick={(e) => { e.preventDefault(); navigator.clipboard.writeText(savedPath); actions.showToast('Path copied', 'success'); }}
                    className="underline hover:no-underline"
                  >
                    Copy path
                  </a>
                </div>
              )}

              {/* Image cards */}
              <div className="grid grid-cols-1 gap-4">
                {images.map((img) => (
                  <div
                    key={img.id}
                    className="rounded-[10px] border overflow-hidden transition-all"
                    style={{
                      borderColor: img.status === 'error'
                        ? 'rgba(239,68,68,0.3)'
                        : img.status === 'done'
                        ? 'rgba(34,197,94,0.2)'
                        : 'var(--border)',
                    }}
                  >
                    <div className="flex gap-4 p-3">
                      {/* Thumbnail */}
                      <div className="w-[120px] h-[90px] shrink-0 rounded-[6px] overflow-hidden bg-bg-3/50 flex items-center justify-center">
                        {img.dataURL ? (
                          <img
                            src={img.dataURL}
                            alt={img.file.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="text-[24px] opacity-30">🗑️</div>
                        )}
                      </div>

                      {/* Info + Results */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[13px] font-medium text-text truncate">
                              {img.file.name}
                            </p>
                            <p className="text-[10px] mt-0.5" style={{ color: 'var(--text4)' }}>
                              {formatSize(img.file.size)} · {img.file.type || 'unknown'}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* Status badge */}
                            {img.status === 'pending' && (
                              <span className="px-1.5 py-0.5 rounded-[4px] text-[9px] font-medium"
                                style={{ backgroundColor: 'rgba(99,102,241,0.1)', color: '#818cf8' }}>
                                Pending
                              </span>
                            )}
                            {img.status === 'processing' && (
                              <div className="flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#fbbf24] animate-pulse" />
                                <span className="px-1.5 py-0.5 rounded-[4px] text-[9px] font-medium"
                                  style={{ backgroundColor: 'rgba(251,191,36,0.1)', color: '#fbbf24' }}>
                                  OCR...
                                </span>
                              </div>
                            )}
                            {img.status === 'done' && (
                              <span className="px-1.5 py-0.5 rounded-[4px] text-[9px] font-medium"
                                style={{
                                  backgroundColor: img.text
                                    ? 'rgba(34,197,94,0.1)'
                                    : 'rgba(148,163,184,0.1)',
                                  color: img.text ? '#22c55e' : 'var(--text3)',
                                }}>
                                {img.text ? `${img.charCount} chars` : 'No text'}
                              </span>
                            )}
                            {img.status === 'error' && (
                              <span className="px-1.5 py-0.5 rounded-[4px] text-[9px] font-medium"
                                style={{ backgroundColor: 'rgba(239,68,68,0.1)', color: '#f87171' }}>
                                Error
                              </span>
                            )}

                            <button
                              onClick={() => removeImage(img.id)}
                              className="p-1 rounded-[4px] hover:bg-bg-3 transition-colors"
                              title="Remove"
                            >
                              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} style={{ color: 'var(--text3)' }}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                              </svg>
                            </button>
                          </div>
                        </div>

                        {/* Error message */}
                        {img.status === 'error' && img.error && (
                          <div className="mt-2 px-2.5 py-1.5 rounded-[5px] text-[11px]"
                            style={{ backgroundColor: 'rgba(239,68,68,0.06)', color: '#f87171' }}>
                            {img.error}
                          </div>
                        )}

                        {/* Extracted text (collapsible) */}
                        {img.status === 'done' && (
                          <div className="mt-2">
                            {img.text ? (
                              <>
                                <button
                                  onClick={() => setExpandedId(expandedId === img.id ? null : img.id)}
                                  className="flex items-center gap-1 text-[10px] font-medium mb-1 transition-colors"
                                  style={{ color: 'var(--text3)' }}
                                >
                                  <svg
                                    width="10" height="10" viewBox="0 0 24 24" fill="none"
                                    stroke="currentColor" strokeWidth={2}
                                    style={{ transform: expandedId === img.id ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }}
                                  >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                                  </svg>
                                  {expandedId === img.id ? 'Hide text' : 'Show text'}
                                </button>

                                {expandedId === img.id && (
                                  <div className="px-2.5 py-2 rounded-[5px] text-[11.5px] leading-relaxed whitespace-pre-wrap max-h-[300px] overflow-y-auto"
                                    style={{ backgroundColor: 'rgba(0,0,0,0.15)', color: 'var(--text2)' }}>
                                    {img.text}
                                  </div>
                                )}
                              </>
                            ) : (
                              <p className="text-[11px] mt-1" style={{ color: 'var(--text3)' }}>
                                No text detected in this image.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right panel — Tips / Help */}
        {images.length === 0 && (
          <div className="w-[300px] shrink-0 flex flex-col border-l border-border p-5"
            style={{ backgroundColor: 'rgba(255,255,255,0.015)' }}>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider mb-4" style={{ color: 'var(--text3)' }}>
              Tips
            </h3>
            <ul className="space-y-3 text-[11.5px] leading-relaxed" style={{ color: 'var(--text3)' }}>
              <li className="flex gap-2">
                <span className="shrink-0 mt-0.5">📸</span>
                <span>Crisp, high-contrast images produce the best OCR results.</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 mt-0.5">📄</span>
                <span>Supports PNG, JPG, GIF, WebP, and BMP formats.</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 mt-0.5">📋</span>
                <span>Paste an image from clipboard with <kbd className="px-1 py-0.5 rounded text-[10px]" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}>Ctrl+V</kbd>.</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 mt-0.5">📦</span>
                <span>Select multiple images at once for batch processing.</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 mt-0.5">💾</span>
                <span>Results are automatically saved to Puter cloud storage after processing.</span>
              </li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
