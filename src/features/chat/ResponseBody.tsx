import { useMemo, useEffect, useRef } from 'react';
import { marked } from 'marked';
import hljs from 'highlight.js';
import { guessFilenameFromCode, getFileTypeLabel, getFileTypeColor } from '@/utils/helpers';

interface ResponseBodyProps {
  content: string;
  isStreaming?: boolean;
  /** Citation blocks parsed from the AI response (for inline citation rendering) */
  citedBlocks?: Array<{ type: 'text'; text: string; citations?: Array<{ type: string; cited_text: string; document_index: number }> }>;
  /** Document sources for citation reference labels */
  documentSources?: Array<{ id: string; title: string; label: string }>;
}

/**
 * Renders the actual response body below the thinking block.
 * Full markdown rendering with:
 * - Bold section headers in amber/yellow
 * - Inline code chips with dark background
 * - Code blocks with syntax highlighting
 * - Blockquotes, lists, etc.
 * - Citation indicators when citedBlocks are provided
 */
export function ResponseBody({ content, isStreaming, citedBlocks, documentSources }: ResponseBodyProps) {
  const html = useMemo(() => {
    // If we have citation blocks, render them with citation indicators
    if (citedBlocks && citedBlocks.length > 0) {
      return renderCitedBlocksToHtml(citedBlocks, documentSources);
    }
    return renderMarkdown(content);
  }, [content, citedBlocks, documentSources]);
  const containerRef = useRef<HTMLDivElement>(null);

  // Delegate copy-code-btn clicks to this container (not inline onclick handlers)
  // This survives React re-renders since the handler is on the container, not on inner HTML
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleClick = (e: MouseEvent) => {
      const btn = (e.target as HTMLElement).closest('.copy-code-btn');
      if (!btn || !(btn instanceof HTMLElement)) return;

      const pre = btn.closest('pre');
      if (!pre) return;

      const code = pre.querySelector('code');
      if (!code) return;

      const text = code.textContent || '';

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
          const originalText = btn.textContent || 'Copy';
          btn.textContent = 'Copied!';
          btn.style.color = 'var(--accent)';
          setTimeout(() => {
            btn.textContent = originalText.includes('Copy') ? 'Copy' : originalText;
            btn.style.color = '';
          }, 2000);
        }).catch(() => {
          // Fallback
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          btn.textContent = 'Copied!';
          setTimeout(() => { btn.textContent = 'Copy'; }, 2000);
        });
      } else {
        // Fallback for older browsers
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = 'Copy'; }, 2000);
      }
    };

    container.addEventListener('click', handleClick);
    return () => container.removeEventListener('click', handleClick);
  }, []);

  if (!content) return null;

  return (
    <div className="pt-2">
      <div
        ref={containerRef}
        className="msg-text text-sm leading-relaxed"
        style={{ color: 'var(--text)' }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {isStreaming && (
        <span className="inline-flex items-center ml-0.5">
          <span
            className="w-[2px] h-[16px] animate-pulse inline-block"
            style={{ backgroundColor: 'var(--accent)' }}
          />
        </span>
      )}
    </div>
  );
}

// ─── Compact Code Card for Long Code Blocks ───

/**
 * Generates HTML for a compact card that replaces a long inline code block.
 * Shows filename, language badge, line count, and action buttons.
 * Clicking the card opens the code in the artifact panel.
 */
