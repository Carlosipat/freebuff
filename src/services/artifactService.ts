/**
 * artifactService.ts — Code block detection and artifact persistence
 *
 * Flow:
 * 1. Detect code blocks in AI responses
 * 2. Extract meaningful names from response context (headings, titles)
 * 3. Save each unique code block as a file in Puter FS
 * 4. Store metadata in Puter KV
 */

import { kvGet, kvSet, kvDel, fsReadText, fsMkdir, fsDelete, fsWriteUserFile, fsReadTextUserFile, fsDeleteUserFile, userFsPath, fsExists } from './storageService';
import { Keys } from './keys';
import type { Artifact, ArtifactIndexEntry, CodeBlock } from '@/types';
import { generateId, guessFilenameFromCode } from '@/utils/helpers';

/**
 * Split the full response text into sections before each code block
 * to extract context (headings, titles) for meaningful artifact naming.
 */
function getContextBeforeCodeBlock(fullText: string, codeBlockIndex: number): string {
  const codeBlockRegex = /```(\w*)\s*\n?([\s\S]*?)```/g;
  const blocks: { index: number; length: number }[] = [];
  let match;
  while ((match = codeBlockRegex.exec(fullText)) !== null) {
    blocks.push({ index: match.index, length: match[0].length });
  }
  if (codeBlockIndex < blocks.length) {
    const blockStart = blocks[codeBlockIndex].index;
    const textBefore = fullText.substring(0, blockStart).trim();
    // Get the last few meaningful lines before the code block
    const lines = textBefore.split('\n').filter(l => l.trim());
    const lastLines = lines.slice(-5).join('\n');
    return lastLines;
  }
  return '';
}

/**
 * Extract a meaningful artifact name from the AI response context.
 * Prefers headings/titles over generic filenames.
 */
function extractArtifactName(code: string, language: string, fullResponse: string, blockIndex: number): string {
  const context = getContextBeforeCodeBlock(fullResponse, blockIndex);

  // Try context-based naming first (headings before code block)
  if (context) {
    // Find headings (#, ##, ###) or bold titles
    const headingMatch = context.match(/#{1,3}\s+(.+?)[\n\r]/);
    if (headingMatch?.[1]) {
      const title = headingMatch[1].trim();
      if (title.length > 0 && title.length < 60) {
        const safeName = title
          .toLowerCase()
          .replace(/[^a-z0-9\s-]/g, '')
          .trim()
          .replace(/\s+/g, '_');
        const extMap: Record<string, string> = {
          javascript: '.js', js: '.js', typescript: '.ts', ts: '.ts',
          python: '.py', py: '.py', html: '.html', css: '.css',
          jsx: '.jsx', tsx: '.tsx', json: '.json', xml: '.xml',
          yaml: '.yml', yml: '.yml', md: '.md', markdown: '.md',
          bash: '.sh', sh: '.sh', sql: '.sql', rust: '.rs',
          rs: '.rs', go: '.go', java: '.java', cpp: '.cpp',
          c: '.c', ruby: '.rb', rb: '.rb', php: '.php',
          swift: '.swift', kotlin: '.kt', scala: '.scala',
          dart: '.dart', lua: '.lua', r: '.R', perl: '.pl',
          svg: '.svg', text: '.txt',
        };
        const ext = extMap[language.toLowerCase()] || '.' + (language || 'txt');
        return safeName.slice(0, 40) + ext;
      }
    }

    // Try bold text (**...**) before code block
    const boldMatch = context.match(/\*\*(.+?)\*\*/);
    if (boldMatch?.[1]) {
      const title = boldMatch[1].trim();
      if (title.length > 0 && title.length < 60) {
        const safeName = title
          .toLowerCase()
          .replace(/[^a-z0-9\s-]/g, '')
          .trim()
          .replace(/\s+/g, '_');
        const extMap: Record<string, string> = {
          javascript: '.js', js: '.js', typescript: '.ts', ts: '.ts',
          python: '.py', py: '.py', html: '.html', css: '.css',
          jsx: '.jsx', tsx: '.tsx', json: '.json', xml: '.xml',
          yaml: '.yml', yml: '.yml', md: '.md', markdown: '.md',
          bash: '.sh', sh: '.sh', sql: '.sql', rust: '.rs',
          rs: '.rs', go: '.go', java: '.java', cpp: '.cpp',
          c: '.c', ruby: '.rb', rb: '.rb', php: '.php',
          swift: '.swift', kotlin: '.kt', scala: '.scala',
          dart: '.dart', lua: '.lua', r: '.R', perl: '.pl',
          svg: '.svg', text: '.txt',
        };
        const ext = extMap[language.toLowerCase()] || '.' + (language || 'txt');
        return safeName.slice(0, 40) + ext;
      }
    }

    // Try the last text line before the code block
    const lines = context.split('\n').filter(l => l.trim());
    const lastLine = lines[lines.length - 1]?.trim();
    if (lastLine && lastLine.length > 0 && lastLine.length < 60 && !lastLine.startsWith('```')) {
      const safeName = lastLine
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/\s+/g, '_');
      if (safeName.length > 0) {
        const extMap: Record<string, string> = {
          javascript: '.js', js: '.js', typescript: '.ts', ts: '.ts',
          python: '.py', py: '.py', html: '.html', css: '.css',
          jsx: '.jsx', tsx: '.tsx', json: '.json', xml: '.xml',
          yaml: '.yml', yml: '.yml', md: '.md', markdown: '.md',
          bash: '.sh', sh: '.sh', sql: '.sql', rust: '.rs',
          rs: '.rs', go: '.go', java: '.java', cpp: '.cpp',
          c: '.c', ruby: '.rb', rb: '.rb', php: '.php',
          swift: '.swift', kotlin: '.kt', scala: '.scala',
          dart: '.dart', lua: '.lua', r: '.R', perl: '.pl',
          svg: '.svg', text: '.txt',
        };
        const ext = extMap[language.toLowerCase()] || '.' + (language || 'txt');
        return safeName.slice(0, 40) + ext;
      }
    }
  }

  // Fall back to guessFilenameFromCode from helpers
  return guessFilenameFromCode(code, language);
}

