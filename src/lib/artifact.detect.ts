/**
 * artifact.detect.ts — Detect renderable artifacts from AI response text.
 *
 * Parses the assistant message text and extracts fenced code blocks,
 * detecting type by language identifier. Also detects raw HTML/SVG strings.
 */

import type { ArtifactType, DetectedArtifact, Artifact, DiffArtifact, DiffHunk, DiffLine } from '@/types/artifact';
import { generateId } from '@/utils/helpers';

/** Languages that qualify as specific artifact types */
const LANGUAGE_TYPE_MAP: Record<string, ArtifactType> = {
  html: 'html',
  htm: 'html',
  jsx: 'react',
  tsx: 'react',
  svg: 'svg',
  md: 'markdown',
  markdown: 'markdown',
  json: 'json',
  csv: 'csv',
};

/**
 * Extract all artifacts from a message string.
 * Detects fenced code blocks by language, raw HTML, and inline SVG.
 */
/**
 * Extract all artifacts from a message string, including code diffs and <artifact> tags.
 */
export function detectArtifacts(
  messageContent: string,
  meta: { conversationId: string; messageId: string },
): Artifact[] {
  const artifacts: Artifact[] = [];
  const now = Date.now();

  // 0. Parse <artifact> tags first (explicit AI-driven artifact blocks)
  const artifactTagRegex = /<artifact\s+([^>]*)>([\s\S]*?)<\/artifact>/g;
  let atMatch;
  while ((atMatch = artifactTagRegex.exec(messageContent)) !== null) {
    const attrs = atMatch[1];
    const code = atMatch[2].trim();
    if (!code) continue;

    const filenameMatch = attrs.match(/filename\s*=\s*["']([^"']+)["']/);
    const typeMatch = attrs.match(/type\s*=\s*["']([^"']+)["']/);
    const filename = filenameMatch?.[1] || 'artifact.txt';
    const typeAttr = typeMatch?.[1] || '';

    const ext = filename.split('.').pop()?.toLowerCase() || '';
    const type = LANGUAGE_TYPE_MAP[ext] || 'code';

    artifacts.push({
      id: generateId(),
      type,
      title: filename,
      content: code,
      language: type === 'code' ? ext : undefined,
      createdAt: now,
      conversationId: meta.conversationId,
      messageId: meta.messageId,
    });
  }

  // 1. Parse fenced code blocks ```language ... ```
  const fencedRegex = /```(\w*)\s*\n?([\s\S]*?)```/g;
  let match;
  while ((match = fencedRegex.exec(messageContent)) !== null) {
    const header = match[1] || '';
    const language = header.split(/\s+/)[0].toLowerCase();
    const code = match[2].trim();
    if (!code) continue;

    // Skip if this code block is inside an <artifact> tag that was already parsed
    const type = LANGUAGE_TYPE_MAP[language] || 'code';
    const title = generateArtifactTitle(code, language, type);
    artifacts.push({
      id: generateId(),
      type,
      title,
      content: code,
      language: type === 'code' ? language : undefined,
      createdAt: now,
      conversationId: meta.conversationId,
      messageId: meta.messageId,
    });
  }

  // 2. Detect raw HTML string (no code fence)
  if (!artifacts.some(a => a.type === 'html')) {
    const trimmed = messageContent.trim();
    if (/^<(!DOCTYPE\s+html|html[\s>])/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) {
      const title = extractTitle(trimmed) || 'index.html';
      artifacts.push({
        id: generateId(),
        type: 'html',
        title,
        content: trimmed,
        createdAt: now,
        conversationId: meta.conversationId,
        messageId: meta.messageId,
      });
    }
  }

  return artifacts;
}

/**
 * Check if a message contains any renderable artifact.
 */
