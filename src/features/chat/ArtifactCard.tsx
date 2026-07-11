import { useMemo } from 'react';
import type { ArtifactType } from '@/types/artifact';

interface ArtifactCardProps {
  title: string;
  type: ArtifactType;
  content: string;
  language?: string;
  onClick?: () => void;
}

const TYPE_ICONS: Record<string, string> = {
  html: '🌐',
  react: '⚛️',
  markdown: '📄',
  svg: '🖼️',
  json: '📋',
  csv: '📊',
  code: '💻',
};

const TYPE_LABELS: Record<string, string> = {
  html: 'HTML',
  react: 'React',
  markdown: 'Markdown',
  svg: 'SVG',
  json: 'JSON',
  csv: 'CSV',
  code: 'Code',
};

export function ArtifactCard({ title, type, content, language, onClick }: ArtifactCardProps) {
  const lineCount = useMemo(() => content.split('\n').length, [content]);
  const icon = TYPE_ICONS[type] || '💻';
  const label = language ? language.toUpperCase() : TYPE_LABELS[type] || 'CODE';

  return (
    <div
      className="group/card flex items-center gap-3 px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50 hover:bg-gray-100 dark:hover:bg-gray-800/60 transition-all cursor-pointer active:scale-[0.99]"
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick?.(); } }}
    >
      {/* Icon */}
      <div className="w-9 h-9 rounded-lg bg-gray-200 dark:bg-gray-800 flex items-center justify-center text-[16px] flex-shrink-0">
        {icon}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="text-[13px] font-medium text-gray-900 dark:text-gray-100 truncate">
          {title}
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-400 font-mono font-medium">
            {label}
          </span>
          <span className="text-[11px] text-gray-500 dark:text-gray-400">
            {lineCount} {lineCount === 1 ? 'line' : 'lines'}
          </span>
        </div>
      </div>

      {/* Open button */}
      <div className="flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 opacity-0 group-hover/card:opacity-100 transition-opacity flex-shrink-0">
        Open
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
        </svg>
      </div>
    </div>
  );
}
