/**
 * builtin/filePicker.ts — File Picker Tool
 *
 * A fuzzy file finder for codebase exploration.
 * Takes a description/prompt and finds relevant files using:
 * - Filename matching (fuzzy against file names)
 * - Symbol matching (function/class/variable names extracted from files)
 * - Content matching (keyword search)
 *
 * This is the tool equivalent of the file-picker agent that Codebuff uses
 * to discover relevant files in a codebase before making changes.
 *
 * The tool walks the directory tree, collects metadata from each file
 * (name, extension, extracted symbols), and scores relevance against
 * the user's prompt using keyword overlap and fuzzy matching.
 * Returns the top-N most relevant files with brief summaries.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { fsReaddir, fsReadText, fsExists } from '@/services/storageService';
import { compileGlobFilter, DEFAULT_IGNORE_PATTERNS } from '@/utils/glob';
import { sanitizePath } from '@/utils/fsHelpers';

// ─── Constants ───

const MAX_WALK_FILES = 5_000;
const MAX_FILE_SIZE = 50_000; // Skip files larger than 50KB for content analysis
const DEFAULT_MAX_RESULTS = 12;
const MAX_RESULTS_LIMIT = 25;
const MAX_DEPTH = 15;

// ─── Types ───

type FileEntry = {
  path: string;
  name: string;
  extension: string;
};

type SymbolInfo = {
  name: string;
  kind: 'function' | 'class' | 'variable' | 'interface' | 'type' | 'component' | 'hook' | 'unknown';
};

type ScoredFile = {
  entry: FileEntry;
  score: number;
  symbols: SymbolInfo[];
  snippet?: string;
};

type FilePickerInput = {
  /** Description of what you're looking for (e.g., "the authentication service", "user profile component", "database schema") */
  prompt: string;
  /** Root directory to search from (default: project root ".") */
  root?: string;
  /** Maximum number of results (default: 12, max: 25) */
  maxResults?: string;
  /** File extensions to narrow the search (comma-separated, e.g., ".ts,.tsx,.js") */
  extensions?: string;
};

type FilePickerOutput = {
  prompt: string;
  results: Array<{
    path: string;
    relevance: number;
    symbols: string[];
    snippet?: string;
  }>;
  totalScanned: number;
  truncated: boolean;
};

// ─── Schema ───

const FILE_PICKER_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    prompt: {
      type: 'string',
      description: 'Describe what you are looking for (e.g., "authentication middleware", "user profile settings page", "database migration scripts"). Be specific about the functionality or purpose.',
    },
    root: {
      type: 'string',
      description: 'Root directory to search from (e.g., "src" or "." for project root). Defaults to project root.',
    },
    maxResults: {
      type: 'string',
      description: 'Maximum number of relevant files to return (default: 12, max: 25).',
    },
    extensions: {
      type: 'string',
      description: 'Narrow to specific file extensions (comma-separated, e.g., ".ts,.tsx,.js,.css"). Leave empty to search all.',
    },
  },
  required: ['prompt'],
};

// ─── Helper: score relevance of a file name against the prompt ───

function scoreFileName(name: string, promptWords: string[]): number {
  const lower = name.toLowerCase();
  const nameWithoutExt = lower.replace(/\.[^.]+$/, '');
  let score = 0;

  for (const word of promptWords) {
    const w = word.toLowerCase();

    // Exact match on the whole filename
    if (nameWithoutExt === w) {
      score += 50;
      continue;
    }

    // Substring match
    if (nameWithoutExt.includes(w)) {
      score += 20;
      continue;
    }

    // Word boundary match (e.g., "auth" matches "authService", "userAuth")
    const parts = nameWithoutExt.split(/[-_.]/);
    for (const part of parts) {
      if (part === w) {
        score += 15;
      } else if (part.includes(w)) {
        score += 5;
      }
    }
  }

  return score;
}

// ─── Helper: score content relevance ───