export function extractCodeBlocks(text: string): CodeBlock[] {
  const blocks: CodeBlock[] = [];
  const regex = /```(\w*)\s*\n?([\s\S]*?)```/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const language = match[1] || 'text';
    const code = match[2].trim();
    if (code) {
      blocks.push({
        language,
        code,
        filename: guessFilenameFromCode(code, language),
      });
    }
  }
  return blocks;
}

export async function saveArtifact(artifact: { language: string; code: string; filename: string; sessionId?: string }, uid: string): Promise<Artifact> {
  const artifactId = generateId();
  const fsPath = Keys.artifactPath(artifactId, artifact.filename);

  const now = Date.now();
  const metadata: Artifact = {
    id: artifactId,
    filename: artifact.filename,
    language: artifact.language,
    code: artifact.code,
    sessionId: artifact.sessionId,
    createdAt: now,
    updatedAt: now,
    fsPath,
    type: 'code',
  };

  try {
    await fsMkdir(userFsPath(uid, 'artifacts'), { recursive: true }).catch(() => {});
    await fsMkdir(userFsPath(uid, 'artifacts/' + artifactId), { recursive: true }).catch(() => {});
    await fsWriteUserFile(uid, fsPath, artifact.code);
  } catch (err) {
    console.error('Failed to save artifact file:', err);
  }

  try {
    await kvSet(Keys.artifactMeta(uid, artifactId), metadata);
  } catch (err) {
    console.error('Failed to save artifact metadata:', err);
  }

  try {
    const indexKey = Keys.artifactIndex(uid);
    let index: ArtifactIndexEntry[] = (await kvGet(indexKey)) || [];
    if (!Array.isArray(index)) index = [];
    index.unshift({
      id: artifactId,
      filename: artifact.filename,
      language: artifact.language,
      createdAt: metadata.createdAt,
      updatedAt: now,
      sessionId: artifact.sessionId,
    });
    await kvSet(indexKey, index);
  } catch (err) {
    console.error('Failed to update artifact index:', err);
  }

  return metadata;
}

/**
 * Save artifacts from an AI response, extracting meaningful names from context.
 */
/**
 * Check if a JSON code block looks like an AI tool-call metadata wrapper
 * (e.g., {"response":"...","tool_calls":[...]}) that shouldn't be saved as an artifact.
 */
function isToolCallJson(code: string, language: string): boolean {
  if (language !== 'json') return false;
  const trimmed = code.trim();
  if (!trimmed.startsWith('{')) return false;
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return false;
    const keys = Object.keys(parsed);
    // Tool-call wrappers have "response" + optionally "tool_calls", with few keys
    if ('response' in parsed && keys.length <= 3) return true;
    if ('tool_calls' in parsed) return true;
    return false;
  } catch {
    return false;
  }
}

export async function saveArtifactsFromResponse(text: string, sessionId: string, uid: string): Promise<Artifact[]> {
  const blocks = extractCodeBlocks(text);
  const saved: Artifact[] = [];
  
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    
    // Skip JSON tool-call wrappers — they're AI internal metadata, not real artifacts
    if (isToolCallJson(block.code, block.language)) {
      continue;
    }
    
    // Extract a meaningful name using context from the response
    const meaningfulName = extractArtifactName(block.code, block.language, text, i);
    
    const meta = await saveArtifact(
      {
        language: block.language,
        code: block.code,
        filename: meaningfulName,
        sessionId,
      },
      uid
    );
    saved.push(meta);
  }
  return saved;
}

