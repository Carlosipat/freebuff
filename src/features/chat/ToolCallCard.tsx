import { useState, useMemo } from 'react';
import hljs from 'highlight.js';

interface ToolCallCardProps {
  name: string;
  input: Record<string, unknown>;
  output?: string;
  error?: string;
  status: 'pending' | 'running' | 'completed' | 'error';
  durationMs?: number;
  /** Whether to start expanded (default: collapsed when completed, expanded when running) */
  defaultExpanded?: boolean;
  /** Optional subtitle/description shown below the header */
  subtitle?: string;
}

/** Maps tool name to a short monospace label */
function toolLabel(name: string): string {
  const map: Record<string, string> = {
    file_write: 'file-write',
    file_read: 'file-read',
    file_edit: 'file-edit',
    file_list: 'file-list',
    file_glob: 'file-glob',
    code_search: 'code-search',
    code_execution: 'code-execution',
    shell_execution: 'shell-execution',
    web_search: 'web-search',
    memory_save: 'memory-save',
    memory_read: 'memory-read',
    pdf_read: 'pdf-read',
    docx_read: 'docx-read',
    ocr: 'ocr',
    zip_extract: 'zip-extract',
    git_status: 'git-status',
    git_diff: 'git-diff',
    git_commit: 'git-commit',
    git_log: 'git-log',
    imagegen: 'image-gen',
    txt2img: 'image-gen',
    spawn_agents: 'spawn-agents',
    enter_worktree: 'enter-worktree',
    exit_worktree: 'exit-worktree',
    enter_coordinator_mode: 'coordinator-mode',
    exit_coordinator_mode: 'exit-coordinator',
    enter_plan_mode: 'plan-mode',
    exit_plan_mode: 'exit-plan',
  };
  return map[name] ?? name.replace(/_/g, '-');
}

function statusLabel(status: string): string {
  switch (status) {
    case 'pending': return 'pending…';
    case 'running': return 'running…';
    case 'completed': return 'completed ✓';
    case 'error': return 'failed ✗';
    default: return status;
  }
}

