import { useState, useEffect, useRef, useCallback } from 'react'
import type { Artifact } from '@/types'
import { copyToClipboard, guessFilenameFromCode } from '@/utils/helpers'
import { generatePreview, loadingSpinnerHTML, errorHTML, getCachedPreview, cachePreview, clearPreviewCache, highlightCodeForTab } from '@/services/previewEngine'
import { ArtifactTerminal } from './ArtifactTerminal'

interface ArtifactPanelProps {
  artifact: Artifact
  onClose: () => void
  onDelete: (id: string) => void
}

const PREVIEWABLE_EXTS = new Set(['html', 'svg', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'mp3', 'wav', 'mp4', 'md', 'json', 'csv', 'mermaid', 'mmd', 'chart', 'chartjs'])

export function ArtifactPanel({ artifact, onClose, onDelete }: ArtifactPanelProps) {
  const ext = artifact.filename.split('.').pop()?.toLowerCase() || ''
  const isPreviewable = PREVIEWABLE_EXTS.has(ext)
  const isHtmlType = ext === 'html' || ext === 'htm'
  const lines = artifact.code.split('\n').length

  const [tab, setTab] = useState<'preview' | 'code' | 'terminal'>(isPreviewable ? 'preview' : 'code')
  const [copied, setCopied] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewSrcDoc, setPreviewSrcDoc] = useState<string>('')
  const [reloadCounter, setReloadCounter] = useState(0)
  const [deviceMode, setDeviceMode] = useState<'responsive' | 'mobile' | 'tablet'>('responsive')
  const previewTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const deviceWidths: Record<string, string> = {
    responsive: '100%',
    mobile: '375px',
    tablet: '768px',
  }

  const handleCopy = async () => {
    await copyToClipboard(artifact.code)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDownload = () => {
    const blob = new Blob([artifact.code])
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = artifact.filename
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const handleReloadPreview = useCallback(() => {
    clearPreviewCache()
    setReloadCounter((prev) => prev + 1)
    setPreviewLoading(true)
    setPreviewError(null)
  }, [])

  const handleOpenLivePreview = useCallback(() => {
    window.dispatchEvent(new CustomEvent('retrai-navigate-preview', {
      detail: { code: artifact.code, filename: artifact.filename },
    }))
  }, [artifact.code, artifact.filename])

  // Auto-switch to code tab when artifact is not previewable
  useEffect(() => {
    if (!isPreviewable && tab === 'preview') {
      setTab('code')
    }
  }, [isPreviewable, tab])

  // Determine filename for the terminal tab
  const terminalFilename = guessFilenameFromCode(artifact.code, artifact.language)

  // Generate preview when code changes or reload is triggered
  useEffect(() => {
    if (!artifact.code || tab !== 'preview' || !isPreviewable) {
      setPreviewSrcDoc('')
      setPreviewLoading(false)
      return
    }

    const cacheKey = artifact.id + ':' + (artifact.filename || '')
    const cached = getCachedPreview(cacheKey)
    if (cached) {
      setPreviewSrcDoc(cached)
      setPreviewLoading(false)
      setPreviewError(null)
      return
    }

    setPreviewLoading(true)
    setPreviewError(null)

    if (previewTimeoutRef.current) clearTimeout(previewTimeoutRef.current)
    previewTimeoutRef.current = setTimeout(() => {
      setPreviewLoading(false)
      setPreviewError('Preview generation timed out')
      setPreviewSrcDoc(errorHTML('Preview generation timed out'))
    }, 10000)

    const filename = artifact.filename || 'file.' + (artifact.language || 'txt')
    try {
      const html = generatePreview(artifact.code, filename, artifact.language)
      cachePreview(cacheKey, html)
      if (previewTimeoutRef.current) clearTimeout(previewTimeoutRef.current)
      setPreviewSrcDoc(html)
      setPreviewLoading(false)
    } catch (e: any) {
      if (previewTimeoutRef.current) clearTimeout(previewTimeoutRef.current)
      setPreviewLoading(false)
      setPreviewError(e?.message || 'Failed to generate preview')
      setPreviewSrcDoc(errorHTML(e?.message || 'Failed to generate preview'))
    }

    return () => {
      if (previewTimeoutRef.current) clearTimeout(previewTimeoutRef.current)
    }
  }, [artifact.code, artifact.filename, artifact.language, artifact.id, tab, reloadCounter, isPreviewable])

  return (
    <div className="flex flex-col h-full bg-bg">
      {/* hljs Atom One Dark theme for syntax highlighting */}
      <style>{`
        .hljs-code-tab .hljs { color: #abb2bf; background: transparent; }
        .hljs-code-tab .hljs-comment, .hljs-code-tab .hljs-quote { color: #5c6370; font-style: italic; }
        .hljs-code-tab .hljs-keyword, .hljs-code-tab .hljs-selector-tag { color: #c678dd; }
        .hljs-code-tab .hljs-string, .hljs-code-tab .hljs-addition { color: #98c379; }
        .hljs-code-tab .hljs-number { color: #d19a66; }
        .hljs-code-tab .hljs-built_in, .hljs-code-tab .hljs-type { color: #e5c07b; }
        .hljs-code-tab .hljs-function .hljs-title { color: #61afef; }
        .hljs-code-tab .hljs-attr { color: #d19a66; }
        .hljs-code-tab .hljs-variable { color: #e06c75; }
        .hljs-code-tab .hljs-params { color: #e06c75; }
        .hljs-code-tab .hljs-meta { color: #61afef; }
        .hljs-code-tab .hljs-literal { color: #56b6c2; }
        .hljs-code-tab .hljs-regexp { color: #98c379; }
        .hljs-code-tab .hljs-symbol { color: #61afef; }
        .hljs-code-tab .hljs-bullet { color: #98c379; }
        .hljs-code-tab .hljs-section { color: #e06c75; font-weight: bold; }
        .hljs-code-tab .hljs-doctag { color: #c678dd; }
        .hljs-code-tab .hljs-name { color: #e06c75; }
        .hljs-code-tab .hljs-selector-class { color: #e5c07b; }
        .hljs-code-tab .hljs-selector-id { color: #61afef; }
        .hljs-code-tab .hljs-emphasis { font-style: italic; }
        .hljs-code-tab .hljs-strong { font-weight: bold; }
      `}</style>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm text-text font-medium truncate">{artifact.filename}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-bg-3 text-text3 font-mono">{ext}</span>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            onClick={handleCopy}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-text3 hover:text-text hover:bg-bg-3 transition-all text-xs"
            title={copied ? 'Copied!' : 'Copy'}
          >
            {copied ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
            )}
          </button>
          <button
            onClick={handleDownload}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-text3 hover:text-text hover:bg-bg-3 transition-all text-xs"
            title="Download"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </button>
          {isHtmlType && (
            <button
              onClick={handleOpenLivePreview}
              className="w-7 h-7 flex items-center justify-center rounded-lg text-accent hover:bg-accent/10 transition-all text-xs"
              title="Open in Live Preview"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
              </svg>
            </button>
          )}
          <button
            onClick={() => onDelete(artifact.id)}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-text3 hover:text-danger hover:bg-[rgba(239,68,68,0.1)] transition-all text-xs"
            title="Delete"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
          </button>
          <div className="w-px h-5 bg-border/50 mx-1" />
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-text3 hover:text-text hover:bg-bg-3 transition-all"
            title="Close"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      {/* Tabs */}      
      <div className="flex border-b border-border bg-bg-2 flex-shrink-0">
        <button
          onClick={() => setTab('preview')}
          disabled={!isPreviewable}
          className={`px-4 py-2 text-xs font-medium transition-colors ${
            tab === 'preview'
              ? 'text-text border-b-2 border-accent'
              : isPreviewable
                ? 'text-text3 hover:text-text'
                : 'text-text3/40 cursor-not-allowed'
          }`}
          title={isPreviewable ? 'Preview' : 'Live preview unavailable for this file type'}
        >
          Preview
        </button>
        <button
          onClick={() => setTab('code')}
          className={`px-4 py-2 text-xs font-medium transition-colors ${
            tab === 'code'
              ? 'text-text border-b-2 border-accent'
              : 'text-text3 hover:text-text'
          }`}
        >
          Code
        </button>
        <button
          onClick={() => setTab('terminal')}
          className={`flex items-center gap-1.5 px-4 py-2 text-xs font-medium transition-colors ${
            tab === 'terminal'
              ? 'text-text border-b-2 border-accent'
              : 'text-text3 hover:text-text'
          }`}
          title="Run the code in a browser sandbox"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="m6.75 7.5 3 2.25-3 2.25m4.5 0h3m-9 8.25h13.5A2.25 2.25 0 0 0 21 18V6a2.25 2.25 0 0 0-2.25-2.25H5.25A2.25 2.25 0 0 0 3 6v12a2.25 2.25 0 0 0 2.25 2.25Z" />
          </svg>
          Terminal
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {tab === 'preview' && isPreviewable ? (
          <>
            {/* Preview toolbar with device presets */}
            <div className="flex items-center justify-between px-3 py-1.5 bg-bg-3 border-b border-border flex-shrink-0 gap-1">
              <div className="flex items-center gap-0.5 bg-bg-4 rounded-[6px] p-0.5">
                {[
                  { id: 'responsive' as const, label: 'Auto', icon: '⊞' },
                  { id: 'mobile' as const, label: 'Mob', icon: '📱' },
                  { id: 'tablet' as const, label: 'Tab', icon: '📟' },
                ].map((device) => (
                  <button
                    key={device.id}
                    className={`px-2 py-0.5 rounded-[4px] text-[10px] font-medium transition-colors ${
                      deviceMode === device.id
                        ? 'bg-bg-2 text-text'
                        : 'text-text3 hover:text-text2'
                    }`}
                    onClick={() => setDeviceMode(device.id)}
                    title={`${device.label} view`}
                  >
                    {device.icon}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={handleReloadPreview}
                  className="px-2 py-0.5 rounded-[4px] text-[10px] font-medium text-text3 hover:bg-bg-4 hover:text-text2 transition-colors"
                  title="Reload preview"
                >
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Preview iframe container */}
            <div className="flex-1 flex items-start justify-center overflow-auto bg-[#0d0d0d]">
              <div
                style={{
                  width: deviceWidths[deviceMode],
                  minWidth: deviceMode === 'responsive' ? '100%' : undefined,
                  maxWidth: deviceMode !== 'responsive' ? deviceWidths[deviceMode] : undefined,
                  height: '100%',
                  transition: 'width 0.3s ease',
                  boxShadow:
                    deviceMode !== 'responsive'
                      ? '0 0 0 1px rgba(255,255,255,0.06), 0 4px 24px rgba(0,0,0,0.4)'
                      : undefined,
                  borderRadius: deviceMode !== 'responsive' ? '8px' : undefined,
                  overflow: 'hidden',
                  position: 'relative',
                }}
              >
                {previewLoading && (
                  <div className="absolute inset-0 flex items-center justify-center z-10" style={{ background: 'var(--bg)' }}>
                    <div className="text-center">
                      <div className="w-7 h-7 border-[3px] border-[rgba(217,119,6,0.2)] border-t-accent rounded-full animate-spin mx-auto" />
                      <p className="text-[11px] text-text3 mt-2">Rendering preview…</p>
                    </div>
                  </div>
                )}
                <iframe
                  className={`w-full h-full border-none ${previewLoading ? 'invisible' : ''}`}
                  srcDoc={previewSrcDoc || loadingSpinnerHTML()}
                  title="Artifact Preview"
                  sandbox="allow-scripts"
                />
                {previewError && !previewLoading && (
                  <div className="absolute bottom-3 left-3 right-3 bg-[rgba(239,68,68,0.1)] border border-[rgba(239,68,68,0.2)] rounded-[8px] p-2.5 text-[11px] text-[#f87171] z-10">
                    {previewError}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : tab === 'terminal' ? (
          <ArtifactTerminal code={artifact.code} language={artifact.language} filename={terminalFilename} />
        ) : tab === 'code' ? (
          <div className="flex-1 overflow-auto">
            <div className="p-0">
              <style>{`
                .code-with-lines {
                  counter-reset: line;
                }
                .code-with-lines .code-line {
                  counter-increment: line;
                  display: block;
                }
                .code-with-lines .code-line::before {
                  content: counter(line);
                  display: inline-block;
                  width: 3rem;
                  padding-right: 1rem;
                  text-align: right;
                  color: rgba(255,255,255,0.12);
                  user-select: none;
                  border-right: 1px solid rgba(255,255,255,0.06);
                  margin-right: 1rem;
                }
              `}</style>
              <pre className="m-0 py-4 font-mono text-[12px] leading-relaxed overflow-auto whitespace-pre hljs-code-tab">
                <code
                  className="hljs code-with-lines"
                  dangerouslySetInnerHTML={{
                    __html: highlightCodeForTab(artifact.code, artifact.language)
                      .split('\n')
                      .map(line => `<span class="code-line">${line || ' '}</span>`)
                      .join(''),
                  }}
                />
              </pre>
            </div>
          </div>
        ) : !isPreviewable && tab === 'preview' ? (
          /* Live preview unavailable message */
          <div className="flex-1 flex items-center justify-center bg-[#0d0d0d]">
            <div className="flex flex-col items-center gap-3 text-center max-w-sm px-6">
              <div className="w-12 h-12 rounded-full bg-bg-3 flex items-center justify-center">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="text-text3">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 7.5v9a2.25 2.25 0 002.25 2.25z" />
                </svg>
              </div>
              <p className="text-sm font-medium text-text2">Live preview unavailable</p>
              <p className="text-xs text-text3 leading-relaxed">
                <span className="font-mono text-accent">.{ext}</span> files are not supported for live preview.
                Switch to the <span className="text-text font-medium">Code</span> tab to view the source.
              </p>
            </div>
          </div>
        ) : null}
      </div>

      {/* Footer */}
      <div className="px-4 py-2 border-t border-border flex items-center gap-3 text-[10px] text-text3 flex-shrink-0">
        <span className="px-1.5 py-0.5 rounded-md bg-bg-3 font-mono">{ext || '?'}</span>
        <span>{lines} {lines === 1 ? 'line' : 'lines'}</span>
        <span className="ml-auto">
          {artifact.createdAt ? new Date(artifact.createdAt).toLocaleDateString() : ''}
        </span>
      </div>
    </div>
  )
}