// ─── Mid-Stream Artifact Detection ───

/** Languages that qualify as "supported" for automatic artifact extraction */
const SUPPORTED_ARTIFACT_LANGUAGES = new Set([
  'html', 'htm', 'js', 'javascript', 'ts', 'typescript', 'jsx', 'tsx',
  'css', 'scss', 'less', 'svg', 'md', 'markdown', 'json', 'xml',
  'py', 'python', 'rb', 'ruby', 'rs', 'rust', 'go', 'java',
  'cpp', 'c', 'cs', 'swift', 'kt', 'kotlin', 'php', 'sh', 'bash',
  'yaml', 'yml', 'toml', 'dockerfile', 'sql', 'r', 'pl', 'lua',
  'mermaid', 'mmd', 'chart', 'chartjs',
]);

/** Visual / diagram languages — always qualify regardless of line count */
const VISUAL_ARTIFACT_LANGUAGES = new Set(['mermaid', 'mmd', 'chart', 'chartjs']);

/** Minimum line count for a code block to qualify as an artifact (unless filename= is specified) */
const MIN_ARTIFACT_LINES = 20;

/**
 * Build a unique key for an artifact candidate to avoid duplicates.
 * Uses filename (if available) + language + first 40 chars of code.
 */
function artifactCandidateKey(language: string, code: string, filename?: string): string {
  const codePrefix = code.replace(/\s+/g, ' ').slice(0, 40);
  return filename ? `${filename}:${codePrefix}` : `${language}:${codePrefix}`;
}

/**
 * Parse a code block header looking for `filename="..."` or `filename='...'` attribute.
 * Returns the filename if found, otherwise null.
 *
 * Supports patterns like:
 *   ```html filename="index.html"
 *   ```jsx filename='App.jsx'
 *   ```python filename="main.py" extra=stuff
 */
function parseFilenameFromHeader(header: string): string | null {
  const match = header.match(/filename=["']([^"']+)["']/);
  return match ? match[1] : null;
}

/**
 * Parse <artifact> XML tags from text.
 * Supports: <artifact type="html" title="My Page">code</artifact>
 */
function parseArtifactTags(text: string): Array<{ type: string; title: string; code: string }> {
  const results: Array<{ type: string; title: string; code: string }> = [];
  const regex = /<artifact\s+(?:type|kind)="([^"]*)"(?:\s+title="([^"]*)")?\s*>([\s\S]*?)<\/artifact>/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const type = match[1].trim() || 'code';
    const title = match[2]?.trim() || 'artifact';
    const code = match[3].trim();
    if (code) {
      results.push({ type, title, code });
    }
  }
  return results;
}

/**
 * Scan streaming text for newly completed artifacts.
 * Detects three patterns:
 *   1. Fenced code blocks with `filename="..."` attribute (any size)
 *   2. <artifact> XML tags with type and title
 *   3. Large code blocks (>20 lines) in supported languages
 *
 * Uses `savedKeys` to avoid re-saving the same artifact.
 * Returns newly detected artifacts ready for saving.
 */
export function detectArtifactsInStream(
  fullText: string,
  sessionId: string,
  uid: string,
  savedKeys: Set<string>,
): Array<{ artifact: { language: string; code: string; filename: string; sessionId?: string }; key: string }> {
  const detected: Array<{ artifact: { language: string; code: string; filename: string; sessionId?: string }; key: string }> = [];
  const fencedRegex = /```(\w*)\s*\n?([\s\S]*?)```/g;
  let match;

  while ((match = fencedRegex.exec(fullText)) !== null) {
    const header = match[1] || '';
    const language = header.split(/\s+/)[0] || 'text';
    const code = match[2].trim();
    if (!code) continue;

    // Skip JSON tool-call wrappers — they're AI internal metadata, not real artifacts
    if (isToolCallJson(code, language)) continue;

    const filename = parseFilenameFromHeader(header);
    const lines = code.split('\n').length;

    // Pattern 1: Has explicit filename= attribute (any size qualifies)
    // Pattern 3: Large code block (>20 lines) in a supported (non-visual) language
    // Pattern 4: Any code block in a visual/diagram language (mermaid, chartjs — even 1 line)
    const qualifies = !!filename
      || (lines >= MIN_ARTIFACT_LINES && SUPPORTED_ARTIFACT_LANGUAGES.has(language))
      || (VISUAL_ARTIFACT_LANGUAGES.has(language) && lines > 0);
    if (!qualifies) continue;

    const resolvedFilename = filename || guessFilenameFromCode(code, language);
    
    // Artifacts with explicit filename= get a version-sensitive key so they update as content grows
    // Artifacts without filename use the code-prefix key for dedup
    if (filename) {
      // For explicit filenames: use filename + content length as key so content updates are captured
      const versionKey = `${resolvedFilename}:${code.length}`;
      if (savedKeys.has(versionKey)) continue;
      detected.push({
        artifact: {
          language,
          code,
          filename: resolvedFilename,
          sessionId,
        },
        key: versionKey,
      });
    } else {
      const candidateKey = artifactCandidateKey(language, code, resolvedFilename);
      if (savedKeys.has(candidateKey)) continue;
      detected.push({
        artifact: {
          language,
          code,
          filename: resolvedFilename,
          sessionId,
        },
        key: candidateKey,
      });
    }
  }

  // Pattern 2: <artifact> XML tags
  const artifactTags = parseArtifactTags(fullText);
  for (const tag of artifactTags) {
    const candidateKey = artifactCandidateKey(tag.type, tag.code, tag.title);
    if (savedKeys.has(candidateKey)) continue;
    detected.push({
      artifact: {
        language: tag.type,
        code: tag.code,
        filename: tag.title + '.' + tag.type,
        sessionId,
      },
      key: candidateKey,
    });
  }

  return detected;
}


