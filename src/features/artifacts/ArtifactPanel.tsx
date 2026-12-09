import { useState, useEffect, useRef, useCallback } from 'react'
import type { Artifact } from '@/types'
import { copyToClipboard, guessFilenameFromCode } from '@/utils/helpers'
import { generatePreview, loadingSpinnerHTML, errorHTML, getCachedPreview, cachePreview, clearPreviewCache, highlightCodeForTab } from '@/services/previewEngine'
import { ArtifactTerminal } from './ArtifactTerminal'

function injectErrorCapture(html: string): string {
  const script = '<script>window.onerror=function(m){parent.postMessage({type:"preview-error",message:String(m)},"*");};window.addEventListener("error",function(e){parent.postMessage({type:"preview-error",message:String(e&&e.message?e.message:e)},"*");});</script>';
  if (html.includes('</body>')) return html.replace('</body>', script + '</body>');
  return html + script;
}

interface ArtifactPanelProps {
  artifact: Artifact
  onClose: () => void
  onDelete: (id: string) => void
  onSave?: (artifact: Artifact, content: string) => void
}

const PREVIEWABLE_EXTS = new Set(['html', 'svg', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'mp3', 'wav', 'mp4', 'md', 'json', 'csv', 'mermaid', 'mmd', 'chart', 'chartjs'])

