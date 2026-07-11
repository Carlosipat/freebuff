import type { ArtifactType, ArtifactViewMode } from '@/types/artifact';

interface ArtifactToolbarProps {
  title: string;
  type: ArtifactType;
  viewMode: ArtifactViewMode;
  onViewModeChange: (mode: ArtifactViewMode) => void;
  onClose: () => void;
  hasPreview: boolean;
  onRefresh?: () => void;
  onCopy?: () => void;
  onDownload?: () => void;
  /** Copy button display state */
  copied?: boolean;
  /** Index for multi-artifact tabs (0-based) */
  tabIndex?: number;
  /** Total number of artifacts if in multi-tab mode */
  totalArtifacts?: number;
  /** Tab labels for multi-artifact view */
  artifactTitles?: string[];
  /** Called when switching artifacts in multi-tab mode */
  onTabChange?: (index: number) => void;
}

const EXTENSION_MAP: Record<string, string> = {
  html: '.html',
  react: '.tsx',
  svg: '.svg',
  markdown: '.md',
  code: '.txt',
  json: '.json',
  csv: '.csv',
};

export function ArtifactToolbar({
  title,
  type,
  viewMode,
  onViewModeChange,
  onClose,
  hasPreview,
  onRefresh,
  onCopy,
  onDownload,
  copied = false,
  tabIndex = 0,
  totalArtifacts = 1,
  artifactTitles,
  onTabChange,
}: ArtifactToolbarProps) {

  return (
    <div className="flex-shrink-0">
      {/* Multi-artifact tabs */}
      {totalArtifacts > 1 && artifactTitles && (
        <div className="flex items-center gap-0.5 px-2 pt-1.5 pb-0 bg-bg-2 border-b border-border overflow-x-auto">
          {artifactTitles.map((artTitle, i) => (
            <button
              key={i}
              className={`px-2.5 py-1 rounded-t-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                i === tabIndex
                  ? 'bg-bg text-text border border-border border-b-transparent'
                  : 'text-text3 hover:text-text2 hover:bg-bg-3'
              }`}
              onClick={() => onTabChange?.(i)}
            >
              {artTitle}
            </button>
          ))}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-bg-2 border-b border-border gap-2">
        {/* View mode toggle */}
        <div className="flex items-center gap-0.5 bg-bg-3 rounded-lg p-0.5">
          <button
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
              viewMode === 'preview'
                ? 'bg-bg text-text shadow-sm'
                : 'text-text3 hover:text-text2'
            }`}
            onClick={() => onViewModeChange('preview')}
            title="Preview mode"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
            </svg>
          </button>
          <button
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
              viewMode === 'code'
                ? 'bg-bg text-text shadow-sm'
                : 'text-text3 hover:text-text2'
            }`}
            onClick={() => onViewModeChange('code')}
            title="Code mode"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="m6.75 7.5 3 2.25-3 2.25m4.5 0h3m-9 8.25h13.5A2.25 2.25 0 0 0 21 18V6a2.25 2.25 0 0 0-2.25-2.25H5.25A2.25 2.25 0 0 0 3 6v12a2.25 2.25 0 0 0 2.25 2.25Z" />
            </svg>
          </button>
        </div>

        {/* Title */}
        <div className="flex-1 min-w-0 text-center">
          <span className="text-[11px] font-medium text-text truncate block max-w-[200px] mx-auto" title={title}>
            {title}
          </span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-0.5">
          {/* Refresh (HTML/React only) */}
          {hasPreview && onRefresh && (
            <button
              onClick={onRefresh}
              className="w-7 h-7 rounded-md flex items-center justify-center text-text3 hover:text-text hover:bg-bg-3 transition-colors"
              title="Refresh preview"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
              </svg>
            </button>
          )}

          {/* Copy */}
          <button
            onClick={onCopy}
            className="w-7 h-7 rounded-md flex items-center justify-center text-text3 hover:text-text hover:bg-bg-3 transition-colors text-[10px]"
            title={copied ? 'Copied!' : 'Copy content'}
          >
            {copied ? (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <polyline points="20 6 9 17 4 12" />
              </svg>
            ) : (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
            )}
          </button>

          {/* Download */}
          <button
            onClick={onDownload}
            className="w-7 h-7 rounded-md flex items-center justify-center text-text3 hover:text-text hover:bg-bg-3 transition-colors"
            title="Download"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </button>

          <div className="w-px h-4 bg-border/50 mx-0.5" />

          {/* Close */}
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-md flex items-center justify-center text-text3 hover:text-text hover:bg-bg-3 transition-colors"
            title="Close"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Get the file extension for an artifact type.
 */
export function getArtifactExtension(type: ArtifactType): string {
  return EXTENSION_MAP[type] || '.txt';
}