function buildCompactCodeCard(code: string, language: string, filename: string, lines: number): string {
  const ext = filename.split('.').pop()?.toLowerCase() || '?';
  const langLabel = language || ext || 'code';
  const extLabel = getFileTypeLabel ? getFileTypeLabel(filename) : langLabel.toUpperCase();
  const color = getFileTypeColor ? getFileTypeColor(langLabel) : '#6b6b6b';
  const encodedCode = encodeURIComponent(code);
  const encodedFilename = encodeURIComponent(filename);

  return (
    `<div class="compact-code-card" style="margin:8px 0;border-radius:10px;border:1px solid var(--border);overflow:hidden;cursor:pointer;transition:all 0.15s ease;background:var(--bg2)" ` +
    `data-filename="${escapeHtml(filename)}" data-code-encoded="${encodedCode}" data-language="${escapeHtml(language)}" ` +
    `onclick="(function(el){var filename=el.getAttribute('data-filename');var code=decodeURIComponent(el.getAttribute('data-code-encoded'));var lang=el.getAttribute('data-language')||'';window.dispatchEvent(new CustomEvent('retrai-show-artifact-panel',{detail:{artifact:{id:'codecard-'+Date.now(),filename:filename,language:lang,code:code,createdAt:Date.now(),type:'code'}}}))})(this)">` +
    /* Header bar */
    `<div style="display:flex;align-items:center;gap:10px;padding:10px 12px">` +
    /* File extension icon */
    `<div style="width:32px;height:32px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;font-family:monospace;flex-shrink:0;background:${color}18;color:${color}">${escapeHtml(ext.slice(0, 2))}</div>` +
    /* Filename + metadata */
    `<div style="flex:1;min-width:0">` +
    `<div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(filename)}</div>` +
    `<div style="display:flex;align-items:center;gap:6px;margin-top:2px">` +
    `<span style="font-size:10px;font-weight:600;padding:1px 6px;border-radius:3px;background:${color}15;color:${color}">${escapeHtml(langLabel.toUpperCase())}</span>` +
    `<span style="font-size:11px;color:var(--text3)">· ${lines} ${lines === 1 ? 'line' : 'lines'}</span>` +
    `</div></div>` +
    /* Action buttons */
    `<div style="display:flex;align-items:center;gap:2px;flex-shrink:0">` +
    /* Download button */
    `<button onclick="(function(e){e.stopPropagation();var el=e.currentTarget.closest('.compact-code-card');var filename=el.getAttribute('data-filename');var code=decodeURIComponent(el.getAttribute('data-code-encoded'));var blob=new Blob([code],{type:'text/plain'});var url=URL.createObjectURL(blob);var a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url)})(event)" ` +
    `style="width:28px;height:28px;border-radius:6px;display:flex;align-items:center;justify-content:center;border:none;background:transparent;color:var(--text3);cursor:pointer;transition:all 0.15s" ` +
    `onmouseenter="this.style.background='var(--bg4)'" onmouseleave="this.style.background='transparent'" title="Download">` +
    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3"/></svg>` +
    `</button>` +
    /* Open in panel chevron */
    `<div style="width:20px;display:flex;align-items:center;justify-content:center;color:var(--text3);opacity:0.4;font-size:13px">→</div>` +
    `</div></div></div>`
  );
}

/** Languages that are commands/terminal output — never compact these into cards */
const COMMAND_LANGUAGES = new Set(['bash', 'sh', 'shell', 'zsh', 'powershell', 'ps', 'cmd', 'terminal', 'console', 'batch']);

/** Check if a code block is a command/terminal block that should stay inline */
function isCommandBlock(language?: string): boolean {
  return !!language && COMMAND_LANGUAGES.has(language.toLowerCase());
}

