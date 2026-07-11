/**
 * citationService.ts — Citations for Puter.js AI
 *
 * Puter.js equivalent of Anthropic's Citations feature.
 * Since Puter doesn't natively support citations, this is implemented via:
 * 1. Document context extraction (using fileExtractionService)
 * 2. System prompt injection telling the AI to cite sources
 * 3. Client-side parsing of <citation> XML tags from the AI response
 * 4. Building structured citation metadata for UI rendering
 *
 * Usage:
 *   const sources = await buildDocumentSources(attachments);
 *   const citationPrompt = buildCitationsSystemPrompt(sources);
 *   // Inject citationPrompt as a system message, then:
 *   const { citedBlocks, cleanText } = parseCitationsResponse(aiResponse, sources);
 */

import type { DocumentBlock, DocumentSource, Citation, CitedContentBlock, CitationType } from '@/types';
import { extractTextFromAny } from './fileExtractionService';

// ─── Types ───

export interface DocumentSourceEntry {
  /** Unique ID for this document source */
  id: string;
  /** Title of the document */
  title: string;
  /** Extracted text content */
  text: string;
  /** Original source type */
  sourceType: string;
  /** For PDFs: number of pages (if known) */
  pageCount?: number;
  /** For content blocks: split content into blocks */
  blocks?: string[];
  /** For display: filename or short label */
  label: string;
}

// ─── Constants ───

/** Maximum documents per request (Anthropic limit: no hard cap, but 20 is practical) */
export const MAX_DOCUMENTS = 20;

/** Maximum character length per document */
export const MAX_DOCUMENT_CHARS = 100000;

// ─── Document Context Building ───

/**
 * Build document source entries from file attachments.
 * Extracts text from each file and wraps it in a DocumentSourceEntry.
 * Used to build the context that gets injected into the AI's system prompt.
 *
 * This is the Puter.js equivalent of building document content blocks
 * for the Citations API. Since Puter doesn't support native document blocks,
 * we extract the text and inject it as structured context.
 */
export async function buildDocumentSources(
  attachments: Array<{ name: string; content: string; type: string }>,
): Promise<DocumentSourceEntry[]> {
  const sources: DocumentSourceEntry[] = [];

  for (let i = 0; i < attachments.length && i < MAX_DOCUMENTS; i++) {
    const att = attachments[i];
    const ext = att.name.split('.').pop()?.toLowerCase() || '';
    const mimeMap: Record<string, string> = {
      pdf: 'application/pdf',
      txt: 'text/plain',
      md: 'text/markdown',
      js: 'text/javascript',
      ts: 'text/typescript',
      py: 'text/x-python',
      html: 'text/html',
      css: 'text/css',
      json: 'application/json',
      xml: 'application/xml',
      csv: 'text/csv',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      zip: 'application/zip',
    };

    const mimeType = mimeMap[ext] || 'text/plain';
    let text = att.content;

    // If content is a data URL or needs extraction, use fileExtractionService
    if (att.content.startsWith('data:') || att.type === 'file') {
      try {
        const result = await extractTextFromAny(att.content, {
          filename: att.name,
          mimeType: mimeType,
        });
        text = result.text || `[Could not extract text from ${att.name}]`;
      } catch {
        text = `[Error extracting text from ${att.name}]`;
      }
    }

    // Truncate if too long
    if (text.length > MAX_DOCUMENT_CHARS) {
      text = text.slice(0, MAX_DOCUMENT_CHARS) +
        `\n\n...[Document truncated at ${(MAX_DOCUMENT_CHARS / 1000).toFixed(0)}KB]`;
    }

    const pageCount = mimeType === 'application/pdf' ? undefined : undefined;

    // For text documents, optionally split into blocks for block-level citation
    const blocks = text.length > 5000
      ? splitIntoBlocks(text, 2000)
      : undefined;

    sources.push({
      id: `doc_${i}`,
      title: att.name,
      text,
      sourceType: mimeType,
      pageCount,
      blocks,
      label: att.name,
    });
  }

  return sources;
}

/**
 * Build document source entries from raw text documents.
 * Useful for programmatic access (e.g., RAG results, database content).
 */
