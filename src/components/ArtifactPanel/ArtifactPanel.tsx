import { useState, useCallback, useEffect, useRef } from 'react';
import type { Artifact, ArtifactViewMode } from '@/types/artifact';
import { ArtifactToolbar } from './ArtifactToolbar';
import { ArtifactRenderer } from './ArtifactRenderer';
import { copyToClipboard } from '@/utils/helpers';
import { downloadArtifactFile } from '@/lib/artifactTag';

interface ArtifactPanelProps {
  /** Currently active artifact */
  activeArtifact: Artifact;
  /** All artifacts in this conversation (for multi-tab support) */
  allArtifacts: Artifact[];
  /** Called when the user wants to close the panel */
  onClose: () => void;
  /** Called when the user switches to a different artifact tab */
  onArtifactChange?: (artifact: Artifact) => void;
  /** Called when the user saves edited content */
  onSave?: (artifact: Artifact, content: string) => void;
  /** Initial view mode */
  initialViewMode?: ArtifactViewMode;
}

const PREVIEWABLE_TYPES = new Set(['html', 'react', 'markdown', 'svg', 'image', 'file']);

export function ArtifactPanel({
  activeArtifact,
  allArtifacts,
  onClose,
  onArtifactChange,
  onSave,
  initialViewMode = 'preview',
}: ArtifactPanelProps) {
  const [viewMode, setViewMode] = useState<ArtifactViewMode>(initialViewMode);
  const [reloadKey, setReloadKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(activeArtifact.content);
  const panelRef = useRef<HTMLDivElement>(null);

  const currentIndex = allArtifacts.findIndex(a => a.id === activeArtifact.id);
  const hasPreview = PREVIEWABLE_TYPES.has(activeArtifact.type);

  const handleRefresh = useCallback(() => {
    setReloadKey(k => k + 1);
  }, []);

  const handleCopyContent = useCallback(async () => {
    await copyToClipboard(activeArtifact.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [activeArtifact.content]);

  const handleDownload = useCallback(() => {
    if (activeArtifact.type === 'image') {
      const blob = decodeBase64ToBlob(activeArtifact.content, 'image/png');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (activeArtifact.title.endsWith('.png') ? activeArtifact.title : activeArtifact.title + '.png');
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    if (activeArtifact.type === 'file') {
      const blob = decodeBase64ToBlob(activeArtifact.content, 'application/octet-stream');
      const url = URL.createObjectURL(blob);
      const lang = activeArtifact.language || 'file';
      const ext = getExtension(lang);
      const a = document.createElement('a');
      a.href = url;
      a.download = activeArtifact.title.endsWith(ext) ? activeArtifact.title : activeArtifact.title + ext;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    const ext = getExtension(activeArtifact.type);
    const filename = activeArtifact.title.endsWith(ext)
      ? activeArtifact.title
      : activeArtifact.title + ext;
    downloadArtifactFile(filename, activeArtifact.content);
  }, [activeArtifact]);

  const handleTabChange = useCallback(
    (index: number) => {
      const artifact = allArtifacts[index];
      if (artifact && onArtifactChange) {
        onArtifactChange(artifact);
      }
    },
    [allArtifacts, onArtifactChange],
  );

  // Sync view mode when artifact changes
  useEffect(() => {
    if (!hasPreview && viewMode === 'preview') {
      setViewMode('code');
    }
    setEditing(false);
    setDraft(activeArtifact.content);
  }, [activeArtifact.id, hasPreview, viewMode, activeArtifact.content]);

  // Determine which view to show
  const showPreview = viewMode === 'preview' && hasPreview;
  const showCode = viewMode === 'code' || !hasPreview;

  return (
    <div ref={panelRef} className="flex flex-col h-full bg-bg">
      {/* Toolbar */}
      <ArtifactToolbar
        title={activeArtifact.title}
        type={activeArtifact.type}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        onClose={onClose}
        hasPreview={hasPreview}
        onRefresh={handleRefresh}
        onCopy={handleCopyContent}
        onDownload={handleDownload}
        copied={copied}
        tabIndex={currentIndex >= 0 ? currentIndex : 0}
        totalArtifacts={allArtifacts.length}
        artifactTitles={allArtifacts.map(a => a.title)}
        onTabChange={handleTabChange}
      />

      {/* Content */}
      <div className="flex-1 overflow-hidden">
        {showPreview && (
          <ArtifactRenderer
            type={activeArtifact.type}
            content={activeArtifact.content}
            language={activeArtifact.language}
            reloadKey={reloadKey}
            title={activeArtifact.title}
            onDownloadFile={handleDownload}
          />
        )}
        {showCode && editing && (
          <textarea
            className="w-full h-full p-4 font-mono text-[13px] bg-bg text-text resize-none outline-none"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
          />
        )}
        {showCode && !editing && (
          <ArtifactRenderer
            type="code"
            content={activeArtifact.content}
            language={activeArtifact.language || activeArtifact.type}
            title={activeArtifact.title}
            onDownloadFile={handleDownload}
          />
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-4 py-1.5 border-t border-border bg-bg-2 flex-shrink-0">
        <div className="flex items-center gap-2 text-[10px] text-text3">
          <span className="px-1.5 py-0.5 rounded bg-bg-3 font-mono uppercase text-[9px]">
            {activeArtifact.type}
          </span>
          <span>
            {activeArtifact.content.split('\n').length} lines
          </span>
          <span className="text-text3/40">
            {new Date(activeArtifact.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>

        {/* Edit / Save / Cancel buttons */}
        {!editing && (
          <button
            onClick={() => { setDraft(activeArtifact.content); setEditing(true); }}
            className="px-2 py-1 rounded-md text-[10px] text-text3 hover:text-text hover:bg-bg-3 transition-colors"
            title="Edit content"
          >
            Edit
          </button>
        )}
        {editing && (
          <>
            <button
              onClick={() => { setEditing(false); setDraft(activeArtifact.content); }}
              className="px-2 py-1 rounded-md text-[10px] text-text3 hover:text-text hover:bg-bg-3 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                if (onSave) onSave(activeArtifact, draft);
                setEditing(false);
              }}
              className="px-2 py-1 rounded-md text-[10px] text-accent hover:bg-accent/10 transition-colors"
            >
              Save
            </button>
          </>
        )}
        {/* Copy button */}
        <button
          onClick={handleCopyContent}
          className="w-6 h-6 rounded-md flex items-center justify-center text-text3 hover:text-text hover:bg-bg-3 transition-colors"
          title={copied ? 'Copied!' : 'Copy content'}
        >
          {copied ? (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <polyline points="20 6 9 17 4 12" />
            </svg>
          ) : (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}

function decodeBase64ToBlob(content: string, mimeType: string): Blob {
  const b64 = content.replace(/^data:[^;]+;base64,/, '');
  const byteChars = atob(b64);
  const bytes = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) bytes[i] = byteChars.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

function getExtension(type: string): string {
  const map: Record<string, string> = {
    html: '.html',
    react: '.tsx',
    svg: '.svg',
    markdown: '.md',
    code: '.txt',
    json: '.json',
    csv: '.csv',
    image: '.png',
    docx: '.docx',
    pdf: '.pdf',
    pptx: '.pptx',
    xlsx: '.xlsx',
  };
  return map[type] || '.txt';
}