/** Escape HTML special characters */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMarkdown(text: string): string {
  // Try marked first
  try {
    const raw = marked.parse(text, { breaks: true, gfm: true }) as string;
    return enhanceMarkedHtml(raw);
  } catch {
    // Fallback
  }

  // Manual markdown rendering
  let html = text;      // Code blocks (```lang ... ```) — command blocks stay inline, everything else becomes a compact card
  html = html.replace(
    /```(\w*)\s*\n?([\s\S]*?)```/g,
    (_match, lang, code) => {
      const trimmed = code.trim();
      if (!trimmed) return '';

      // Command blocks: render as inline syntax-highlighted pre block. Everything else gets a compact card.
      if (isCommandBlock(lang)) {
        let highlighted = escapeHtml(trimmed);
        try {
          if (lang && hljs.getLanguage(lang)) {
            highlighted = hljs.highlight(trimmed, { language: lang }).value;
          }
        } catch {}
        const langLabel = lang || 'code';
        return (
          `<pre><div class="pre-header" style="background:var(--bg4);border-bottom:1px solid var(--border);padding:4px 8px;display:flex;align-items:center;gap:8px">` +
          `<span style="font-size:10px;color:var(--text3);font-weight:600;text-transform:uppercase">${escapeHtml(langLabel)}</span>` +
          `<span class="pre-header-actions" style="margin-left:auto">` +
          `<button class="copy-code-btn" onclick="(function(el){var code=el.closest('pre').querySelector('code').textContent;navigator.clipboard.writeText(code).catch(function(){var ta=document.createElement('textarea');ta.value=code;document.body.appendChild(ta);ta.select();document.execCommand('copy');document.body.removeChild(ta)});el.textContent='Copied!';setTimeout(function(){el.textContent='Copy'},2000)})(this)" ` +
          `style="font-size:10px;color:var(--text3);background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:4px">Copy</button></span></div>` +
          `<code class="hljs" style="padding:12px;display:block;overflow-x:auto;font-size:12px;line-height:1.5">${highlighted}</code></pre>`
        );
      }

      // All other code blocks: show compact card
      const filename = guessFilenameFromCode(trimmed, lang);
      const lines = trimmed.split('\n').length;
      return buildCompactCodeCard(trimmed, lang, filename, lines);
    },
  );

  // Inline code
  html = html.replace(
    /`([^`]+)`/g,
    '<code style="background:var(--bg4);color:var(--text);padding:1px 6px;border-radius:4px;font-size:12px;font-family:monospace">$1</code>',
  );

  // Bold
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong style="font-weight:700">$1</strong>');

  // Italic
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

  // Links
  html = html.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener" style="color:var(--accent);text-decoration:underline">$1</a>',
  );

  // Headers (h1, h2, h3)
  html = html.replace(/^### (.+)$/gm, '<h3 style="font-size:15px;font-weight:600;margin:12px 0 6px">$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2 style="font-size:17px;font-weight:700;margin:16px 0 8px;color:rgb(251,191,36)">$1</h2>');
  html = html.replace(/^# (.+)$/gm, '<h1 style="font-size:19px;font-weight:700;margin:16px 0 8px;color:rgb(251,191,36)">$1</h1>');

  // Unordered lists
  html = html.replace(/^- (.+)$/gm, '<li style="margin:2px 0">$1</li>');
  html = html.replace(/((?:<li.*<\/li>\n?)+)/g, '<ul style="padding-left:20px;margin:6px 0">$1</ul>');

  // Ordered lists
  html = html.replace(/^\d+\. (.+)$/gm, '<li style="margin:2px 0">$1</li>');
  html = html.replace(/((?:<li.*<\/li>\n?)+)/g, (match) =>
    match.startsWith('<ul') ? match : '<ol style="padding-left:20px;margin:6px 0">' + match + '</ol>',
  );

  // Blockquotes
  html = html.replace(
    /^> (.+)$/gm,
    '<blockquote style="border-left:3px solid var(--border2);padding:4px 12px;margin:8px 0;color:var(--text3);font-style:italic">$1</blockquote>',
  );

  // Horizontal rule
  html = html.replace(/^---$/gm, '<hr style="border:none;border-top:1px solid var(--border);margin:12px 0">');

  // Paragraph wrapping
  const parts = html.split(/\n\n+/);
  html = parts
    .map((part) => {
      part = part.trim();
      if (!part) return '';
      if (
        part.startsWith('<pre') ||
        part.startsWith('<h1') ||
        part.startsWith('<h2') ||
        part.startsWith('<h3') ||
        part.startsWith('<ul') ||
        part.startsWith('<ol') ||
        part.startsWith('<blockquote') ||
        part.startsWith('<hr')
      )
        return part;
      part = part.replace(/\n/g, '<br>');
      return `<p style="margin:6px 0">${part}</p>`;
    })
    .join('\n');

  return html;
}

/**
 * Render citation blocks with inline citation indicators.
 * When a text block has citations, we add a superscript-style reference
 * that shows the document source on hover.
 * This is the Puter.js equivalent of Anthropic's interleaved citation blocks in responses.
 */
function renderCitedBlocksToHtml(
  blocks: Array<{ type: 'text'; text: string; citations?: Array<{ type: string; cited_text: string; document_index: number }> }>,
  documentSources?: Array<{ id: string; title: string; label: string }>,
): string {
  return blocks.map((block) => {
    if (block.citations && block.citations.length > 0) {
      // This block has supporting citations — render with citation indicators
      const citedText = escapeHtml(block.text);
      const refs = block.citations.map((cit, i) => {
        const source = documentSources?.[cit.document_index];
        const label = source?.title || `Doc ${cit.document_index + 1}`;
        const typeLabel = cit.type === 'page_location' ? 'page' :
          cit.type === 'content_block_location' ? 'section' : 'text';
        return `<sup class="citation-sup" title="Source: ${escapeHtml(label)} (${typeLabel})" style="color:var(--accent);cursor:help;font-size:10px;font-weight:600;text-decoration:none;user-select:none">[${cit.document_index + 1}]</sup>`;
      });
      // Render the cited text with markdown (inline elements only)
      const renderedText = renderInlineMarkdown(citedText);
      return `<span class="citation-block" style="border-bottom:1px dashed var(--accent);background:rgba(var(--accent-rgb),0.04);border-radius:2px;padding:0 1px">${renderedText}${refs.join('')}</span>`;
    }
    // Normal text block — render as markdown
    return renderMarkdown(block.text);
  }).join('');
}

/**
 * Render inline markdown elements (bold, italic, code, links) without block-level wrapping.
 * Used for citation text that should flow inline.
 */
function renderInlineMarkdown(text: string): string {
  let html = text;

  // Inline code
  html = html.replace(
    /`([^`]+)`/g,
    '<code style="background:var(--bg4);color:var(--text);padding:1px 6px;border-radius:4px;font-size:12px;font-family:monospace">$1</code>',
  );

  // Bold
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong style="font-weight:700">$1</strong>');

  // Italic
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

  // Links
  html = html.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener" style="color:var(--accent);text-decoration:underline">$1</a>',
  );

  return html;
}