function scoreContent(content: string, promptWords: string[]): { score: number; snippet?: string } {
  const lower = content.toLowerCase();
  let score = 0;
  let bestMatchLine: string | undefined;

  for (const word of promptWords) {
    const w = word.toLowerCase();
    if (w.length < 2) continue;

    let idx = 0;
    let count = 0;
    while ((idx = lower.indexOf(w, idx)) !== -1) {
      count++;
      idx += w.length;

      // Capture the line with this match
      if (!bestMatchLine) {
        const start = Math.max(0, idx - 60);
        const end = Math.min(content.length, idx + 60);
        let line = content.slice(start, end).replace(/\n/g, ' ');
        if (start > 0) line = '...' + line;
        if (end < content.length) line = line + '...';
        bestMatchLine = line;
      }
    }

    // Bonus for finding the word in the first 500 chars (indicates relevance)
    if (lower.slice(0, 500).includes(w)) {
      count += 2;
    }

    score += count * 3;
  }

  return { score, snippet: bestMatchLine };
}

// ─── Helper: extract symbols from source code ───

function extractSymbols(content: string): SymbolInfo[] {
  const symbols: SymbolInfo[] = [];

  // Functions (JS/TS/Python)
  const funcRegex = /(?:export\s+)?(?:async\s+)?function\s+(\w+)/g;
  let m: RegExpExecArray | null;
  while ((m = funcRegex.exec(content)) !== null) {
    symbols.push({ name: m[1], kind: 'function' });
  }

  // Arrow functions assigned to const/let
  const arrowRegex = /(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\(/g;
  while ((m = arrowRegex.exec(content)) !== null) {
    symbols.push({ name: m[1], kind: 'function' });
  }

  // Classes
  const classRegex = /(?:export\s+)?(?:abstract\s+)?class\s+(\w+)/g;
  while ((m = classRegex.exec(content)) !== null) {
    symbols.push({ name: m[1], kind: 'class' });
  }

  // Interfaces (TS)
  const ifaceRegex = /(?:export\s+)?interface\s+(\w+)/g;
  while ((m = ifaceRegex.exec(content)) !== null) {
    symbols.push({ name: m[1], kind: 'interface' });
  }

  // Type aliases (TS)
  const typeRegex = /(?:export\s+)?type\s+(\w+)\s*=/g;
  while ((m = typeRegex.exec(content)) !== null) {
    symbols.push({ name: m[1], kind: 'type' });
  }

  // React components (function returning JSX)
  const componentRegex = /(?:export\s+)?function\s+(\w+)\s*\([^)]*\)\s*{[\s\S]{0,200}?(?:<\w+|React\.|jsx|createElement)/g;
  while ((m = componentRegex.exec(content)) !== null) {
    const name = m[1];
    // Check if not already added as function
    if (!symbols.some(s => s.name === name && s.kind === 'component')) {
      symbols.push({ name, kind: 'component' });
    }
  }

  // React hooks (useXxx)
  const hookRegex = /(?:export\s+)?(?:const\s+)?(use\w+)\s*(?:=\s*(?:async\s*)?\(|\([^)]*\))/g;
  while ((m = hookRegex.exec(content)) !== null) {
    symbols.push({ name: m[1], kind: 'hook' });
  }

  // Exported variables/constants
  const exportVarRegex = /export\s+(?:const|let|var)\s+(\w+)/g;
  while ((m = exportVarRegex.exec(content)) !== null) {
    const name = m[1];
    if (!symbols.some(s => s.name === name)) {
      symbols.push({ name, kind: 'variable' });
    }
  }

  return symbols;
}

// ─── Helper: walk directory ───

async function walkFiles(
  rootPath: string,
  ignoreFilter: (path: string) => boolean,
  extensionSet: Set<string> | null,
): Promise<FileEntry[]> {
  const results: FileEntry[] = [];

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > MAX_DEPTH) return;
    if (results.length > MAX_WALK_FILES) return;

    let entries: any[];
    try {
      entries = await fsReaddir(dir);
    } catch {
      return;
    }

    if (!entries || entries.length === 0) return;

    for (const entry of entries) {
      const name = entry.name || entry.filename || '';
      if (!name || name === '.' || name === '..') continue;

      const isDir = !!(entry.isDirectory || entry.is_dir);
      const fullPath = dir === '.' ? name : `${dir}/${name}`;

      if (!ignoreFilter(fullPath)) continue;

      if (isDir) {
        await walk(fullPath, depth + 1);
      } else {
        const ext = name.includes('.') ? '.' + name.split('.').pop()!.toLowerCase() : '';
        if (extensionSet && !extensionSet.has(ext)) continue;
        results.push({ path: fullPath, name, extension: ext });
      }
    }
  }

  await walk(rootPath, 0);
  return results;
}

