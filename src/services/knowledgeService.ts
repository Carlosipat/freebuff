/**
 * knowledgeService.ts — Project Knowledge Base Service
 *
 * Manages document upload, text extraction, storage, and search
 * for project knowledge bases. Documents (PDF, DOCX, TXT, MD) are uploaded
 * to Puter FS, their text is extracted via fileExtractionService,
 * and content is indexed in Puter KV for fast retrieval.
 *
 * The project chat then loads relevant knowledge to inject as AI context.
 */

import { kvGet, kvSet, kvDel, fsWriteUserFile, fsRead } from './storageService';
import { Keys } from './keys';
import { getUid } from './authService';
import type { KnowledgeDocument } from '@/types';
import { generateId } from '@/utils/helpers';

function uid(): string {
  return getUid() || 'guest';
}

/** KV key for the knowledge base index of a project */
function knowledgeIndexKey(projectId: string): string {
  return `retrai:${uid()}:knowledge:${projectId}:index`;
}

/** KV key for a specific document's content */
function knowledgeDocKey(projectId: string, docId: string): string {
  return `retrai:${uid()}:knowledge:${projectId}:doc:${docId}`;
}

/** Maximum characters of content to store per document (~100KB) */
const MAX_DOC_CHARS = 100_000;

/**
 * Upload a document, extract its text, and add it to the project's knowledge base.
 * Supports PDF, DOCX, TXT, MD, and other text-based file types.
 */
export async function addKnowledgeDocument(
  projectId: string,
  file: { name: string; content: string | Blob | ArrayBuffer },
): Promise<KnowledgeDocument> {
  const docId = generateId();
  const filename = file.name;
  const ext = filename.split('.').pop()?.toLowerCase() || 'txt';
  const now = Date.now();

  // Write the original file to Puter FS
  const fsPath = `projects/${projectId}/knowledge/${docId}/${filename}`;
  await fsWriteUserFile(uid(), fsPath, file.content);

  // Extract text content
  let extractedText = '';
  let fileSize = 0;

  try {
    if (typeof file.content === 'string') {
      fileSize = file.content.length;
      // For plain text files, use content directly
      if (['txt', 'md', 'text', 'markdown', 'json', 'csv', 'xml', 'yaml', 'yml', 'html', 'htm', 'css', 'js', 'ts', 'py'].includes(ext)) {
        extractedText = file.content;
      } else {
        // For other string content, treat as plain text
        extractedText = file.content;
      }
    } else {
      // For Blob/ArrayBuffer, use fileExtractionService
      fileSize = file.content instanceof Blob ? file.content.size : file.content.byteLength;
      const { extractTextFromAny } = await import('./fileExtractionService');
      const result = await extractTextFromAny(file.content, { filename });
      extractedText = result.text || '';
    }
  } catch (err) {
    console.warn('[knowledgeService] Text extraction failed for', filename, err);
    // Fallback: if extraction fails, try reading as text
    if (typeof file.content === 'string') {
      extractedText = file.content;
    } else {
      try {
        const blob = file.content instanceof Blob ? file.content : new Blob([file.content]);
        extractedText = await blob.text();
      } catch {
        extractedText = `[Unable to extract text from ${filename}]`;
      }
    }
  }

  // Truncate if too long
  const content = extractedText.slice(0, MAX_DOC_CHARS);
  const summary = content.length > 500 ? content.slice(0, 500) + '...' : content;

  const doc: KnowledgeDocument = {
    id: docId,
    projectId,
    filename,
    content,
    fileType: ext,
    fileSize,
    addedAt: now,
    summary: content.length > 500 ? content.slice(0, 300) + '...' : content,
  };

  // Store document content in KV (with truncation)
  await kvSet(knowledgeDocKey(projectId, docId), doc);

  // Update the project's knowledge index
  const index = await getKnowledgeDocuments(projectId);
  index.unshift({
    id: docId,
    projectId,
    filename,
    content: '', // Don't store full content in index
    fileType: ext,
    fileSize,
    addedAt: now,
    summary: doc.summary,
  });
  await kvSet(knowledgeIndexKey(projectId), index);

  return doc;
}

/**
 * List all knowledge documents for a project (metadata only, no full content).
 */
export async function getKnowledgeDocuments(projectId: string): Promise<KnowledgeDocument[]> {
  try {
    const index = await kvGet(knowledgeIndexKey(projectId));
    return Array.isArray(index) ? index : [];
  } catch {
    return [];
  }
}

/**
 * Load the full content of a specific knowledge document.
 */
export async function getKnowledgeDocument(
  projectId: string,
  docId: string,
): Promise<KnowledgeDocument | null> {
  try {
    return await kvGet(knowledgeDocKey(projectId, docId));
  } catch {
    return null;
  }
}

/**
 * Delete a knowledge document from the project.
 */