export async function loadArtifactIndex(uid: string): Promise<ArtifactIndexEntry[]> {
  try {
    const index = await kvGet(Keys.artifactIndex(uid));
    return Array.isArray(index) ? index : [];
  } catch {
    return [];
  }
}

export async function loadArtifactMeta(uid: string, artifactId: string): Promise<Artifact | null> {
  try {
    return await kvGet(Keys.artifactMeta(uid, artifactId));
  } catch {
    return null;
  }
}

export async function loadArtifactCode(uid: string, artifactId: string, filename: string): Promise<string | null> {
  try {
    const path = Keys.artifactPath(artifactId, filename);
    const fullPath = userFsPath(uid, path);
    const exists = await fsExists(fullPath);
    if (!exists) return null;
    return await fsReadTextUserFile(uid, path);
  } catch {
    return null;
  }
}

export async function renameArtifact(uid: string, artifactId: string, oldFilename: string, newFilename: string): Promise<void> {
  // Update metadata
  try {
    const meta = await loadArtifactMeta(uid, artifactId);
    if (meta) {
      meta.filename = newFilename;
      meta.fsPath = Keys.artifactPath(artifactId, newFilename);
      meta.updatedAt = Date.now();
      await kvSet(Keys.artifactMeta(uid, artifactId), meta);
    }
  } catch (err) {
    console.error('Failed to rename artifact metadata:', err);
    throw err;
  }

  // Update index
  try {
    const indexKey = Keys.artifactIndex(uid);
    let index: ArtifactIndexEntry[] = (await kvGet(indexKey)) || [];
    if (Array.isArray(index)) {
      const entry = index.find((a) => a.id === artifactId);
      if (entry) {
        entry.filename = newFilename;
        entry.updatedAt = Date.now();
      }
      await kvSet(indexKey, index);
    }
  } catch (err) {
    console.error('Failed to update artifact index after rename:', err);
  }
}

export async function updateArtifactContent(uid: string, artifactId: string, filename: string, content: string): Promise<void> {
  const fsPath = Keys.artifactPath(artifactId, filename);
  try {
    await fsWriteUserFile(uid, fsPath, content);
  } catch (err) {
    console.error('Failed to write artifact file:', err);
    throw err;
  }

  try {
    const meta = await loadArtifactMeta(uid, artifactId);
    if (meta) {
      meta.code = content;
      meta.updatedAt = Date.now();
      await kvSet(Keys.artifactMeta(uid, artifactId), meta);
    }
  } catch (err) {
    console.error('Failed to update artifact metadata:', err);
  }

  try {
    const indexKey = Keys.artifactIndex(uid);
    let index: ArtifactIndexEntry[] = (await kvGet(indexKey)) || [];
    if (Array.isArray(index)) {
      const entry = index.find((a) => a.id === artifactId);
      if (entry) {
        entry.updatedAt = Date.now();
        await kvSet(indexKey, index);
      }
    }
  } catch (err) {
    console.error('Failed to update artifact index:', err);
  }
}

export async function deleteArtifact(uid: string, artifactId: string, filename: string): Promise<void> {
  try {
    await fsDeleteUserFile(uid, 'artifacts/' + artifactId).catch(() => {});
  } catch {
    /* ignore */
  }

  try {
    await kvDel(Keys.artifactMeta(uid, artifactId));
  } catch {
    /* ignore */
  }

  try {
    const indexKey = Keys.artifactIndex(uid);
    let index: ArtifactIndexEntry[] = (await kvGet(indexKey)) || [];
    if (Array.isArray(index)) {
      index = index.filter((a) => a.id !== artifactId);
      await kvSet(indexKey, index);
    }
  } catch {
    /* ignore */
  }
}