export function ArtifactPanel({ artifact, onClose, onDelete, onSave }: ArtifactPanelProps) {
  const ext = artifact.filename.split('.').pop()?.toLowerCase() || ''
  const isPreviewable = PREVIEWABLE_EXTS.has(ext)
  const isHtmlType = ext === 'html' || ext === 'htm'

  const [tab, setTab] = useState<'preview' | 'code' | 'terminal'>(isPreviewable ? 'preview' : 'code')
  const [copied, setCopied] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewSrcDoc, setPreviewSrcDoc] = useState<string>('')
  const [reloadCounter, setReloadCounter] = useState(0)
  const [deviceMode, setDeviceMode] = useState<'responsive' | 'mobile' | 'tablet'>('responsive')
  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(artifact.code)
  const [runtimeError, setRuntimeError] = useState<string | null>(null)
  const [editPrompt, setEditPrompt] = useState('')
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

  const handleShare = async () => {
    const nav = navigator as Navigator & { canShare?: (data: any) => boolean }
    try {
      const file = new File([artifact.code], artifact.filename, { type: 'text/plain' })
      if (nav.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: displayTitle })
        return
      }
    } catch {
      // fall back to download
    }
    handleDownload()
  }

  const displayTitle = artifact.filename
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase()) || artifact.filename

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

  // Listen for runtime errors posted from the preview iframe
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.data && e.data.type === 'preview-error') {
        setRuntimeError(String(e.data.message || 'Runtime error'));
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [])

  // Clear error when code changes
  useEffect(() => { setRuntimeError(null); }, [artifact.code])

  useEffect(() => {
    setEditing(false)
    setDraft(artifact.code)
  }, [artifact.id, artifact.code])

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
      <div className="flex items-center gap-1 px-2 py-2 border-b border-border flex-shrink-0">
        <button
          onClick={onClose}
          className="w-10 h-10 rounded-full flex items-center justify-center text-text hover:bg-bg-3 transition-colors flex-shrink-0"
          title="Close"
          aria-label="Close preview"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
          </svg>
        </button>

        <div className="flex-1 min-w-0 px-1">
          <div className="text-[16px] font-semibold text-text truncate">{displayTitle}</div>
        </div>

        <div className="flex items-center gap-1 flex-shrink-0 relative">
          {isPreviewable && (
            <button
              onClick={handleReloadPreview}
              className="w-10 h-10 rounded-full flex items-center justify-center text-text hover:bg-bg-3 transition-colors"
              title="Reload preview"
              aria-label="Reload preview"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4h-4" />
              </svg>
            </button>
          )}

          <button
            onClick={handleShare}
            className="w-10 h-10 rounded-full flex items-center justify-center text-text hover:bg-bg-3 transition-colors"
            title="Share"
            aria-label="Share artifact"
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0L8 8m4-4 4 4M4.5 14v3.75A2.25 2.25 0 0 0 6.75 20h10.5a2.25 2.25 0 0 0 2.25-2.25V14" />
            </svg>
          </button>

          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="w-10 h-10 rounded-full flex items-center justify-center text-text hover:bg-bg-3 transition-colors"
            title="More"
            aria-label="More actions"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="5.5" r="1.6" />
              <circle cx="12" cy="12" r="1.6" />
              <circle cx="12" cy="18.5" r="1.6" />
            </svg>
          </button>

          {menuOpen && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 top-full mt-1 z-30 w-56 rounded-[16px] border border-border bg-bg-2 p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.5)]">
                <button
                  onClick={() => { setMenuOpen(false); handleCopy() }}
                  className="w-full px-3 py-2.5 rounded-[10px] text-left text-[14px] text-text hover:bg-bg-3 transition-colors"
                >
                  {copied ? 'Copied' : 'Copy code'}
                </button>
                <button
                  onClick={() => { setMenuOpen(false); handleDownload() }}
                  className="w-full px-3 py-2.5 rounded-[10px] text-left text-[14px] text-text hover:bg-bg-3 transition-colors"
                >
                  Download
                </button>
                {isHtmlType && (
                  <button
                    onClick={() => { setMenuOpen(false); handleOpenLivePreview() }}
                    className="w-full px-3 py-2.5 rounded-[10px] text-left text-[14px] text-text hover:bg-bg-3 transition-colors"
                  >
                    Open in Live Preview
                  </button>
                )}
                {isPreviewable && (
                  <div className="flex items-center gap-1 px-2 py-1.5">
                    {(['responsive', 'mobile', 'tablet'] as const).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => setDeviceMode(mode)}
                        className={`flex-1 px-1 py-1 rounded-[8px] text-[11px] font-medium transition-colors ${
                          deviceMode === mode ? 'bg-bg-3 text-text' : 'text-text3 hover:text-text2'
                        }`}
                      >
                        {mode === 'responsive' ? 'Full' : mode === 'mobile' ? 'Phone' : 'Tablet'}
                      </button>
                    ))}
                  </div>
                )}
                <div className="my-1 h-px bg-border" />
                <button
                  onClick={() => { setMenuOpen(false); onDelete(artifact.id) }}
                  className="w-full px-3 py-2.5 rounded-[10px] text-left text-[14px] text-danger hover:bg-danger/10 transition-colors"
                >
                  Delete
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      {/* Tabs */}
      <div className="flex gap-1 px-2 py-1.5 border-b border-border flex-shrink-0">
        <button
          onClick={() => setTab('preview')}
          disabled={!isPreviewable}
          className={`flex-1 py-1.5 rounded-full text-[13px] font-medium transition-colors ${
            tab === 'preview'
              ? 'bg-bg-3 text-text'
              : isPreviewable
                ? 'text-text3 hover:text-text2'
                : 'text-text3/40 cursor-not-allowed'
          }`}
          title={isPreviewable ? 'Preview' : 'Live preview unavailable for this file type'}
        >
          Preview
        </button>
        <button
          onClick={() => setTab('code')}
          className={`flex-1 py-1.5 rounded-full text-[13px] font-medium transition-colors ${
            tab === 'code'
              ? 'bg-bg-3 text-text'
              : 'text-text3 hover:text-text2'
          }`}
        >
          Code
        </button>
        <button
          onClick={() => setTab('terminal')}
          className={`flex-1 py-1.5 rounded-full text-[13px] font-medium transition-colors ${
            tab === 'terminal'
              ? 'bg-bg-3 text-text'
              : 'text-text3 hover:text-text2'
          }`}
          title="Run the code in a browser sandbox"
        >
          Terminal
        </button>
        {tab === 'code' && !editing && (
          <button
            onClick={() => { setDraft(artifact.code); setEditing(true) }}
            className="px-3 py-1.5 rounded-full text-[13px] font-medium text-accent hover:bg-accent/10 transition-colors"
          >
            Edit
          </button>
        )}
        {tab === 'code' && editing && (
          <>
            <button
              onClick={() => { setEditing(false); setDraft(artifact.code) }}
              className="px-3 py-1.5 rounded-full text-[13px] font-medium text-text3 hover:text-text hover:bg-bg-3 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                if (onSave) onSave(artifact, draft)
                setEditing(false)
              }}
              className="px-3 py-1.5 rounded-full text-[13px] font-medium text-accent hover:bg-accent/10 transition-colors"
            >
              Save
            </button>
          </>
        )}
      </div>

      {/* Edit with AI */}
      <div className="flex items-center gap-2 px-2 py-1.5 border-b border-border flex-shrink-0">
        <input
          value={editPrompt}
          onChange={(e) => setEditPrompt(e.target.value)}
          placeholder="Edit with AI…"
          className="flex-1 px-3 py-1.5 rounded-full bg-bg-3 text-text text-[12px] outline-none border border-border focus:border-accent/50"
        />
        <button
          onClick={() => {
            if (!editPrompt.trim()) return;
            window.dispatchEvent(new CustomEvent('retrai-edit-artifact-with-ai', { detail: { prompt: editPrompt, code: artifact.code, language: artifact.language } }));
            setEditPrompt('');
          }}
          className="px-3 py-1.5 rounded-full text-[12px] text-accent hover:bg-accent/10"
        >Send</button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {tab === 'preview' && isPreviewable ? (
          <>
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
                  srcDoc={injectErrorCapture(previewSrcDoc || loadingSpinnerHTML())}
                  title="Artifact Preview"
                  sandbox="allow-scripts allow-forms allow-modals"
                />
                {runtimeError && (
                  <div className="absolute bottom-2 left-2 right-2 bg-[rgba(239,68,68,0.12)] border border-[rgba(239,68,68,0.3)] rounded-[8px] px-3 py-2 text-[11px] text-[#f87171] flex items-center justify-between gap-2 z-10">
                    <span className="truncate">{runtimeError}</span>
                    <button className="text-[11px] font-medium underline" onClick={() => window.dispatchEvent(new CustomEvent('retrai-fix-with-ai', { detail: { error: runtimeError, code: artifact.code } }))}>Fix with AI</button>
                  </div>
                )}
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
        ) : tab === 'code' && editing ? (
          <div className="flex-1 overflow-hidden">
            <textarea
              className="w-full h-full p-4 font-mono text-[12px] bg-bg text-text resize-none outline-none"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
            />
          </div>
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
    </div>
  )
}