export async function deleteKnowledgeDocument(
  projectId: string,
  docId: string,
): Promise<void> {
  // Remove from KV
  await kvDel(knowledgeDocKey(projectId, docId)).catch(() => {});

  // Update index
  const index = await getKnowledgeDocuments(projectId);
  const filtered = index.filter((d) => d.id !== docId);
  await kvSet(knowledgeIndexKey(projectId), filtered);
}

/**
 * Search knowledge documents by keyword in their content.
 * Returns matching documents with highlighted snippets.
 */
export async function searchKnowledgeDocuments(
  projectId: string,
  query: string,
): Promise<Array<KnowledgeDocument & { relevance: number }>> {
  if (!query.trim()) return [];

  const docs = await getKnowledgeDocuments(projectId);
  const lowerQuery = query.toLowerCase();
  const queryWords = lowerQuery.split(/\s+/).filter(Boolean);

  const results: Array<KnowledgeDocument & { relevance: number }> = [];

  for (const doc of docs) {
    // Load full content for searching
    const fullDoc = await getKnowledgeDocument(projectId, doc.id);
    if (!fullDoc) continue;

    const content = fullDoc.content.toLowerCase();
    const filename = doc.filename.toLowerCase();

    // Calculate relevance score
    let score = 0;
    const matchedWords: string[] = [];

    for (const word of queryWords) {
      if (word.length < 2) continue;
      // Check in filename (high weight)
      if (filename.includes(word)) {
        score += 5;
        matchedWords.push(word);
      }
      // Check in content
      const count = (content.match(new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
      if (count > 0) {
        score += count;
        matchedWords.push(word);
      }
    }

    if (score > 0 && matchedWords.length > 0) {
      results.push({
        ...doc,
        content: fullDoc.content.slice(0, MAX_DOC_CHARS),
        relevance: score,
      });
    }
  }

  // Sort by relevance (highest first)
  results.sort((a, b) => b.relevance - a.relevance);
  return results;
}

/**
 * Get relevant context snippets from the knowledge base for a query.
 * Used to inject into the AI's system prompt during project chats.
 * Returns a formatted string with the most relevant document excerpts.
 */
export async function getRelevantContext(
  projectId: string,
  query: string,
  maxChars: number = 8000,
): Promise<string> {
  if (!query.trim()) return '';

  const results = await searchKnowledgeDocuments(projectId, query);

  if (results.length === 0) return '';

  const parts: string[] = [];
  let totalChars = 0;

  parts.push('=== PROJECT KNOWLEDGE BASE (relevant excerpts) ===');
  parts.push('');
  totalChars += parts[0].length + 1;

  for (const doc of results.slice(0, 5)) {
    if (totalChars >= maxChars) break;

    const header = `📄 From "${doc.filename}":`;
    parts.push(header);
    totalChars += header.length + 1;

    // Extract relevant snippets around matching terms
    const content = doc.content;
    const lowerContent = content.toLowerCase();
    const queryWords = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);

    // Find the first occurrence of any query word and grab surrounding context
    let snippetStart = 0;
    for (const word of queryWords) {
      const idx = lowerContent.indexOf(word);
      if (idx >= 0) {
        snippetStart = Math.max(0, idx - 100);
        break;
      }
    }

    const snippet = content.slice(snippetStart, snippetStart + 1500);
    const remaining = maxChars - totalChars;
    const truncatedSnippet = snippet.length > remaining ? snippet.slice(0, remaining) + '...' : snippet;
    parts.push(truncatedSnippet);
    totalChars += truncatedSnippet.length + 1;
    parts.push('');
    totalChars += 1;
  }

  if (totalChars >= maxChars) {
    parts.push('[Content truncated — knowledge base is too large to include in full]');
  }

  return parts.join('\n');
}

/**
 * Build a system prompt snippet listing all available knowledge documents.
 * Used when the full context doesn't need to be injected.
 */
export async function getKnowledgeSummary(projectId: string): Promise<string> {
  const docs = await getKnowledgeDocuments(projectId);
  if (docs.length === 0) return '';

  const lines: string[] = [
    `This project has ${docs.length} knowledge base document${docs.length > 1 ? 's' : ''}:`,
    '',
  ];

  for (const doc of docs.slice(0, 20)) {
    const sizeLabel = doc.fileSize > 1024
      ? `${(doc.fileSize / 1024).toFixed(1)} KB`
      : `${doc.fileSize} B`;
    lines.push(`- ${doc.filename} (${sizeLabel}, .${doc.fileType})`);
  }

  if (docs.length > 20) {
    lines.push(`... and ${docs.length - 20} more`);
  }

  lines.push('');
  lines.push('The content of these documents is available to you. When the user asks a question, search the knowledge base to find relevant information.');

  return lines.join('\n');
}

/**
 * Delete all knowledge documents for a project (used when deleting a project).
 */
export async function deleteAllKnowledgeDocuments(projectId: string): Promise<void> {
  const docs = await getKnowledgeDocuments(projectId);
  for (const doc of docs) {
    await kvDel(knowledgeDocKey(projectId, doc.id)).catch(() => {});
  }
  await kvDel(knowledgeIndexKey(projectId)).catch(() => {});
}