function statusColor(status: string): string {
  switch (status) {
    case 'pending': return 'var(--text3)';
    case 'running': return 'var(--accent)';
    case 'completed': return '#22c55e';
    case 'error': return '#f87171';
    default: return 'var(--text3)';
  }
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Format JSON input to a short one-line preview */
function inputPreview(input: Record<string, unknown>, maxLen = 100): string {
  try {
    const entries = Object.entries(input);
    if (entries.length === 0) return '';
    for (const [key, val] of entries) {
      if (key === 'command' && typeof val === 'string') return val.length > maxLen ? val.slice(0, maxLen) + '…' : val;
      if (key === 'path' && typeof val === 'string') return String(val);
      if (key === 'pattern' && typeof val === 'string') return String(val);
      if (key === 'prompt' && typeof val === 'string') return String(val).slice(0, maxLen);
      if (key === 'name' && typeof val === 'string') return String(val);
      if (typeof val === 'string' && val.length > 0 && val.length < maxLen) return val;
    }
    const str = JSON.stringify(input).slice(0, maxLen);
    return str.length >= maxLen ? str + '…' : str;
  } catch {
    return '';
  }
}

/** Detect file extension from a path string */
function extensionFromPath(path: string): string {
  const parts = path.split('.');
  return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
}

/** Map file extension to highlight.js language */
function extToLang(ext: string): string {
  const map: Record<string, string> = {
    js: 'javascript',
    ts: 'typescript',
    jsx: 'javascript',
    tsx: 'typescript',
    py: 'python',
    rb: 'ruby',
    rs: 'rust',
    go: 'go',
    java: 'java',
    html: 'html',
    htm: 'html',
    css: 'css',
    scss: 'scss',
    less: 'less',
    json: 'json',
    xml: 'xml',
    yaml: 'yaml',
    yml: 'yaml',
    md: 'markdown',
    sql: 'sql',
    sh: 'bash',
    bash: 'bash',
    zsh: 'bash',
    swift: 'swift',
    kt: 'kotlin',
    dart: 'dart',
    lua: 'lua',
    php: 'php',
    pl: 'perl',
    r: 'r',
    mjs: 'javascript',
    cjs: 'javascript',
    c: 'c',
    cpp: 'cpp',
    h: 'c',
    graphql: 'graphql',
    gql: 'graphql',
    dockerfile: 'dockerfile',
    toml: 'ini',
    txt: 'text',
  };
  return map[ext] || '';
}

/** Extract file content from file_write input */
function getFileWriteContent(input: Record<string, unknown>): { path: string; content: string; lang: string } | null {
  const path = String(input.path || '');
  const content = String(input.content || '');
  if (!path || !content) return null;
  const ext = extensionFromPath(path);
  const lang = extToLang(ext);
  return { path, content, lang };
}

/** Detect if content looks like code (has code-like patterns) */
function looksLikeCode(content: string): boolean {
  if (content.length < 20) return false;
  // Check for common code patterns
  return /^(function|const|let|var|import|export|class|def|import\s|from\s|package|using)/m.test(content)
    || /[{};]\s*$/.test(content.trim())
    || content.includes('=>')
    || content.includes('```');
}

/** Highlight code with highlight.js */
function highlightCode(code: string, lang: string): string {
  try {
    if (lang && hljs.getLanguage(lang)) {
      return hljs.highlight(code, { language: lang }).value;
    }
  } catch {}
  return escapeHtml(code);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Render action icon + label for the tool type */
function toolActionLabel(name: string): { icon: string; label: string } {
  switch (name) {
    case 'file_write': return { icon: '📝', label: 'Generating file' };
    case 'file_edit': return { icon: '✏️', label: 'Editing file' };
    case 'file_read': return { icon: '📖', label: 'Reading file' };
    case 'file_list': return { icon: '📂', label: 'Listing directory' };
    case 'file_glob': return { icon: '🔍', label: 'Searching files' };
    case 'code_search': return { icon: '🔎', label: 'Searching code' };
    case 'code_execution': return { icon: '⚡', label: 'Running code' };
    case 'shell_execution': return { icon: '💻', label: 'Running command' };
    case 'web_search': return { icon: '🌐', label: 'Searching web' };
    case 'memory_save': return { icon: '🧠', label: 'Saving memory' };
    case 'memory_read': return { icon: '📋', label: 'Reading memory' };
    case 'imagegen': case 'txt2img': return { icon: '🎨', label: 'Generating image' };
    case 'pdf_read': return { icon: '📄', label: 'Reading PDF' };
    case 'docx_read': return { icon: '📃', label: 'Reading DOCX' };
    case 'ocr': return { icon: '👁️', label: 'Extracting text' };
    case 'zip_extract': return { icon: '📦', label: 'Extracting ZIP' };
    case 'git_status': return { icon: '📊', label: 'Git status' };
    case 'git_diff': return { icon: '📝', label: 'Git diff' };
    case 'git_commit': return { icon: '💾', label: 'Git commit' };
    case 'git_log': return { icon: '📜', label: 'Git log' };
    case 'spawn_agents': return { icon: '👥', label: 'Spawning agents' };
    default: return { icon: '🛠️', label: 'Running tool' };
  }
}

export function ToolCallCard({
  name,
  input,
  output,
  error,
  status,
  durationMs,
  defaultExpanded,
  subtitle,
}: ToolCallCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded ?? false);

  const isDone = status === 'completed' || status === 'error';
  const isRunning = status === 'running';

  const label = toolLabel(name);
  const statusTxt = statusLabel(status);
  const color = statusColor(status);
  const action = toolActionLabel(name);

  // Check if this is a file_write with code content
  const fileWriteInfo = useMemo(() => {
    if (name !== 'file_write') return null;
    return getFileWriteContent(input);
  }, [name, input]);

  // Highlighted file content for file_write
  const highlightedContent = useMemo(() => {
    if (!fileWriteInfo) return '';
    return highlightCode(fileWriteInfo.content, fileWriteInfo.lang);
  }, [fileWriteInfo]);

  // Format input as pretty JSON for the expanded body (non-file_write)
  const formattedInput = useMemo(() => {
    if (fileWriteInfo) return ''; // Don't show raw JSON for file_write
    try {
      return JSON.stringify(input, null, 2);
    } catch {
      return String(input);
    }
  }, [input, fileWriteInfo]);

  // Extract a short subtitle from input if not provided
  const autoSubtitle = subtitle || inputPreview(input);

  return (
    <div
      className={`rounded-lg border overflow-hidden transition-all cursor-pointer ${
        isRunning ? 'border-accent/40' : 'hover:border-gray-600'
      }`}
      style={{
        borderColor: isRunning
          ? 'rgba(217,119,6,0.4)'
          : isCollapsed(name, status, expanded)
            ? 'var(--border)'
            : 'var(--border2)',
        backgroundColor: isRunning ? 'rgba(217,119,6,0.04)' : 'var(--bg3)',
      }}
      onClick={() => setExpanded(!expanded)}
    >
      {/* Header row */}
      <div className="flex items-center gap-2 px-3 py-2 font-mono text-sm select-none">
        {/* Arrow indicator */}
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          className="flex-shrink-0 transition-transform duration-150"
          style={{
            transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)',
            color: 'var(--text3)',
          }}
        >
          <path d="m8.25 4.5 7.5 7.5-7.5 7.5" />
        </svg>

        {/* Action icon */}
        <span className="flex-shrink-0 text-xs">{action.icon}</span>

        {/* Tool name in bold monospace */}
        <span className="font-bold whitespace-nowrap" style={{ color: 'var(--text)' }}>
          {label}
        </span>

        {/* Status badge */}
        <span className="text-xs whitespace-nowrap" style={{ color }}>
          {isRunning ? 'running…' : statusTxt === 'completed ✓' ? 'completed ✓' : statusTxt}
        </span>

        {/* Action label */}
        {isRunning && (
          <span className="text-[10px] whitespace-nowrap font-medium" style={{ color: 'var(--accent)' }}>
            {action.label}
          </span>
        )}

        {/* File path for file operations */}
        {fileWriteInfo && (
          <span className="text-[10px] truncate min-w-0" style={{ color: fileWriteInfo.lang ? 'var(--text2)' : 'var(--text3)' }}>
            {fileWriteInfo.path}
          </span>
        )}

        {/* Subtitle (truncated) */}
        {!fileWriteInfo && autoSubtitle && (
          <span
            className="text-xs truncate min-w-0 flex-1 italic"
            style={{ color: 'var(--text3)' }}
          >
            {autoSubtitle}
          </span>
        )}

        {/* Duration */}
        {durationMs !== undefined && (
          <span className="text-[10px] flex-shrink-0" style={{ color: 'var(--text3)', opacity: 0.5 }}>
            {formatDuration(durationMs)}
          </span>
        )}
      </div>

      {/* Collapsible body */}
      {expanded && (
        <div className="px-3 pb-3 pt-0 border-t" style={{ borderColor: 'var(--border)' }}>
          {/* For file_write: show syntax-highlighted content */}
          {fileWriteInfo ? (
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[10px]" style={{ color: 'var(--text3)' }}>
                <span className="px-1 py-0.5 rounded font-mono font-semibold uppercase tracking-wider"
                  style={{ backgroundColor: 'var(--bg4)', color: 'var(--accent)' }}>
                  {fileWriteInfo.lang || 'text'}
                </span>
                <span>{fileWriteInfo.content.split('\n').length} lines</span>
              </div>
              <div
                className="rounded overflow-hidden max-h-[400px] overflow-y-auto"
                style={{ backgroundColor: 'var(--bg4)', border: '1px solid var(--border)' }}
              >
                <pre
                  className="p-3 m-0 overflow-x-auto whitespace-pre-wrap leading-relaxed font-mono"
                  style={{ fontSize: '11px', lineHeight: 1.5, color: 'var(--text2)' }}
                  dangerouslySetInnerHTML={{ __html: highlightedContent }}
                />
              </div>
            </div>
          ) : (
            <>
              {/* Input section */}
              <div
                className="rounded p-2 mb-2 overflow-x-auto font-mono text-xs whitespace-pre-wrap break-all max-h-[200px] overflow-y-auto"
                style={{ backgroundColor: 'var(--bg4)', color: 'var(--text2)' }}
              >
                {formattedInput}
              </div>

              {/* Output or error section */}
              {(output || error) && (
                <div
                  className="rounded p-2 overflow-x-auto font-mono text-xs whitespace-pre-wrap break-all max-h-[300px] overflow-y-auto"
                  style={{
                    backgroundColor: error ? 'rgba(239,68,68,0.08)' : 'var(--bg4)',
                    color: error ? '#f87171' : 'var(--text2)',
                    border: error ? '1px solid rgba(239,68,68,0.2)' : 'none',
                  }}
                >
                  {(error || output || '').slice(0, 2000)}
                  {(error || output || '').length > 2000 ? '\n\n…' : ''}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function isCollapsed(name: string, status: string, expanded: boolean): boolean {
  if (status === 'running') return !expanded;
  return !expanded;
}
