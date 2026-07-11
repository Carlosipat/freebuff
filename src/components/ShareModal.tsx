import { useState } from 'react';
import { IconClose, IconShare, IconCopy } from '@/components/Icons';
import { copyToClipboard } from '@/utils/helpers';
import { useApp } from '@/context/AppContext';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  chatTitle?: string;
  sessionId?: string | null;
}

export function ShareModal({ open, onClose, chatTitle, sessionId }: ShareModalProps) {
  const { actions } = useApp();
  const [activeTab, setActiveTab] = useState<'share' | 'download'>('share');
  const [linkType, setLinkType] = useState<'private' | 'public'>('public');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [savedFilePath, setSavedFilePath] = useState<string | null>(null);

  if (!open) return null;

  const publicShareUrl = sessionId
    ? `${window.location.origin}/chat?share=${sessionId}`
    : window.location.href;

  const privateShareUrl = sessionId
    ? `${window.location.origin}/chat?share=${sessionId}&private=${sessionId?.slice(0, 8)}`
    : window.location.href;

  const shareUrl = linkType === 'public' ? publicShareUrl : privateShareUrl;

  const handleCopy = () => {
    copyToClipboard(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const { getUid } = await import('@/services/authService');
      const uid = getUid();
      if (!uid) {
        actions.showToast('Please sign in to save files.', 'info');
        setDownloading(false);
        return;
      }

      const { getCurrentSessionId, getCurrentMessages } = await import('@/services/chatService');
      const msgs = getCurrentMessages();
      const latestAssistantMessage = [...msgs].reverse().find((msg) => msg.role === 'assistant' && !msg.error && msg.content?.trim());
      const content = latestAssistantMessage?.content?.trim();
      if (!content) {
        actions.showToast('No assistant response available to save.', 'info');
        setDownloading(false);
        return;
      }

      const dateStr = new Date().toISOString().slice(0, 10);
      const safeName = (chatTitle || 'response').replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_') || 'response';
      const fileName = `${safeName}_${dateStr}.md`;
      const relativePath = `generated/${Date.now()}_${fileName}`;

      const { saveGeneratedFile } = await import('@/services/aiService');
      await saveGeneratedFile(uid, relativePath, new Blob([content], { type: 'text/markdown' }));
      setSavedFilePath(relativePath);
      actions.showToast(`Saved as ${fileName}`, 'success');
    } catch (err: any) {
      actions.showToast('Failed to save response: ' + (err?.message || 'Unknown error'), 'error');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-bg-2 border border-border2 rounded-[16px] shadow-[0_16px_48px_rgba(0,0,0,0.5)] w-full max-w-[420px] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <div className="flex items-center gap-2">
            <IconShare />
            <span className="text-[15px] font-bold">Share & Export</span>
          </div>
          <button className="w-7 h-7 rounded-[6px] flex items-center justify-center text-text3 hover:bg-bg-3 hover:text-text transition-colors" onClick={onClose}>
            <IconClose />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 px-5 pb-2">
          <button
            className={`px-3 py-1.5 rounded-[6px] text-[12px] font-medium transition-all ${
              activeTab === 'share'
                ? 'bg-accent-bg text-accent'
                : 'text-text3 hover:text-text2 hover:bg-bg-3'
            }`}
            onClick={() => setActiveTab('share')}
          >
            Share Link
          </button>
          <button
            className={`px-3 py-1.5 rounded-[6px] text-[12px] font-medium transition-all ${
              activeTab === 'download'
                ? 'bg-accent-bg text-accent'
                : 'text-text3 hover:text-text2 hover:bg-bg-3'
            }`}
            onClick={() => setActiveTab('download')}
          >
            Download
          </button>
        </div>

        <div className="px-5 pb-5">
          {activeTab === 'share' && (
            <>
              {chatTitle && (
                <div className="text-[13px] text-text2 mb-3">
                  Sharing: <span className="font-medium text-text">{chatTitle}</span>
                </div>
              )}

              {/* Link type toggle */}
              <div className="flex gap-2 mb-3">
                <button
                  className={`flex-1 flex items-center gap-2 px-3 py-2 rounded-[8px] text-[12px] font-medium transition-all border ${
                    linkType === 'public'
                      ? 'bg-accent-bg border-accent/30 text-accent'
                      : 'bg-bg-3 border-border text-text3 hover:text-text2'
                  }`}
                  onClick={() => setLinkType('public')}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
                  </svg>
                  <div className="flex flex-col items-start">
                    <span>Public</span>
                    <span className="text-[10px] opacity-60">Anyone with link</span>
                  </div>
                </button>
                <button
                  className={`flex-1 flex items-center gap-2 px-3 py-2 rounded-[8px] text-[12px] font-medium transition-all border ${
                    linkType === 'private'
                      ? 'bg-accent-bg border-accent/30 text-accent'
                      : 'bg-bg-3 border-border text-text3 hover:text-text2'
                  }`}
                  onClick={() => setLinkType('private')}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                  </svg>
                  <div className="flex flex-col items-start">
                    <span>Private</span>
                    <span className="text-[10px] opacity-60">Only you</span>
                  </div>
                </button>
              </div>

              {/* URL display */}
              <div className="flex items-center gap-2 bg-bg-3 border border-border rounded-[8px] px-3 py-2.5 mb-3">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="text-text3 flex-shrink-0">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
                </svg>
                <span className="flex-1 text-[12px] text-text2 overflow-hidden whitespace-nowrap text-ellipsis">{shareUrl}</span>
              </div>

              <button
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-[8px] bg-accent text-white font-semibold text-[13px] hover:bg-accent2 transition-colors"
                onClick={handleCopy}
              >
                {copied ? (
                  <>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                    </svg>
                    Copied!
                  </>
                ) : (
                  <>
                    <IconCopy />
                    Copy {linkType === 'public' ? 'Public' : 'Private'} Link
                  </>
                )}
              </button>
            </>
          )}

          {activeTab === 'download' && (
            <div>
              <div className="text-[13px] text-text2 mb-3">
                Download the latest AI response as a Markdown file.
              </div>

              {savedFilePath ? (
                <div className="flex items-center gap-2 px-3 py-2.5 rounded-[8px] bg-accent-bg border border-accent/20 mb-3">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="text-accent shrink-0">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                  </svg>
                  <span className="text-[12px] text-text">Saved to Puter: {savedFilePath}</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 px-3 py-2.5 rounded-[8px] bg-bg-3 border border-border mb-3">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="text-text3 shrink-0">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                  </svg>
                  <span className="text-[12px] text-text2">Saves the latest AI response to your Puter storage</span>
                </div>
              )}

              <button
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-[8px] bg-accent text-white font-semibold text-[13px] hover:bg-accent2 transition-colors disabled:opacity-50"
                onClick={handleDownload}
                disabled={downloading}
              >
                {downloading ? (
                  <>
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                    Saving…
                  </>
                ) : (
                  <>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                    </svg>
                    Download Response
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
