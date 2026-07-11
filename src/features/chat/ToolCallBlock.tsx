import { useState, type ReactNode } from 'react';
import type { ToolStatus } from '@/types';

interface ToolCallBlockProps {
  id: string;
  name: string;
  input: string;
  output?: string;
  status: ToolStatus;
  /** Optional timing info shown in the header */
  durationMs?: number;
  /** Whether to start expanded (defaults to false when done, true when running) */
  defaultExpanded?: boolean;
  /** Extra action buttons rendered at the right of the header */
  actions?: ReactNode;
}

/** Maps tool name to a human-readable label */
function toolLabel(name: string): string {
  const map: Record<string, string> = {
    file_write: 'Create file',
    file_read: 'Read file',
    file_edit: 'Edit file',
    file_list: 'List directory',
    file_glob: 'Search files',
    code_search: 'Search code',
    code_execution: 'Run code',
    shell_execution: 'Run bash',
    web_search: 'Web search',
    memory_save: 'Save memory',
    memory_read: 'Read memory',
    pdf_read: 'Read PDF',
    docx_read: 'Read DOCX',
    ocr: 'OCR image',
    zip_extract: 'Extract ZIP',
    git_status: 'Git status',
    git_diff: 'Git diff',
    git_commit: 'Git commit',
    git_log: 'Git log',
    imagegen: 'Generate image',
    txt2img: 'Generate image',
  };
  return map[name] ?? name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Truncate long input to a readable preview */
function inputPreview(raw: string, maxLen = 120): string {
  const trimmed = raw.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return trimmed.slice(0, maxLen) + '…';
}

/** Format duration in ms to a human string */
function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

const STATUS_STYLES: Record<ToolStatus, { border: string; icon: ReactNode; iconBg: string }> = {
  running: {
    border: 'border-l-[#3b82f6]',
    icon: (
      <span className="inline-flex items-center gap-0.5">
        <span className="w-1 h-1 rounded-full bg-[#3b82f6] animate-blink" />
        <span className="w-1 h-1 rounded-full bg-[#3b82f6] animate-blink" style={{ animationDelay: '0.15s' }} />
        <span className="w-1 h-1 rounded-full bg-[#3b82f6] animate-blink" style={{ animationDelay: '0.3s' }} />
      </span>
    ),
    iconBg: 'bg-[#3b82f6]/10',
  },
  done: {
    border: 'border-l-[#22c55e]',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth={2.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
      </svg>
    ),
    iconBg: 'bg-[#22c55e]/10',
  },
  error: {
    border: 'border-l-[#ef4444]',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth={2.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
      </svg>
    ),
    iconBg: 'bg-[#ef4444]/10',
  },
};

export function ToolCallBlock({
  name,
  input,
  output,
  status,
  durationMs,
  defaultExpanded,
  actions,
}: ToolCallBlockProps) {
  const hasOutput = !!output;
  const [expanded, setExpanded] = useState(defaultExpanded ?? (status === 'running' && hasOutput));
  const styles = STATUS_STYLES[status];
  const nameLabel = toolLabel(name);

  // For shell/bash commands, extract the command from JSON input
  const shellMatch = input.match(/"command"\s*:\s*"([^"]+)"/);
  const shellCmd = shellMatch ? shellMatch[1] : null;

  const isShellLike = name === 'shell_execution' || name === 'code_execution';

  return (
    <div
      className={`bg-bg-3/50 border border-border rounded-[10px] overflow-hidden transition-all ${styles.border} border-l-[3px]`}
    >
      {/* Header — clickable to toggle expanded */}
      <button
        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-bg-3 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        {/* Status icon */}
        <span className={`w-6 h-6 rounded-[6px] flex items-center justify-center flex-shrink-0 ${styles.iconBg}`}>
          {styles.icon}
        </span>

        {/* Tool name + input preview */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] font-semibold text-text2">{nameLabel}</span>
            {shellCmd && (
              <code className="text-[11px] font-mono text-text3 truncate">{shellCmd}</code>
            )}
            {!shellCmd && inputPreview(input) && (
              <span className="text-[11px] text-text3 truncate">{inputPreview(input)}</span>
            )}
          </div>
        </div>

        {/* Duration */}
        {durationMs !== undefined && (
          <span className="text-[10px] text-text3/50 font-mono flex-shrink-0">
            {formatDuration(durationMs)}
          </span>
        )}

        {/* Actions */}
        {actions && <div className="flex items-center gap-1 flex-shrink-0">{actions}</div>}

        {/* Chevron */}
        {hasOutput && (
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className={`text-text3 transition-transform duration-200 flex-shrink-0 ${expanded ? 'rotate-180' : ''}`}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
          </svg>
        )}
      </button>

      {/* Collapsible body */}
      <div
        className={`transition-all duration-200 overflow-hidden ${
          expanded ? 'max-h-[600px] opacity-100' : 'max-h-0 opacity-0'
        }`}
      >
        <div className="px-3 pb-3 pt-0.5 border-t border-border mt-0.5">
          {/* Input section */}
          {isShellLike && shellCmd ? (
            <div className="mb-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-text3 mb-1">Command</div>
              <pre className="font-mono text-[12px] bg-bg-4 rounded-[6px] p-2 overflow-x-auto text-text2 whitespace-pre-wrap break-all">
                $ {shellCmd}
              </pre>
            </div>
          ) : (
            input.trim() && (
              <div className="mb-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-text3 mb-1">Input</div>
                <pre className="font-mono text-[11px] bg-bg-4 rounded-[6px] p-2 overflow-x-auto text-text2/80 whitespace-pre-wrap break-all max-h-[160px] overflow-y-auto">
                  {input}
                </pre>
              </div>
            )
          )}

          {/* Output section */}
          {output && (
            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-text3">
                  {status === 'error' ? 'Error' : 'Output'}
                </span>
                {status === 'done' && (
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                  </svg>
                )}
              </div>
              <pre
                className={`font-mono text-[12px] rounded-[6px] p-2 overflow-x-auto whitespace-pre-wrap break-all max-h-[300px] overflow-y-auto ${
                  status === 'error'
                    ? 'bg-danger/10 text-[#ef4444] border border-danger/20'
                    : 'bg-bg-4 text-text2 border border-border'
                }`}
              >
                {output}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