export function hasArtifact(messageContent: string): boolean {
  // Check for fenced code blocks with known renderable languages
  const fencedRegex = /```(\w*)\s*\n?([\s\S]*?)```/g;
  let match;
  while ((match = fencedRegex.exec(messageContent)) !== null) {
    const lang = match[1].split(/\s+/)[0].toLowerCase();
    if (LANGUAGE_TYPE_MAP[lang]) return true;
    if (match[2].trim().split('\n').length >= 20) return true;
  }

  // Check for raw HTML or SVG
  const trimmed = messageContent.trim();
  if (/^<(!DOCTYPE\s+html|html[\s>])/i.test(trimmed)) return true;
  if (/^<svg[\s>]/i.test(trimmed)) return true;

  return false;
}

/**
 * Strip artifact code blocks from message for clean text display.
 * Removes fenced code blocks, raw HTML, and inline SVG.
 */
// ─── Diff Block Parsing ───

/**
 * Parse Claude Code-style diff blocks from an AI response.
 *
 * Detects patterns like:
 *   • Edit src\path\File.tsx
 *   -   old code line
 *   +   new code line
 *
 * Returns an array of DiffArtifacts in order of appearance.
 */
export function parseDiffBlocks(content: string): DiffArtifact[] {
  const diffs: DiffArtifact[] = [];

  // Match: • Edit <filepath>
  // The bullet can be • or -
  const editHeaderRegex = /^[•\-]\s*Edit\s+(.+)$/gm;

  // We need to iterate over matches and collect the hunk lines after each header
  const lines = content.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const headerMatch = line.match(/^[•\-]\s*Edit\s+(.+)$/);

    if (headerMatch) {
      const filePath = headerMatch[1].trim();
      const hunks: DiffHunk[] = [];
      const currentHunk: DiffLine[] = [];
      let inHunk = false;
      i++;

      // Collect diff lines after the header
      while (i < lines.length) {
        const l = lines[i];

        // Check if this line is a diff line (-   , +   , or context /      )
        const removedMatch = l.match(/^\-\s{3}(.*)$/);
        const addedMatch = l.match(/^\+\s{3}(.*)$/);

        if (removedMatch) {
          inHunk = true;
          currentHunk.push({ type: 'removed', content: removedMatch[1] });
        } else if (addedMatch) {
          inHunk = true;
          currentHunk.push({ type: 'added', content: addedMatch[1] });
        } else if (inHunk && l.trim() === '') {
          // Empty line inside a diff — treat as context
          currentHunk.push({ type: 'context', content: '' });
        } else if (inHunk && !l.match(/^[•\-]\s*Edit\s+/)) {
          // Other text inside a diff — treat as context
          const trimmed = l.replace(/^\s{4}/, '');
          currentHunk.push({ type: 'context', content: trimmed });
        } else {
          // End of this diff block (next edit header or non-diff text)
          break;
        }

        i++;
      }

      // Flush current hunk
      if (currentHunk.length > 0) {
        hunks.push({ lines: [...currentHunk] });
      }

      if (filePath && hunks.length > 0) {
        diffs.push({ type: 'diff', filePath, hunks });
      }
    } else {
      i++;
    }
  }

  return diffs;
}

/**
 * Split an agent response into narrative + diff segments.
 * Returns an ordered array where diff blocks are replaced with DiffArtifacts
 * and everything between them is kept as text segments.
 */
export function segmentAgentResponse(content: string): Array<
  | { type: 'narrative'; content: string }
  | { type: 'diff'; diff: DiffArtifact }