export function buildDocumentSourcesFromText(
  documents: Array<{ title: string; content: string; context?: string }>,
): DocumentSourceEntry[] {
  return documents.slice(0, MAX_DOCUMENTS).map((doc, i) => {
    const text = doc.content.length > MAX_DOCUMENT_CHARS
      ? doc.content.slice(0, MAX_DOCUMENT_CHARS) +
        `\n\n...[Document truncated]`
      : doc.content;

    return {
      id: `doc_${i}`,
      title: doc.title,
      text,
      sourceType: 'text/plain',
      blocks: text.length > 5000 ? splitIntoBlocks(text, 2000) : undefined,
      label: doc.title,
    };
  });
}

// ─── System Prompt Building ───

/**
 * Build a system prompt that instructs the AI to cite sources.
 * Injects document context and citation formatting instructions.
 * This is the Puter.js equivalent of the Citations API's built-in behavior.
 *
 * The prompt tells the AI:
 * 1. What documents are available
 * 2. To cite sources when referencing document content
 * 3. The exact XML format for citations (<citation> tags)
 * 4. How to format different citation types
 */
export function buildCitationsSystemPrompt(sources: DocumentSourceEntry[]): string {
  if (sources.length === 0) return '';

  const docList = sources.map((src, i) => {
    const typeLabel = src.sourceType === 'application/pdf' ? 'PDF' :
      src.sourceType.startsWith('image/') ? 'Image' :
      src.sourceType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ? 'DOCX' :
      'Document';
    const pageInfo = src.pageCount ? ` (${src.pageCount} pages)` : '';
    const blockInfo = src.blocks ? ` (${src.blocks.length} sections)` : '';
    return `[${i}] ${src.title} — ${typeLabel}${pageInfo}${blockInfo}`;
  }).join('\n');

  return [
    '=== CITATIONS SYSTEM ===',
    '',
    'You have access to the following documents that you can cite from:',
    '',
    docList,
    '',
    '=== CITATION RULES ===',
    '',
    'When you reference specific information from these documents, you MUST cite the source.',
    'Citations help the user verify where information comes from.',
    '',
    'HOW TO CITE:',
    'After any sentence or statement that uses information from a document,',
    'add a citation tag with the exact format:',
    '',
    '  <citation type="char_location" document="[N]" start="0" end="20">The exact text being cited</citation>',
    '',
    'Where:',
    '  - type: "char_location" for plain text/documents, "page_location" for PDFs, "content_block_location" for sectioned documents',
    '  - document: the document index [N] from the list above',
    '  - start/end: character indices (0-indexed, exclusive end) for char_location',
    '  - Or page numbers for page_location: page="1" end_page="2"',
    '  - Or block indices for content_block_location: block="0" end_block="1"',
    '  - The content between the tags should be the exact text you are citing',
    '',
    'EXAMPLES:',
    '',
    '  The sky is blue. <citation type="char_location" document="[0]" start="20" end="36">The sky is blue.</citation>',
    '',
    '  According to the PDF, water is essential. <citation type="page_location" document="[1]" page="5" end_page="6">Water is essential for life.</citation>',
    '',
    'IMPORTANT RULES:',
    '  - Cite EVERY factual claim that comes from a document',
    '  - The cited_text must be the EXACT text from the document (character-for-character accurate)',
    '  - If citing multiple documents, include separate citation tags',
    '  - If you summarize or paraphrase, still cite the source with the relevant text excerpt',
    '  - Do NOT cite information that is common knowledge or from your training data',
    '  - Multiple citations in one response are expected and encouraged',
    '',
    'Each document is listed below with its content. Read them carefully:',
    '',
    ...sources.map((src, i) => {
      const header = `--- DOCUMENT [${i}]: ${src.title} ---`;
      const content = src.blocks
        ? src.blocks.map((block, bi) => `[BLOCK ${bi}]:\n${block}`).join('\n\n')
        : src.text;
      return `\n${header}\n${content}\n--- END DOCUMENT [${i}] ---`;
    }),
    '',
    '=== END CITATIONS SYSTEM ===',
  ].join('\n');
}

/**
 * Build a simple citation prompt when no specific documents are provided
 * but citations are still enabled (the AI should cite from conversation context).
 */