// ─── Helper: score symbols against prompt ───

function scoreSymbols(symbols: SymbolInfo[], promptWords: string[]): number {
  let score = 0;
  for (const sym of symbols) {
    const lower = sym.name.toLowerCase();
    for (const word of promptWords) {
      const w = word.toLowerCase();
      if (lower === w) score += 30;
      else if (lower.includes(w)) score += 10;
    }
  }
  return score;
}

// ════════════════════════════════════════════════════════════════════════════
//  FilePickerTool
// ════════════════════════════════════════════════════════════════════════════

export class FilePickerTool extends RetraiTool<FilePickerInput, FilePickerOutput> {
  readonly name = 'file_picker';
  readonly description =
    'Find relevant files in the codebase by describing what you are looking for. ' +
    'Like a fuzzy search: describe the functionality, component, or feature you need ' +
    '(e.g., "authentication service", "user profile page", "database schema"), and this tool ' +
    'will find the most relevant files by matching against file names, function names, ' +
    'class names, and code content. Returns file paths with relevance scores and ' +
    'extracted symbols. Use this BEFORE reading or editing files to discover ' +
    'where the relevant code lives — it replaces manual directory exploration. ' +
    'Essential for understanding codebase structure before making changes.';
  readonly schema = FILE_PICKER_SCHEMA;
  readonly category = 'filesystem';
  readonly requiresConfirmation = false;

