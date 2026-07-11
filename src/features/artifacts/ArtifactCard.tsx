import type { Artifact } from '@/types'
import { getFileTypeLabel, getFileTypeColor } from '@/utils/helpers'

interface ArtifactCardProps {
  artifact: Pick<Artifact, 'filename' | 'code' | 'language'>
  onClick: () => void
}

export function ArtifactCard({ artifact, onClick }: ArtifactCardProps) {
  const ext = artifact.filename.split('.').pop()?.toLowerCase() || '?'
  const lines = artifact.code ? artifact.code.split('\n').length : 0

  return (
    <div
      onClick={onClick}
      className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-border/50 bg-bg-2 hover:bg-bg-3 hover:border-border/80 cursor-pointer transition-all duration-150 group"
    >
      <div
        className="w-8 h-8 flex items-center justify-center rounded-lg text-sm font-mono"
        style={{ background: `${getFileTypeColor(artifact.language)}15`, color: getFileTypeColor(artifact.language) }}
      >
        {ext.slice(0, 2)}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm text-text truncate">{artifact.filename}</div>
        <div className="text-[11px] text-text3 mt-0.5">
          {getFileTypeLabel(artifact.filename)}{lines > 0 ? ` · ${lines} ${lines === 1 ? 'line' : 'lines'}` : ''}
        </div>
      </div>
      <div className="text-xs text-text3/40 opacity-0 group-hover:opacity-100 transition-opacity">
        Open →
      </div>
    </div>
  )
}
