import { useMemo } from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';

interface CodeRendererProps {
  content: string;
  language?: string;
}

export function CodeRenderer({ content, language }: CodeRendererProps) {
  const lines = useMemo(() => content.split('\n'), [content]);
  const langLabel = language || 'text';

  // Custom style overrides for oneDark to match the app theme
  const customStyle = useMemo(() => ({
    ...oneDark,
    'pre[class*="language-"]': {
      ...oneDark['pre[class*="language-"]'],
      background: '#0d0d0d',
      margin: 0,
      padding: '12px 0',
      borderRadius: 0,
    },
    'code[class*="language-"]': {
      ...oneDark['code[class*="language-"]'],
      background: '#0d0d0d',
      fontSize: '12px',
      lineHeight: 1.6,
      fontFamily: "'SF Mono', 'Cascadia Code', 'JetBrains Mono', monospace",
    },
  }), []);

  return (
    <div className="h-full flex flex-col bg-[#0d0d0d]">
      {/* Language badge */}
      <div className="flex items-center justify-between px-4 py-1.5 bg-bg-3 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-2">
          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold uppercase tracking-wider bg-accent/10 text-accent">
            {langLabel}
          </span>
          <span className="text-[10px] text-text3">
            {lines.length} {lines.length === 1 ? 'line' : 'lines'}
          </span>
        </div>
      </div>

      {/* Syntax-highlighted code with line numbers */}
      <div className="flex-1 overflow-auto">
        <SyntaxHighlighter
          language={langLabel === 'text' ? undefined : langLabel}
          style={customStyle}
          showLineNumbers
          wrapLines={false}
          lineNumberStyle={{
            minWidth: '3rem',
            paddingRight: '1rem',
            textAlign: 'right' as const,
            color: 'rgba(255,255,255,0.12)',
            fontSize: '10px',
            userSelect: 'none' as const,
            borderRight: '1px solid rgba(255,255,255,0.06)',
            marginRight: '1rem',
          }}
          customStyle={{
            margin: 0,
            padding: '12px 0',
            background: '#0d0d0d',
            height: '100%',
          }}
          codeTagProps={{
            style: {
              fontFamily: "'SF Mono', 'Cascadia Code', 'JetBrains Mono', monospace",
              fontSize: '12px',
              lineHeight: 1.6,
            },
          }}
        >
          {content}
        </SyntaxHighlighter>
      </div>
    </div>
  );
}