  async execute(
    input: FilePickerInput,
    _context: ToolContext,
  ): Promise<ToolResult<FilePickerOutput>> {
    const startTime = performance.now();

    if (!input.prompt || !input.prompt.trim()) {
      return {
        success: false,
        output: '',
        error: 'Prompt is required. Describe what files you\'re looking for.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const rootPath = input.root || '.';
    const maxResults = Math.min(
      parseInt(input.maxResults || String(DEFAULT_MAX_RESULTS), 10) || DEFAULT_MAX_RESULTS,
      MAX_RESULTS_LIMIT,
    );

    // Build extension filter
    let extensionSet: Set<string> | null = null;
    if (input.extensions) {
      const exts = input.extensions.split(',').map(e => e.trim().toLowerCase());
      extensionSet = new Set(exts.map(e => e.startsWith('.') ? e : '.' + e));
    }

    // Sanitize root path
    const sanitized = sanitizePath(rootPath);
    if (!sanitized.valid) {
      return {
        success: false,
        output: '',
        error: `Invalid root path: ${sanitized.error}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      // Check that root exists
      const rootExists = await fsExists(sanitized.path);
      if (!rootExists) {
        return {
          success: false,
          output: '',
          error: `Root directory not found: "${sanitized.path}"`,
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // Walk the directory tree
      const ignoreFilter = compileGlobFilter(
        DEFAULT_IGNORE_PATTERNS.map(p => `!${p}`),
      );

      const allFiles = await walkFiles(sanitized.path, ignoreFilter, extensionSet);

      if (allFiles.length === 0) {
        return {
          success: false,
          output: '',
          error: 'No files found to search. Try a different root directory or check that the path exists.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // Parse the prompt into meaningful words (skip common words)
      const stopWords = new Set([
        'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
        'of', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'be',
        'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will',
        'would', 'can', 'could', 'should', 'may', 'might', 'shall', 'about',
        'into', 'through', 'during', 'before', 'after', 'above', 'below',
        'between', 'under', 'again', 'further', 'then', 'once', 'here',
        'there', 'when', 'where', 'why', 'how', 'all', 'each', 'every',
        'both', 'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor',
        'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just',
        'because', 'but', 'file', 'files', 'that', 'this', 'these', 'those',
        'which', 'what', 'who', 'whom', 'find', 'look', 'search', 'get',
      ]);
      const promptWords = input.prompt
        .toLowerCase()
        .split(/[\s,.-_/]+/)
        .filter(w => w.length >= 2 && !stopWords.has(w));

      // Score each file
      const scored: ScoredFile[] = [];

      for (const file of allFiles) {
        let totalScore = 0;

        // 1. Score by filename
        totalScore += scoreFileName(file.name, promptWords);

        // 2. Read the file to get symbols and content
        let content: string | null = null;
        try {
          const text = await fsReadText(file.path);
          if (text && text.length < MAX_FILE_SIZE) {
            content = text;

            // Extract symbols
            const symbols = extractSymbols(content);
            const symScore = scoreSymbols(symbols, promptWords);
            totalScore += symScore;

            // Score by content
            const contentResult = scoreContent(content, promptWords);
            totalScore += contentResult.score;

            if (totalScore > 0 || symScore > 0) {
              scored.push({
                entry: file,
                score: totalScore,
                symbols,
                snippet: contentResult.snippet,
              });
              continue;
            }
          }
        } catch {
          // Skip files we can't read
        }

        // If we haven't pushed yet and filename score is > 0
        if (totalScore > 0) {
          scored.push({
            entry: file,
            score: totalScore,
            symbols: [],
          });
        }
      }

      // Sort by score descending
      scored.sort((a, b) => b.score - a.score);

      // Take top results
      const truncated = scored.length > maxResults;
      const topResults = scored.slice(0, maxResults);
      const scannedNote = allFiles.length >= MAX_WALK_FILES ? ` (scanned ${allFiles.length} files, capped at ${MAX_WALK_FILES})` : '';

      // Build output
      const outputParts: string[] = [];

      if (topResults.length === 0) {
        outputParts.push(
          `No relevant files found for "${input.prompt}" in "${sanitized.path}".`,
          '',
          'Tips:',
          '  - Try a different description (more specific or broader)',
          '  - Use a specific root directory (e.g., "src/components")',
          '  - N arrow to specific extensions (e.g., ".ts,.tsx")',
          '  - Use file_glob to explore the directory structure first',
        );
      } else {
        outputParts.push(
          `Found ${scored.length} relevant file(s) for "${input.prompt}" in "${sanitized.path}"${truncated ? ` (showing top ${maxResults})` : ''}:`,
          '',
        );

        // Group by similarity (show scores as a quick relevance indicator)
        for (const sf of topResults) {
          const relevanceLabel = sf.score >= 50 ? '🔵 HIGH' : sf.score >= 20 ? '🟡 MEDIUM' : '⚪ LOW';
          const symStr = sf.symbols.length > 0
            ? ` [${sf.symbols.slice(0, 5).map(s => s.kind === 'component' ? `${s.name}()` : s.name).join(', ')}${sf.symbols.length > 5 ? '...' : ''}]`
            : '';
          outputParts.push(`${relevanceLabel}  ${sf.entry.path} (score: ${sf.score})${symStr}`);
          if (sf.snippet) {
            outputParts.push(`       └─ ${sf.snippet.slice(0, 100)}${sf.snippet.length > 100 ? '...' : ''}`);
          }
          outputParts.push('');
        }
      }

      const scanned = `Scanned ${allFiles.length} file(s)${scannedNote}, found ${scored.length} relevant result(s)`;
      outputParts.push(`✨ ${scanned}`);

      const durationMs = Math.round(performance.now() - startTime);

      return {
        success: true,
        output: outputParts.join('\n'),
        data: {
          prompt: input.prompt,
          results: topResults.map(sf => ({
            path: sf.entry.path,
            relevance: sf.score,
            symbols: sf.symbols.map(s => s.name),
            snippet: sf.snippet,
          })),
          totalScanned: allFiles.length,
          truncated,
        },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `File picker failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