export function buildDefaultCitationPrompt(): string {
  return [
    '=== CITATIONS ENABLED ===',
    '',
    'When you reference specific information from any provided documents or files,',
    'cite your sources using:',
    '',
    '  <citation type="char_location" document="[N]" start="0" end="20">exact cited text</citation>',
    '',
    'This helps the user verify your claims against the source material.',
    '=== END CITATIONS ===',
  ].join('\n');
}

// ─── Citation Parsing ───

/**
 * Parse an AI response string for <citation> XML tags and extract structured
 * citation metadata. Returns both the parsed citations and the clean text
 * with citations removed (for rendering).
 *
 * Puter.js equivalent of Anthropic's citation parsing in the response.
 * Anthropic returns citations as structured content blocks natively;
 * here we parse the XML format that the AI was instructed to use.
 */
export function parseCitationsResponse(
  response: string,
): { citedBlocks: CitedContentBlock[]; cleanText: string } {
  const blocks: CitedContentBlock[] = [];
  const citationRegex = /<citation\s+type="([^"]+)"(?:\s+document="\[?(\d+)\]?")?(?:\s+start="(\d+)")?(?:\s+end="(\d+)")?(?:\s+page="(\d+)")?(?:\s+end_page="(\d+)")?(?:\s+block="(\d+)")?(?:\s+end_block="(\d+)")?\s*>([\s\S]*?)<\/citation>/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let cleanChunks: string[] = [];

  while ((match = citationRegex.exec(response)) !== null) {
    // Text before this citation
    const textBefore = response.slice(lastIndex, match.index);
    if (textBefore) {
      cleanChunks.push(textBefore);
    }

    const citationType = match[1] as CitationType;
    const docIndex = parseInt(match[2] || '0', 10);
    const citedText = match[9]?.trim() || '';

    const citation: Citation = {
      type: citationType,
      cited_text: citedText,
      document_index: docIndex,
    };

    if (citationType === 'char_location') {
      citation.start_char_index = match[3] ? parseInt(match[3], 10) : undefined;
      citation.end_char_index = match[4] ? parseInt(match[4], 10) : undefined;
    } else if (citationType === 'page_location') {
      citation.start_page_number = match[5] ? parseInt(match[5], 10) : undefined;
      citation.end_page_number = match[6] ? parseInt(match[6], 10) : undefined;
    } else if (citationType === 'content_block_location') {
      citation.start_block_index = match[7] ? parseInt(match[7], 10) : undefined;
      citation.end_block_index = match[8] ? parseInt(match[8], 10) : undefined;
    }

    // Add the preceding text as a block (if any)
    if (textBefore) {
      blocks.push({ type: 'text', text: textBefore });
    }

    // Add the citation block
    blocks.push({
      type: 'text',
      text: citedText,
      citations: [citation],
    });

    lastIndex = citationRegex.lastIndex;
  }

  // Remaining text after last citation
  const remaining = response.slice(lastIndex);
  if (remaining) {
    blocks.push({ type: 'text', text: remaining });
    cleanChunks.push(remaining);
  }

  // If no citations found, return the original as a single block
  if (blocks.length === 0) {
    blocks.push({ type: 'text', text: response });
    cleanChunks.push(response);
  }

  // Strip any remaining malformed or unclosed citation tags from clean text.
  // This ensures that if the AI misformats a citation, the raw XML doesn't
  // leak into the user-facing response — the Puter.js equivalent of
  // Anthropic's guarantee that citations don't appear as raw text.
  const cleanText = cleanChunks.join('').replace(/<citation[\s\S]*?(?:<\/citation>|$)/gi, '');

  return {
    citedBlocks: blocks,
    cleanText,
  };
}

// ─── Simple Citation Extraction (URL + [Source: ...]) ───
// Complementary to the <citation> XML parsing above.
// This approach extracts citations from AI responses that use plain
// URLs or [Source: ...] patterns, without requiring structured XML tags.

export interface SimpleCitation {
  id: string;
  text: string;
  source: string;
  position: number;
}

/**
 * Extract simple citations from text by finding URLs and [Source: ...] patterns.
 * Works alongside the <citation> XML parsing — handles cases where the AI
 * naturally includes URLs or source references without structured tags.
 *
 * @param text - The AI response text
 * @returns Sorted array of extracted citations
 */