/**
 * Post-process marked's HTML output to add our custom styling.
 */
function enhanceMarkedHtml(html: string): string {
  // Add copy buttons to code blocks — command blocks stay inline, everything else becomes a compact card
  let enhanced = html.replace(
    /<pre><code class="language-(\w*)">([\s\S]*?)<\/code><\/pre>/g,
    (_match, lang, codeContent) => {
      const langLabel = lang || 'code';
      const escapedLabel = escapeHtml(langLabel);
      const decoded = codeContent
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"');

      // Command blocks: render as inline syntax-highlighted pre block. Everything else gets a compact card.
      if (isCommandBlock(lang)) {
        let highlighted = codeContent;
        try {
          if (lang && hljs.getLanguage(lang)) highlighted = hljs.highlight(decoded, { language: lang }).value;
        } catch {}
        return (
          `<pre style="background:var(--bg4);border:1px solid var(--border);border-radius:8px;overflow:hidden;margin:8px 0">` +
          `<div class="pre-header" style="background:var(--bg3);border-bottom:1px solid var(--border);padding:6px 10px;display:flex;align-items:center;gap:8px">` +
          `<span style="font-size:10px;color:var(--text3);font-weight:600;text-transform:uppercase">${escapedLabel}</span>` +
          `<span class="pre-header-actions" style="margin-left:auto">` +
          `<button class="copy-code-btn" onclick="(function(el){var code=el.closest('pre').querySelector('code').textContent;navigator.clipboard.writeText(code).catch(function(){var ta=document.createElement('textarea');ta.value=code;document.body.appendChild(ta);ta.select();document.execCommand('copy');document.body.removeChild(ta)});el.textContent='Copied!';setTimeout(function(){el.textContent='Copy'},2000)})(this)" ` +
          `style="font-size:10px;color:var(--text3);background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:4px">` +
          `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 16H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2m-6 12h8a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2z"/></svg>` +
          `Copy</button></span></div>` +
          `<code class="hljs" style="padding:12px;display:block;overflow-x:auto;font-size:12px;line-height:1.5;color:var(--text2)">${highlighted}</code></pre>`
        );
      }

      // All other code blocks: show compact card
      const filename = guessFilenameFromCode(decoded, lang);
      const lines = decoded.split('\n').length;
      return buildCompactCodeCard(decoded, lang, filename, lines);
    },
  );

  // Style inline code
  enhanced = enhanced.replace(
    /<code>([^<]+)<\/code>/g,
    '<code style="background:var(--bg4);color:var(--text);padding:1px 6px;border-radius:4px;font-size:12px;font-family:monospace">$1</code>',
  );

  // Add error handlers to all images — broken images show a placeholder instead of a broken icon
  enhanced = enhanced.replace(
    /<img\s([^>]*)src="([^"]+)"([^>]*)\/?>/g,
    (match, before, src, after) => {
      const style = 'max-width:100%;border-radius:8px;margin:8px 0';
      const onerror = "this.onerror=null;this.style.display='none';this.nextElementSibling.style.display='block'";
      return (
        `<div style="position:relative;display:inline-block">` +
        `<img ${before}src="${src}"${after} style="${style}" onerror="${onerror}" loading="lazy" />` +
        `<div style="display:none;padding:16px;border-radius:8px;background:var(--bg4);border:1px solid var(--border);text-align:center;color:var(--text3);font-size:13px">` +
        `Image failed to load` +
        `</div></div>`
      );
    },
  );

  return enhanced;
}
