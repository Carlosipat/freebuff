import { useMemo, useState } from 'react'
import type { Message } from '@/types'
import { copyToClipboard, formatDateTime, formatFileSize } from '@/utils/helpers'
import { IconDownload, IconChevronDown } from '@/components/Icons'
import { UserBubble } from './UserBubble'
import { ResponseBlock } from './ResponseBlock'
import { ModelBadge } from '@/components/chat/ModelBadge'
import { TTSButton } from '@/components/chat/TTSButton'

// ─── ZIP Inline Preview ───

interface ZipFileEntry {
  name: string
  content: string
  size: number
}

interface ZipPreviewData {
  fileCount: number
  totalBytes: number
  downloaded: boolean
  savedToPuter: boolean
  puterPath?: string
  blobUrl?: string
  files?: ZipFileEntry[]
}

function ZipInlinePreview({ block }: { block: import('@/types').ToolUseBlock }) {
  const [expanded, setExpanded] = useState(false)
  const [expandedFile, setExpandedFile] = useState<string | null>(null)

  const rawData = (block as any).data
  let data: ZipPreviewData | null = null
  if (rawData && typeof rawData === 'object') {
    data = rawData as ZipPreviewData
  }

  if (!data || !data.files || data.files.length === 0) {
    const archiveName = (block.input as any)?.archiveName || 'archive'
    return (
      <div className="flex items-center gap-3 px-4 py-3 rounded-xl border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg3)' }}>
        <div className="w-9 h-9 rounded-lg flex items-center justify-center text-[16px] flex-shrink-0" style={{ backgroundColor: 'rgba(34,197,94,0.1)' }}>
          📦
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-medium truncate" style={{ color: 'var(--text)' }}>{archiveName}.zip</div>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-[10px] px-1.5 py-0.5 rounded font-mono font-medium" style={{ backgroundColor: 'rgba(34,197,94,0.1)', color: '#22c55e' }}>ZIP</span>
            {data?.fileCount && <span className="text-[11px] text-text3">{data.fileCount} file(s)</span>}
          </div>
        </div>
        {data?.blobUrl && (
          <a
            href={data.blobUrl}
            download={`${archiveName.replace(/[^a-zA-Z0-9-_]/g, '_')}.zip`}
            className="flex items-center gap-1 px-3 py-1.5 rounded-[6px] text-[11px] font-medium transition-all hover:brightness-110 active:scale-95 flex-shrink-0"
            style={{ backgroundColor: 'var(--accent)', color: 'white' }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
            </svg>
            Download
          </a>
        )}
      </div>
    )
  }

  const archiveName = (block.input as any)?.archiveName || 'archive'
  const totalSizeStr = data.totalBytes > 1024
    ? `${(data.totalBytes / 1024).toFixed(1)} KB`
    : `${data.totalBytes} B`

  return (
    <div className="rounded-xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
      {/* Header */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-3 px-4 py-3 w-full text-left transition-colors hover:bg-bg-3/50"
        style={{ backgroundColor: 'var(--bg3)' }}
      >
        <div className="w-9 h-9 rounded-lg flex items-center justify-center text-[16px] flex-shrink-0" style={{ backgroundColor: 'rgba(34,197,94,0.1)' }}>
          📦
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-medium truncate" style={{ color: 'var(--text)' }}>{archiveName}.zip</div>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-[10px] px-1.5 py-0.5 rounded font-mono font-medium" style={{ backgroundColor: 'rgba(34,197,94,0.1)', color: '#22c55e' }}>ZIP</span>
            <span className="text-[11px] text-text3">{data.files.length} files</span>
            <span className="text-[11px] text-text3">·</span>
            <span className="text-[11px] text-text3">{totalSizeStr}</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {data.blobUrl && (
            <a
              href={data.blobUrl}
              download={`${archiveName.replace(/[^a-zA-Z0-9-_]/g, '_')}.zip`}
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium transition-all hover:brightness-110 active:scale-95"
              style={{ backgroundColor: 'var(--accent)', color: 'white' }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              Download
            </a>
          )}
          <IconChevronDown className={`w-4 h-4 transition-transform duration-200 text-text3 ${expanded ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {/* Expanded file listing */}
      {expanded && (
        <div className="border-t" style={{ borderColor: 'var(--border)' }}>
          <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {data.files.map((file) => (
              <div key={file.name}>
                <button
                  onClick={() => setExpandedFile(expandedFile === file.name ? null : file.name)}
                  className="flex items-center gap-3 px-4 py-2 w-full text-left transition-colors hover:bg-bg-3/30 text-[12px]"
                  style={{ color: 'var(--text2)' }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="flex-shrink-0" style={{ color: 'var(--text3)' }}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                  </svg>
                  <span className="flex-1 truncate font-mono text-[11px]">{file.name}</span>
                  <span className="text-[10px] text-text3">{formatFileSize(file.size)}</span>
                  <IconChevronDown className={`w-3 h-3 transition-transform duration-200 flex-shrink-0 text-text3 ${expandedFile === file.name ? 'rotate-180' : ''}`} />
                </button>
                {expandedFile === file.name && (
                  <div className="px-4 pb-3">
                    <pre className="text-[11px] font-mono leading-relaxed overflow-x-auto rounded-lg p-3 max-h-[300px] overflow-y-auto" style={{ backgroundColor: 'var(--bg2)', color: 'var(--text2)', border: '1px solid var(--border)' }}>
                      <code>{file.content.slice(0, 2000)}{file.content.length > 2000 ? '\n... [truncated]' : ''}</code>
                    </pre>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Excel Inline Preview ───

interface ExcelPreviewData {
  sheetCount?: number
  totalRows?: number
  totalBytes?: number
  downloaded?: boolean
  savedToPuter?: boolean
  puterPath?: string
  blobUrl?: string
}

function ExcelInlinePreview({ block, onRegenerate }: { block: import('@/types').ToolUseBlock; onRegenerate?: () => void }) {
  const [saving, setSaving] = useState(false)
  const [savedPath, setSavedPath] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const rawData = (block as any).data
  const data: ExcelPreviewData | null = rawData && typeof rawData === 'object' ? rawData as ExcelPreviewData : null
  const fileName = (block.input as any)?.fileName || 'spreadsheet'
  const totalSizeStr = data?.totalBytes
    ? (data.totalBytes > 1024 ? `${(data.totalBytes / 1024).toFixed(1)} KB` : `${data.totalBytes} B`)
    : ''

  const handleSaveToPuter = async () => {
    if (!data?.blobUrl) return
    setSaving(true)
    setSaveError(null)
    try {
      const { fsWrite } = await import('@/services/storageService')
      const { getUid, getUser } = await import('@/services/authService')
      const { getWellKnownDirs } = await import('@/utils/puterPathUtils')
      const uid = getUid()
      if (!uid) throw new Error('Not signed in')
      const u = await getUser()
      const dirs = getWellKnownDirs(u?.username || uid)
      const path = `${dirs.documents}/${fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.xlsx`
      const res = await fetch(data.blobUrl)
      const blob = await res.blob()
      await fsWrite(path, blob, { createMissingParents: true })
      setSavedPath(path)
    } catch (err: any) {
      setSaveError(err?.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex items-center gap-3 px-4 py-3 rounded-xl border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg3)' }}>
      <div className="w-9 h-9 rounded-lg flex items-center justify-center text-[16px] flex-shrink-0" style={{ backgroundColor: 'rgba(34,197,94,0.1)' }}>
        📊
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-[13px] font-medium truncate" style={{ color: 'var(--text)' }}>{fileName}.xlsx</div>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          <span className="text-[10px] px-1.5 py-0.5 rounded font-mono font-medium" style={{ backgroundColor: 'rgba(34,197,94,0.1)', color: '#22c55e' }}>XLSX</span>
          {data?.sheetCount && <span className="text-[11px] text-text3">{data.sheetCount} sheet(s)</span>}
          {data?.totalRows !== undefined && <span className="text-[11px] text-text3">· {data.totalRows} rows</span>}
          {totalSizeStr && <span className="text-[11px] text-text3">· {totalSizeStr}</span>}
          {savedPath && <span className="text-[11px] text-green-400">· Saved: {savedPath}</span>}
          {saveError && <span className="text-[11px] text-red-400">· {saveError}</span>}
        </div>
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0 flex-wrap justify-end">
        {data?.blobUrl && (
          <a
            href={data.blobUrl}
            download={`${fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.xlsx`}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium transition-all hover:brightness-110 active:scale-95"
            style={{ backgroundColor: 'var(--accent)', color: 'white' }}
          >
            Download
          </a>
        )}
        <button
          onClick={handleSaveToPuter}
          disabled={saving || !data?.blobUrl}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium transition-all hover:brightness-110 active:scale-95 disabled:opacity-50"
          style={{ backgroundColor: 'var(--bg4)', color: 'var(--text2)', border: '1px solid var(--border)' }}
        >
          {saving ? 'Saving…' : 'Save to Puter'}
        </button>
        {onRegenerate && (
          <button
            onClick={onRegenerate}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium transition-all hover:brightness-110 active:scale-95"
            style={{ backgroundColor: 'var(--bg4)', color: 'var(--text2)', border: '1px solid var(--border)' }}
            title="Regenerate"
          >
            Regenerate
          </button>
        )}
      </div>
    </div>
  )
}

// ─── PPTX Inline Preview ───

interface PptxPreviewData {
  slideCount?: number
  totalBytes?: number
  downloaded?: boolean
  savedToPuter?: boolean
  puterPath?: string
  blobUrl?: string
  slideTitles?: string[]
}

function PptxInlinePreview({ block, onRegenerate }: { block: import('@/types').ToolUseBlock; onRegenerate?: () => void }) {
  const [saving, setSaving] = useState(false)
  const [savedPath, setSavedPath] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const rawData = (block as any).data
  const data: PptxPreviewData | null = rawData && typeof rawData === 'object' ? rawData as PptxPreviewData : null
  const fileName = (block.input as any)?.fileName || 'presentation'
  const titles = data?.slideTitles || []

  const handleSaveToPuter = async () => {
    if (!data?.blobUrl) return
    setSaving(true)
    setSaveError(null)
    try {
      const { fsWrite } = await import('@/services/storageService')
      const { getUid, getUser } = await import('@/services/authService')
      const { getWellKnownDirs } = await import('@/utils/puterPathUtils')
      const uid = getUid()
      if (!uid) throw new Error('Not signed in')
      const u = await getUser()
      const dirs = getWellKnownDirs(u?.username || uid)
      const path = `${dirs.documents}/${fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.pptx`
      const res = await fetch(data.blobUrl)
      const blob = await res.blob()
      await fsWrite(path, blob, { createMissingParents: true })
      setSavedPath(path)
    } catch (err: any) {
      setSaveError(err?.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="rounded-xl border overflow-hidden" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg3)' }}>
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="w-9 h-9 rounded-lg flex items-center justify-center text-[16px] flex-shrink-0" style={{ backgroundColor: 'rgba(59,130,246,0.1)' }}>
          📊
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-medium truncate" style={{ color: 'var(--text)' }}>{fileName}.pptx</div>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            <span className="text-[10px] px-1.5 py-0.5 rounded font-mono font-medium" style={{ backgroundColor: 'rgba(59,130,246,0.1)', color: '#3b82f6' }}>PPTX</span>
            {data?.slideCount && <span className="text-[11px] text-text3">{data.slideCount} slides</span>}
            {savedPath && <span className="text-[11px] text-green-400">· Saved: {savedPath}</span>}
            {saveError && <span className="text-[11px] text-red-400">· {saveError}</span>}
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0 flex-wrap justify-end">
          {data?.blobUrl && (
            <a href={data.blobUrl} download={`${fileName.replace(/[^a-zA-Z0-9-_]/g, '_')}.pptx`} className="flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium transition-all hover:brightness-110 active:scale-95" style={{ backgroundColor: 'var(--accent)', color: 'white' }}>
              Download
            </a>
          )}
          <button onClick={handleSaveToPuter} disabled={saving || !data?.blobUrl} className="flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium transition-all hover:brightness-110 active:scale-95 disabled:opacity-50" style={{ backgroundColor: 'var(--bg4)', color: 'var(--text2)', border: '1px solid var(--border)' }}>
            {saving ? 'Saving…' : 'Save to Puter'}
          </button>
          {onRegenerate && (
            <button onClick={onRegenerate} className="flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium transition-all hover:brightness-110 active:scale-95" style={{ backgroundColor: 'var(--bg4)', color: 'var(--text2)', border: '1px solid var(--border)' }} title="Regenerate">
              Regenerate
            </button>
          )}
        </div>
      </div>
      {/* Slide preview strip */}
      {titles.length > 0 && (
        <div className="border-t px-3 py-2 flex gap-2 overflow-x-auto" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg4)' }}>
          {titles.map((t, i) => (
            <div key={i} className="flex-shrink-0 w-28 rounded-md border p-2 text-[10px]" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg3)' }}>
              <div className="font-semibold truncate" style={{ color: 'var(--text)' }}>{i + 1}. {t}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

interface MessageBubbleProps {
  message: Message
  isStreaming?: boolean
  streamingContent?: string
  webSearching?: boolean
  showRetry?: boolean
  onRetry?: () => void
  /** Retry this user message — re-sends it as new at bottom, removes old paired AI response */
  onUserRetry?: () => void
  onEdit?: (newContent: string) => void
  onRegenerate?: () => void
  isLast?: boolean
}

export function MessageBubble({
  message,
  isStreaming,
  streamingContent,
  webSearching,
  showRetry,
  onRetry,
  onEdit,
  onRegenerate,
  isLast,
  onUserRetry,
}: MessageBubbleProps) {
  const [justCopied, setJustCopied] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const isUser = message.role === 'user'
  const content = isStreaming && streamingContent !== undefined ? streamingContent : message.content

  // Sources: prefer the real links returned with the web search result
  // (saved on the message). Fall back to links in the reply text only for
  // older messages that have no saved sources.
  const sourceLinks = useMemo<Array<{ url: string; title?: string }>>(() => {
    if (isUser) return []
    const saved = message.webSearchSources?.filter((s) => s?.url) ?? []
    if (saved.length > 0) return saved.slice(0, 10)
    const stripped = content.replace(/```[\s\S]*?```/g, '')
    const urls = new Set<string>()
    const regex = /https?:\/\/[^\s<>)"']+/g
    let m
    while ((m = regex.exec(stripped)) !== null) {
      const url = m[0].replace(/[.,;:!?]+$/, '')
      urls.add(url)
    }
    return Array.from(urls).slice(0, 10).map((url) => ({ url }))
  }, [content, isUser, message.webSearchSources])

  // ─── User Message ───
  if (isUser) {
    return (
      <UserBubble
        content={content}
        createdAt={message.createdAt}
        messageId={message.id}
        onEdit={onEdit}
        onRetry={onUserRetry}
        attachments={message.attachments}
      />
    )
  }

  // ─── Assistant Message ───
  const hasError = message.error || (!isStreaming && !content && isLast)

  // Streaming state — show content as it streams
  if (isStreaming) {
    return (
      <div>
        {message.routedModel && (
          <div className="px-6 pt-1 pb-1 max-md:px-3 max-sm:px-2">
            <ModelBadge modelName={message.routedModel.modelName} intent={message.routedModel.intent} isStreaming />
          </div>
        )}
        {webSearching && (
          <div className="px-6 max-md:px-3 max-sm:px-2 pt-1 pb-1 flex items-center gap-2 text-[12px] text-text3">
            <span className="w-3 h-3 border-2 border-accent border-t-transparent rounded-full animate-spin" />
            <span>Searching the web…</span>
          </div>
        )}
        <ResponseBlock
          content={content || ''}
          isStreaming={true}
          messageId={message.id}
          isLast={isLast}
          citedBlocks={message.citedBlocks}
          documentSources={message.documentSources}
        />
      </div>
    )
  }

  // Completed state
  return (
    <div className="animate-slideUp group">
      {message.routedModel && (
        <div className="px-6 pt-1 pb-0 max-md:px-3 max-sm:px-2">
          <ModelBadge modelName={message.routedModel.modelName} intent={message.routedModel.intent} />
        </div>
      )}
      <ResponseBlock
        content={content}
        messageId={message.id}
        isLast={isLast}
        citedBlocks={message.citedBlocks}
        documentSources={message.documentSources}
      />

      {/* Source links (auto web search) */}
      {!isStreaming && sourceLinks.length > 0 && (
        <div className="flex gap-3 px-6 max-md:px-3 max-sm:px-2">
          <div className="w-7 flex-shrink-0" />
          <div className="flex-1 min-w-0 pt-2">
            <button
              type="button"
              onClick={() => setSourcesOpen((v) => !v)}
              className="flex items-center gap-1 text-[11px] font-medium text-text3 hover:text-text transition-colors mb-1"
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={`transition-transform ${sourcesOpen ? 'rotate-90' : ''}`}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
              Sources ({sourceLinks.length})
            </button>
            {sourcesOpen && (
              <ul className="list-disc pl-4 space-y-0.5">
                {sourceLinks.map((source) => (
                  <li key={source.url} className="text-[11px]">
                    <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline break-all">{source.title || source.url}</a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Interrupted response banner — always visible, not just on hover */}
      {!isStreaming && content && content.includes('*(Response interrupted)*') && (
        <div className="flex gap-3 px-6 max-md:px-3 max-sm:px-2">
          <div className="w-7 flex-shrink-0" />
          <div className="flex-1 min-w-0 mt-1 px-3 py-2 rounded-[6px] border border-[rgba(234,179,8,0.25)] bg-[rgba(234,179,8,0.08)]">
            <div className="flex items-center gap-2 text-[12px] text-[#eab308]">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-shrink-0">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
              </svg>
              <span className="flex-1">Response interrupted</span>
              {showRetry && onRetry && (
                <button onClick={onRetry}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-[5px] text-[11px] font-medium text-[var(--accent)] bg-[var(--accent-bg)] hover:bg-[var(--accent-bg2)] transition-colors flex-shrink-0">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
                  </svg>
                  Retry
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Error banner */}
      {hasError && (
        <div className="flex gap-3 px-6 max-md:px-3 max-sm:px-2">
          <div className="w-7 flex-shrink-0" />
          <div className="flex-1 min-w-0 mt-1 px-3 py-2 rounded-[6px] border border-[rgba(239,68,68,0.2)] bg-[rgba(239,68,68,0.08)]">
            <div className="flex items-center gap-2 text-[12px] text-[#f87171]">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-shrink-0">
                <path d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
              </svg>
              <span className="flex-1">{message.errorMessage || 'Response failed'}</span>
              {showRetry && onRetry && (
                <button onClick={onRetry}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-[5px] text-[11px] font-medium text-[var(--accent)] bg-[var(--accent-bg)] hover:bg-[var(--accent-bg2)] transition-colors flex-shrink-0">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
                  </svg>
                  Retry
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ZIP artifacts from completed download_zip tool calls */}
      {!isStreaming && message.toolUseBlocks && message.toolUseBlocks.length > 0 && (() => {
        const zipTools = message.toolUseBlocks!.filter(
          t => t.name === 'download_zip' && t.status === 'completed' && (t as any).result
        )
        if (zipTools.length === 0) return null
        return (
          <div className="flex gap-3 px-6 max-md:px-3 max-sm:px-2">
            <div className="w-7 flex-shrink-0" />
            <div className="flex-1 min-w-0 flex flex-col gap-2 pt-3">
              {zipTools.map((tool) => (
                <ZipInlinePreview
                  key={tool.id}
                  block={tool}
                />
              ))}
            </div>
          </div>
        )
      })()}

      {/* Excel artifacts from completed generate_xlsx tool calls */}
      {!isStreaming && message.toolUseBlocks && message.toolUseBlocks.length > 0 && (() => {
        const xlsxTools = message.toolUseBlocks!.filter(
          t => t.name === 'generate_xlsx' && t.status === 'completed' && (t as any).result
        )
        if (xlsxTools.length === 0) return null
        return (
          <div className="flex gap-3 px-6 max-md:px-3 max-sm:px-2">
            <div className="w-7 flex-shrink-0" />
            <div className="flex-1 min-w-0 flex flex-col gap-2 pt-3">
              {xlsxTools.map((tool) => (
                <ExcelInlinePreview
                  key={tool.id}
                  block={tool}
                  onRegenerate={onRegenerate}
                />
              ))}
            </div>
          </div>
        )
      })()}

      {/* PPTX artifacts from completed generate_pptx tool calls */}
      {!isStreaming && message.toolUseBlocks && message.toolUseBlocks.length > 0 && (() => {
        const pptxTools = message.toolUseBlocks!.filter(
          t => t.name === 'generate_pptx' && t.status === 'completed' && (t as any).result
        )
        if (pptxTools.length === 0) return null
        return (
          <div className="flex gap-3 px-6 max-md:px-3 max-sm:px-2">
            <div className="w-7 flex-shrink-0" />
            <div className="flex-1 min-w-0 flex flex-col gap-2 pt-3">
              {pptxTools.map((tool) => (
                <PptxInlinePreview
                  key={tool.id}
                  block={tool}
                  onRegenerate={onRegenerate}
                />
              ))}
            </div>
          </div>
        )
      })()}

      {/* Hover actions: regenerate, copy, download */}
      {!isStreaming && content && !hasError && (
        <div className="flex gap-3 px-6 max-md:px-3 max-sm:px-2">
          <div className="w-7 flex-shrink-0" />
          <div className="flex gap-2.5 pt-2 pb-1 opacity-100 [&_svg]:w-[15px] [&_svg]:h-[15px]">
            {onRegenerate && (
              <button className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[11px] transition-colors hover:bg-bg-3"
                onClick={onRegenerate} title="Regenerate"
                style={{ color: 'var(--text3)' }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
                </svg>
              </button>
            )}
            <TTSButton text={content} compact />
            <button className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[11px] transition-colors hover:bg-bg-3"
              onClick={async () => {
                const ok = await copyToClipboard(content);
                if (ok) {
                  setJustCopied(true);
                  setTimeout(() => setJustCopied(false), 2000);
                }
              }}
              title={justCopied ? 'Copied!' : 'Copy message'}
              style={{ color: justCopied ? 'var(--accent)' : 'var(--text3)' }}>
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
            <button className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[11px] transition-colors hover:bg-bg-3"
              onClick={() => {
                const blob = new Blob([content], { type: 'text/plain' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = `retrai-response-${Date.now()}.txt`
                a.click()
                URL.revokeObjectURL(url)
              }}
              title="Download as TXT"
              style={{ color: 'var(--text3)' }}>
              <IconDownload />
            </button>
            <span className="ml-auto text-[9px] px-1 py-0.5" style={{ color: 'var(--text3)' }}>{formatDateTime(message.createdAt)}</span>
          </div>
        </div>
      )}
    </div>
  )
}
