import { useState, useCallback } from 'react';
import { copyToClipboard, formatDateTime, formatFileSize } from '@/utils/helpers';
import { useApp } from '@/context/AppContext';
import { ImageLightbox } from '@/components/chat/ImageLightbox';
import { PuterImage, extractPuterPath } from '@/components/chat/PuterImage';
import type { MessageAttachment } from '@/types';

interface UserBubbleProps {
  content: string;
  createdAt: number;
  messageId: string;
  onEdit?: (newContent: string) => void;
  /** Retry this user message — removes paired AI response and re-sends at bottom */
  onRetry?: () => void;
  /** Attached files shown as preview chips above the text */
  attachments?: MessageAttachment[];
}

/**
 * User message bubble — right-aligned pill shape.
 * - Collapsible if longer than 2 lines
 * - Shows truncated preview with expand toggle
 * - Edit and copy actions on hover
 * - Attachments are clickable for live preview
 */
export function UserBubble({ content, createdAt, messageId,  onEdit,
  onRetry,
  attachments
}: UserBubbleProps) {
  const { actions } = useApp();
  const [expanded, setExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(content);
  const [justCopied, setJustCopied] = useState(false);

  // Image lightbox state
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [lightboxAlt, setLightboxAlt] = useState('');
  // Track resolved Puter URLs per attachment ID for lightbox access
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});

  // Check if content is long enough to warrant truncation (~80 chars = ~2 lines)
  const isLong = content.length > 80;
  const displayContent = isLong && !expanded ? content.slice(0, 80) + '…' : content;

  const handleSaveEdit = useCallback(() => {
    if (onEdit && editText.trim()) {
      onEdit(editText.trim());
      setIsEditing(false);
    }
  }, [onEdit, editText]);

  // ─── Attachment click handlers ───
  const handleAttachmentClick = useCallback((att: MessageAttachment) => {
    if (att.kind === 'image') {
      // Open image lightbox — prefer resolved Puter URL, then base64
      // NOTE: att.previewUrl is a blob URL that gets revoked after sending,
      // so it's always stale for historical messages — do NOT use it.
      const puterPathFromContent = att.content ? extractPuterPath(att.content) : undefined;
      const resolved = puterPathFromContent ? resolvedUrls[puterPathFromContent] : undefined;
      const src = resolved || att.base64;
      if (src) {
        setLightboxSrc(src);
        setLightboxAlt(att.name);
      }
    } else if ((att.kind === 'code' || att.kind === 'text') && att.content) {
      // Open file content in the artifact panel
      const ext = att.name.split('.').pop() || '';
      const langMap: Record<string, string> = {
        ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
        py: 'python', go: 'go', rs: 'rust', java: 'java', c: 'c', cpp: 'cpp',
        rb: 'ruby', php: 'php', swift: 'swift', kt: 'kotlin', scala: 'scala',
        dart: 'dart', lua: 'lua', r: 'r', pl: 'perl', sh: 'bash', bash: 'bash',
        sql: 'sql', vue: 'vue', svelte: 'svelte', astro: 'astro',
        html: 'html', htm: 'html', css: 'css', scss: 'scss', less: 'less',
        json: 'json', xml: 'xml', yaml: 'yaml', yml: 'yaml', md: 'markdown',
        csv: 'csv', toml: 'toml', ini: 'ini', cfg: 'cfg',
      };
      const language = langMap[ext] || ext || 'text';

      window.dispatchEvent(new CustomEvent('retrai-show-artifact-panel', {
        detail: {
          artifact: {
            id: 'file-' + att.id,
            filename: att.name,
            language,
            code: att.content,
            createdAt: Date.now(),
            type: 'code',
          },
          sessionId: (window as any).__retraiSessionId || undefined,
        },
      }));
    } else if (att.content) {
      // For PDFs and other types with content — show a simple content preview modal
      // Dispatch as artifact panel for text-based content
      window.dispatchEvent(new CustomEvent('retrai-show-artifact-panel', {
        detail: {
          artifact: {
            id: 'file-' + att.id,
            filename: att.name,
            language: 'text',
            code: att.content,
            createdAt: Date.now(),
            type: 'code',
          },
          sessionId: (window as any).__retraiSessionId || undefined,
        },
      }));
    } else {
      actions.showToast(`📎 ${att.name} — ${formatFileSize(att.size)}`, 'info');
    }
  }, [actions, resolvedUrls]);

  // Track resolved Puter URLs per attachment
  const handleResolvedUrl = useCallback((_attId: string, path: string) => (url: string) => {
    setResolvedUrls(prev => ({ ...prev, [path]: url }));
  }, []);

  // ─── Attachment preview chips (clickable) ───
  const renderAttachments = () => {
    if (!attachments || attachments.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-1.5 mb-2">
        {attachments.map((att) => {
          if (att.kind === 'image') {
            const puterContent = att.content ? extractPuterPath(att.content) : undefined;
            return (
              // Unified card: outer wrapper with border wraps both image and caption
              // Images are constrained to a small default-size box (max 200px)
              // instead of stretching to full bubble width. Click to view full-size.
              <div
                key={att.id}
                className="rounded-[12px] border border-[#2d2d2d] overflow-hidden"
                style={{ maxWidth: '200px', width: 'fit-content' }}
              >
                <button
                  className="relative cursor-pointer group/image transition-all duration-150 hover:shadow-[0_4px_16px_rgba(0,0,0,0.4)] focus:outline-none focus:ring-2 focus:ring-accent/50 bg-[#1a1a1a]"
                  title={`Click to view full-size ${att.name}`}
                  onClick={() => handleAttachmentClick(att)}
                >
                  <div className="flex items-center justify-center transition-transform duration-200 group-hover/image:scale-[1.02]" style={{ maxHeight: '160px', width: '200px' }}>
                    <PuterImage
                      puterPath={puterContent}
                      base64={att.base64}
                      fallbackUrl={undefined}
                      alt={att.name}
                      className="max-w-full max-h-full w-full h-full object-contain"
                      onResolved={handleResolvedUrl(att.id, puterContent || '')}
                    />
                  </div>
                  {/* Hover overlay with zoom icon */}
                  <div className="absolute inset-0 bg-black/0 group-hover/image:bg-black/20 transition-all duration-200 flex items-center justify-center rounded-[12px]">
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-[8px] bg-black/50 backdrop-blur-sm opacity-0 group-hover/image:opacity-100 transition-opacity duration-200">
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="white"
                        strokeWidth={2}
                        className="drop-shadow"
                      >
                        <circle cx="11" cy="11" r="8" />
                        <path d="m21 21-4.35-4.35" />
                        <path d="M11 8v6M8 11h6" />
                      </svg>
                      <span className="text-white text-[12px] font-medium">View full size</span>
                    </div>
                  </div>
                  {/* File name label at bottom */}
                  <div className="absolute bottom-0 left-0 right-0 px-2 py-1 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover/image:opacity-100 transition-opacity duration-200">
                    <span className="text-[11px] text-white/90 truncate block">{att.name}</span>
                  </div>
                </button>
                {/* Caption bar — shown inside the unified card when caption is provided */}
                {att.caption && (
                  <div className="bg-[#111111] border-t border-[#2d2d2d] px-3 py-1.5 text-[12px] text-[#888] italic break-words">
                    📋 {att.caption}
                  </div>
                )}
              </div>
            );
          }
          return (
            <button
              key={att.id}
              className="flex items-center gap-2 px-3 py-2 rounded-[10px] text-[12px] border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.04)] hover:bg-[rgba(255,255,255,0.08)] hover:border-accent/30 transition-all duration-150 cursor-pointer group/file focus:outline-none focus:ring-2 focus:ring-accent/50"
              title={`Click to preview ${att.name}`}
              onClick={() => handleAttachmentClick(att)}
            >
              <span className="text-[18px] leading-none shrink-0">
                {att.kind === 'pdf' ? '📄' : att.kind === 'code' ? '</>' : att.kind === 'text' ? '≡' : '📎'}
              </span>
              <span className="max-w-[140px] truncate font-medium">{att.name}</span>
              <span className="text-text3 text-[10px] font-mono">{formatFileSize(att.size)}</span>
              {/* External link icon on hover */}
              <svg
                width="11"
                height="11"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="text-text3 opacity-0 group-hover/file:opacity-100 transition-opacity shrink-0"
              >
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                <polyline points="15 3 21 3 21 9" />
                <line x1="10" y1="14" x2="21" y2="3" />
              </svg>
            </button>
          );
        })}
      </div>
    );
  };

  if (isEditing) {
    return (
      <div className="flex justify-end px-6 py-1.5 max-md:px-3 max-sm:px-2">
        <div className="max-w-[72%] max-sm:max-w-[88%] w-full">
          <textarea
            className="w-full px-4 py-2.5 text-[14px] leading-relaxed rounded-[12px] resize-none min-h-[60px] outline-none"
            style={{
              color: 'var(--text)',
              backgroundColor: 'var(--bg3)',
              border: '1px solid var(--border2)',
            }}
            value={editText}
            onChange={e => setEditText(e.target.value)}
            autoFocus
          />
          <div className="flex gap-2 mt-1.5 justify-end">
            <button
              onClick={() => setIsEditing(false)}
              className="px-3 py-1 rounded-[6px] text-[11px] transition-colors"
              style={{ color: 'var(--text3)' }}
            >
              Cancel
            </button>
            <button
              onClick={handleSaveEdit}
              className="px-3 py-1 rounded-[6px] text-[11px] font-medium text-white transition-colors"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Save
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-end px-6 py-1.5 max-md:px-3 max-sm:px-2 group">
      <div className="relative max-w-[72%] max-sm:max-w-[88%]">
        {/* Message bubble — pill shape */}
        <div
          className="px-4 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap"
          style={{
            backgroundColor: 'var(--bg3)',
            color: 'var(--text)',
            borderRadius: '18px 18px 4px 18px',
          }}
        >
          {renderAttachments()}
          {displayContent}
        </div>

        {/* Expand/collapse toggle for long messages */}
        {isLong && (
          <button
            className="flex items-center gap-1 mt-1 text-[11px] font-medium transition-colors hover:opacity-80"
            style={{ color: 'var(--text3)' }}
            onClick={() => setExpanded(!expanded)}
          >
            <svg
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              className={`transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`}
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
            {expanded ? 'Show less' : `Show more (${content.length} chars)`}
          </button>
        )}

        {/* Hover actions row */}
        <div
          className="absolute -bottom-5 left-0 right-0 flex gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity"
        >
          {/* Retry button */}
          {onRetry && (
            <button
              onClick={onRetry}
              className="px-1.5 py-0.5 rounded-[4px] text-[10px] transition-colors hover:text-[var(--accent)]"
              style={{ color: 'var(--text3)' }}
              title="Retry — re-send this message, removes the previous AI response"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
              </svg>
            </button>
          )}
          {/* Edit button */}
          {onEdit && (
            <button
              onClick={() => { setEditText(content); setIsEditing(true); }}
              className="px-1.5 py-0.5 rounded-[4px] text-[10px] transition-colors"
              style={{ color: 'var(--text3)' }}
              title="Edit"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" />
              </svg>
            </button>
          )}

          {/* Copy button — copies text content, and if no text but image attachments exist, copies the image base64 */}
          <button
            onClick={async () => {
              // If there's text content, copy it (existing behavior)
              if (content.trim()) {
                const ok = await copyToClipboard(content);
                if (ok) {
                  setJustCopied(true);
                  setTimeout(() => setJustCopied(false), 2000);
                  actions.showToast('Copied to clipboard', 'success');
                }
                return;
              }
              // No text content — try copying the first image attachment as an actual image blob
              if (attachments && attachments.length > 0) {
                const firstImage = attachments.find(a =>
                  a.kind === 'image' && (a.base64 || (typeof a.content === 'string' && a.content.startsWith('data:')))
                );
                const imageData = firstImage?.base64 || (firstImage?.content?.startsWith('data:') ? firstImage.content : null);
                if (imageData) {
                  try {
                    // Convert base64 data URL to blob and write as actual image to clipboard
                    const response = await fetch(imageData);
                    const blob = await response.blob();
                    await navigator.clipboard.write([
                      new ClipboardItem({ [blob.type]: blob }),
                    ]);
                    setJustCopied(true);
                    setTimeout(() => setJustCopied(false), 2000);
                    actions.showToast(`Copied ${firstImage!.name} as image`, 'success');
                    return;
                  } catch {
                    // Fall back to copying image data as text if blob copy fails
                    try {
                      await navigator.clipboard.writeText(imageData);
                      setJustCopied(true);
                      setTimeout(() => setJustCopied(false), 2000);
                      actions.showToast(`Copied ${firstImage!.name} as data URL`, 'success');
                      return;
                    } catch { /* clipboard unavailable */ }
                  }
                }
              }
              // Fallback: show a helpful message
              actions.showToast('No text or image content to copy', 'info');
            }}
            className="px-1.5 py-0.5 rounded-[4px] text-[10px] transition-colors"
            style={{ color: justCopied ? 'var(--accent)' : 'var(--text3)' }}
            title="Copy"
          >
            {justCopied ? (
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="m4.5 12.75 6 6 9-13.5" />
              </svg>
            ) : (
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="M8 16H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2m-6 12h8a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2z" />
              </svg>
            )}
          </button>

          <span className="text-[9px] px-1 py-0.5" style={{ color: 'var(--text3)' }}>
            {formatDateTime(createdAt)}
          </span>
        </div>
      </div>

      {/* Image lightbox */}
      {lightboxSrc && (
        <ImageLightbox
          src={lightboxSrc}
          alt={lightboxAlt}
          onClose={() => setLightboxSrc(null)}
        />
      )}
    </div>
  );
}