> {
  const segments: Array<
    | { type: 'narrative'; content: string }
    | { type: 'diff'; diff: DiffArtifact }
  > = [];

  // Split on edit headers
  const editHeaderRegex = /^[•\-]\s*Edit\s+.+$/gm;
  const diffs = parseDiffBlocks(content);

  if (diffs.length === 0) {
    // No diffs found — whole content is narrative
    segments.push({ type: 'narrative', content: content.trim() });
    return segments;
  }

  // Walk through content and split around diff blocks
  const diffFilePaths = diffs.map(d => d.filePath);
  const lines = content.split('\n');
  let narrativeBuffer: string[] = [];
  let diffIdx = 0;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const headerMatch = line.match(/^[•\-]\s*Edit\s+(.+)$/);

    if (headerMatch && diffIdx < diffs.length) {
      // Flush narrative before this diff
      const narrative = narrativeBuffer.join('\n').trim();
      if (narrative) {
        segments.push({ type: 'narrative', content: narrative });
      }
      narrativeBuffer = [];

      segments.push({ type: 'diff', diff: diffs[diffIdx] });
      diffIdx++;

      // Skip past this diff block's lines
      const targetFile = headerMatch[1].trim();
      i++;
      while (i < lines.length) {
        const l = lines[i];
        const nextHeader = l.match(/^[•\-]\s*Edit\s+(.+)$/);
        if (nextHeader) break;
        const isDiffLine = /^[\+\-]\s{3}/.test(l);
        if (!isDiffLine && l.trim() !== '' && !l.startsWith('    ')) {
          // Check if this is really end of diff
          break;
        }
        i++;
      }
    } else {
      narrativeBuffer.push(line);
      i++;
    }
  }

  // Flush remaining narrative
  const remaining = narrativeBuffer.join('\n').trim();
  if (remaining) {
    segments.push({ type: 'narrative', content: remaining });
  }

  return segments;
}

export function stripArtifacts(messageContent: string): string {
  let cleaned = messageContent;

  // Remove fenced code blocks
  cleaned = cleaned.replace(/```\w*\s*\n?[\s\S]*?```/g, '').trim();

  // Remove raw HTML documents
  cleaned = cleaned.replace(/^<(!DOCTYPE\s+html|html[\s>])[\s\S]*?<\/html>/i, '').trim();

  // Remove inline SVG
  cleaned = cleaned.replace(/^<svg[\s>][\s\S]*?<\/svg>/g, '').trim();

  return cleaned;
}

/**
 * Extract a title from the first line of content or first code line.
 */
function extractTitle(content: string): string | null {
  const lines = content.split('\n').filter(l => l.trim());
  if (lines.length === 0) return null;

  // Try the first line
  const first = lines[0].trim();
  if (first.length > 0 && first.length < 60) {
    // Check if it looks like a heading or comment
    if (first.startsWith('#') || first.startsWith('//') || first.startsWith('<!--')) {
      const clean = first.replace(/^[#\s/<!-]+/, '').replace(/[->]+$/, '').trim();
      if (clean.length > 0) return clean;
    }
  }

  return null;
}

/**
 * Generate a human-readable title for an artifact from its content and type.
 */
function generateArtifactTitle(code: string, language: string, type: ArtifactType): string {
  // Try first meaningful line
  const lines = code.split('\n').filter(l => l.trim());
  for (const line of lines.slice(0, 5)) {
    const trimmed = line.trim();
    // Skip comments, imports, HTML tags, etc.
    if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('<!--')) {
      const clean = trimmed.replace(/^[#\s/<!-]+/, '').replace(/[->]+$/, '').trim();
      if (clean.length > 3 && clean.length < 60) return clean;
    }
    // For React: look for component name
    const funcMatch = trimmed.match(/export\s+(default\s+)?function\s+(\w+)/);
    if (funcMatch) return funcMatch[2] + (language === 'tsx' ? '.tsx' : '.jsx');
    const compMatch = trimmed.match(/const\s+(\w+)\s*=\s*\(/);
    if (compMatch) return compMatch[1] + '.tsx';
  }

  // Fallback: use type-based naming
  const extMap: Record<string, string> = {
    html: 'index.html',
    react: 'component.tsx',
    markdown: 'document.md',
    svg: 'graphic.svg',
    code: 'script.' + (language || 'txt'),
    json: 'data.json',
    csv: 'data.csv',
  };
  return extMap[type] || `artifact.${language || 'txt'}`;
}