export function extractCitations(text: string): SimpleCitation[] {
  const citations: SimpleCitation[] = [];
  const seen = new Set<string>();

  // 1. Extract http/https URLs
  const urlPattern = /https?:\/\/[^\s)\]>"']+/g;
  const urls = text.match(urlPattern) || [];
  for (const url of urls) {
    const normalized = url.toLowerCase().replace(/[\/?#].*$/, '') + url.replace(/^https?:\/\/[^\/]+/, '');
    if (!seen.has(normalized)) {
      seen.add(normalized);
      citations.push({
        id: `citation-${citations.length}`,
        text: url,
        source: url,
        position: text.indexOf(url),
      });
    }
  }

  // 2. Extract [Source: ...] patterns
  const sourcePattern = /\[Source:\s*([^\]]+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = sourcePattern.exec(text)) !== null) {
    const sourceText = match[1].trim();
    const normalized = sourceText.toLowerCase();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      citations.push({
        id: `citation-${citations.length}`,
        text: sourceText,
        source: sourceText,
        position: match.index,
      });
    }
  }

  // Sort by position in the original text
  return citations.sort((a, b) => a.position - b.position);
}

/**
 * Format a response text with inline citation numbers and a bibliography.
 * Replaces source URLs and [Source: ...] patterns with inline [N] references,
 * then appends a "Sources" section at the end.
 *
 * @param text - The original AI response text
 * @param citations - Citations extracted via extractCitations()
 * @returns HTML-formatted text with inline citations and bibliography
 */
export function formatCitationsForDisplay(
  text: string,
  citations: SimpleCitation[],
): { html: string; citations: SimpleCitation[] } {
  if (citations.length === 0) {
    return { html: text, citations: [] };
  }

  let html = text;

  // Process citations in reverse order (to avoid offset issues from replacements)
  const sorted = [...citations].sort((a, b) => b.position - a.position);

  for (let idx = 0; idx < sorted.length; idx++) {
    const cite = sorted[idx];
    const num = citations.indexOf(cite) + 1; // Maintain original order numbering

    // Replace the source text with inline reference
    const sourceText = cite.source;
    if (html.includes(sourceText)) {
      html = html.replace(sourceText, `[${num}]`);
    }
  }

  // Build bibliography
  const bibliography = citations
    .map((c, idx) => `[${idx + 1}] ${c.source}`)
    .join('\n');

  return {
    html: `${html}\n\n## Sources\n${bibliography}`,
    citations,
  };
}

/**
 * Get a simple system prompt that instructs the AI to cite sources.
 * Lighter than buildCitationsSystemPrompt() — doesn't require document sources.
 * Just tells the AI to use [Source: ...] format for any external references.
 */
export function getCitationSystemPrompt(): string {
  return [
    '=== CITATION INSTRUCTIONS ===',
    '',
    'When referencing external sources or specific facts, include citations.',
    'Format: "[Source: url or name]"',
    '',
    'Example:',
    '  "According to research [Source: https://example.com], the sky is blue."',
    '  "As documented in the React docs [Source: react.dev], hooks manage state."',
    '',
    'Always cite when using external information.',
    '=== END CITATION INSTRUCTIONS ===',
  ].join('\n');
}

// ─── Helpers ───

/**
 * Split text into blocks of approximately equal size.
 * Used for content_block_location citations (custom content documents).
 * Tries to split on paragraph boundaries first.
 */
function splitIntoBlocks(text: string, targetBlockSize: number): string[] {
  // Try paragraph splits first
  const paragraphs = text.split(/\n\n+/);
  const blocks: string[] = [];
  let currentBlock = '';

  for (const para of paragraphs) {
    if (currentBlock.length + para.length > targetBlockSize && currentBlock.length > 0) {
      blocks.push(currentBlock.trim());
      currentBlock = para;
    } else {
      currentBlock += (currentBlock ? '\n\n' : '') + para;
    }
  }

  if (currentBlock.trim()) {
    blocks.push(currentBlock.trim());
  }

  // If no paragraph boundaries, fall back to character-based split
  if (blocks.length <= 1 && text.length > targetBlockSize) {
    blocks.length = 0;
    for (let i = 0; i < text.length; i += targetBlockSize) {
      blocks.push(text.slice(i, i + targetBlockSize));
    }
  }

  return blocks;
}
