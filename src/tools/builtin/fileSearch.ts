/**
 * builtin/fileSearch.ts — Glob & Code Search Tools
 *
 * Two tools that enable the AI to navigate a codebase:
 *
 * 1. FileGlobTool  (file_glob)
 *    Finds files by glob pattern. Walks a directory tree and returns paths
 *    matching the pattern (e.g., "**\/*.ts", "src\/**\/*.test.ts").
 *    Supports negation patterns (! prefix) and common ignore defaults.
 *
 * 2. CodeSearchTool  (code_search)
 *    Searches text content across files using a regex pattern.
 *    Walks a directory tree, reads each file, and returns matching lines
 *    with line numbers. Can be narrowed to specific file patterns.
 *
 * Both tools operate on Puter's virtual filesystem via storageService.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { fsReaddir, fsReadText, fsExists } from '@/services/storageService';
import { globToRegex, compileGlobFilter, DEFAULT_IGNORE_PATTERNS } from '@/utils/glob';
import { getFileName, getFileExtension, sanitizePath, formatSize } from '@/utils/fsHelpers';

// ─── Constants ───

const MAX_WALK_FILES = 10_000; // Safety limit on files walked
const MAX_GLOB_RESULTS = 200; // Max results for file_glob
const MAX_SEARCH_RESULTS = 250; // Max match lines for code_search
const MAX_FILE_SIZE = 100_000; // Skip files larger than 100KB for search
const MAX_DEPTH = 20; // Max directory recursion depth

// ─── Directory walker ───

interface WalkEntry {
  path: string;
  name: string;
  isDirectory: boolean;
  size?: number;
}

/**
 * Recursively walk a directory tree, collecting file entries.
 * Respects ignore patterns and depth limits.
 */
async function walkDirectory(
  rootPath: string,
  options: {
    ignoreFilter?: (path: string) => boolean;
    maxDepth?: number;
    includeDirs?: boolean;
  } = {},
): Promise<WalkEntry[]> {
  const {
    ignoreFilter = () => true,
    maxDepth = MAX_DEPTH,
    includeDirs = false,
  } = options;

  const results: WalkEntry[] = [];

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > maxDepth) return;
    if (results.length > MAX_WALK_FILES) return;

    let entries: any[];
    try {
      entries = await fsReaddir(dir);
    } catch {
      return; // Skip directories we can't read
    }

    if (!entries || entries.length === 0) return;

    for (const entry of entries) {
      const name = entry.name || entry.filename || '';
      if (!name || name === '.' || name === '..') continue;

      const isDir = !!(entry.isDirectory || entry.is_dir);
      const fullPath = dir === '.' ? name : `${dir}/${name}`;

      // Check ignore filter
      if (!ignoreFilter(fullPath)) continue;

      if (isDir) {
        if (includeDirs) {
          results.push({ path: fullPath, name, isDirectory: true });
        }
        await walk(fullPath, depth + 1);
      } else {
        results.push({
          path: fullPath,
          name,
          isDirectory: false,
          size: entry.size || entry.length || undefined,
        });
      }
    }
  }

  await walk(rootPath, 0);
  return results;
}

// ─── Default ignore filter (excludes node_modules, .git, dist, etc.) ───

function defaultIgnoreFilter(): (path: string) => boolean {
  return compileGlobFilter(
    DEFAULT_IGNORE_PATTERNS.map(p => `!${p}`),
  );
}

// ════════════════════════════════════════════════════════════════════════════
//  FileGlobTool
// ════════════════════════════════════════════════════════════════════════════

type FileGlobInput = {
  /** Glob pattern to match files (e.g., "**\/*.ts", "src\/**\/*.test.ts") */
  pattern: string;
  /** Root directory to search from (default: root of Puter drive) */
  root?: string;
  /** Maximum number of results (default: 200) */
  maxResults?: number;
  /** Whether to include directories in results (default: false) */
  includeDirs?: boolean;
  /** Additional paths to ignore (glob patterns, e.g., "**\/*.generated.*") */
  ignore?: string;
  /** Case insensitive matching (default: false) */
  caseInsensitive?: boolean;
};

type FileGlobOutput = {
  pattern: string;
  root: string;
  files: Array<{
    path: string;
    name: string;
    size?: number;
  }>;
  totalMatches: number;
  truncated: boolean;
  durationMs: number;
};

const FILE_GLOB_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    pattern: {
      type: 'string',
      description: 'Glob pattern to match files (e.g., "**/*.ts" for all TS files, "src/**/*.test.ts" for test files, "*.json" for JSON files in root). Supports * (any), ** (any deep), ? (single char), [abc] (char class), {a,b} (alternatives).',
    },
    root: {
      type: 'string',
      description: 'Root directory to search from (e.g., "myproject" or "." for root). Defaults to the Puter drive root.',
    },
    maxResults: {
      type: 'string',
      description: 'Maximum number of results to return (default: 200, max: 500).',
    },
    includeDirs: {
      type: 'string',
      description: 'If "true", include directories in the results (default: false).',
    },
    ignore: {
      type: 'string',
      description: 'Additional glob patterns to ignore, separated by commas (e.g., "*.generated.*,*.min.*").',
    },
    caseInsensitive: {
      type: 'string',
      description: 'If "true", match case-insensitively (default: false).',
    },
  },
  required: ['pattern'],
};

export class FileGlobTool extends RetraiTool<FileGlobInput, FileGlobOutput> {
  readonly name = 'file_glob';
  readonly description =
    'Find files by glob pattern. Walks the directory tree and returns paths matching the pattern. ' +
    'Essential for discovering files in a codebase without knowing exact paths. ' +
    'Supports: * (any chars in segment), ** (any depth), ? (single char), [abc] (character class), {a,b} (alternatives). ' +
    'Automatically ignores node_modules/, .git/, dist/, build/, __pycache__/. ' +
    'Use before file_read or file_edit to locate the right file.';
  readonly schema = FILE_GLOB_SCHEMA;
  readonly category = 'filesystem';
  readonly requiresConfirmation = false;

  async execute(
    input: FileGlobInput,
    _context: ToolContext,
  ): Promise<ToolResult<FileGlobOutput>> {
    const startTime = performance.now();

    if (!input.pattern || !input.pattern.trim()) {
      return {
        success: false,
        output: '',
        error: 'Glob pattern cannot be empty. Provide a pattern like "**/*.ts" or "src/**/*.test.ts".',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Parse options
    const rootPath = input.root || '.';
    const maxResults = Math.min(
      parseInt(String(input.maxResults), 10) || MAX_GLOB_RESULTS,
      500,
    );
    const includeDirs = input.includeDirs === true || String(input.includeDirs).toLowerCase() === 'true';
    const caseInsensitive = input.caseInsensitive === true || String(input.caseInsensitive).toLowerCase() === 'true';

    // Build ignore filter
    const additionalIgnores: string[] = [];
    if (input.ignore) {
      const parts = input.ignore.split(',').map(s => s.trim()).filter(Boolean);
      additionalIgnores.push(...parts.map(p => `!${p}`));
    }

    const ignoreFilter = compileGlobFilter([
      ...DEFAULT_IGNORE_PATTERNS.map(p => `!${p}`),
      ...additionalIgnores,
    ]);

    // Validate root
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
          error: `Root directory not found: "${sanitized.path}". Check the path and try again.`,
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // Walk the directory tree
      const allFiles = await walkDirectory(sanitized.path, {
        ignoreFilter,
        includeDirs,
      });

      // Compile the glob pattern to a regex
      const regex = globToRegex(input.pattern, { caseInsensitive });

      // Filter by pattern
      const filtered = allFiles.filter(entry => {
        // For patterns without path separators, match against the filename only
        if (!input.pattern.includes('/') && !input.pattern.startsWith('**')) {
          return regex.test(entry.name);
        }
        return regex.test(entry.path);
      });

      // Apply max results
      const truncated = filtered.length > maxResults;
      const results = filtered.slice(0, maxResults);

      const durationMs = Math.round(performance.now() - startTime);

      // Build output
      const outputParts: string[] = [];

      if (results.length === 0) {
        outputParts.push(
          `No files found matching "${input.pattern}" in "${sanitized.path}".`,
          '',
          'Tips:',
          '  - Use "**/*.ts" to find all TypeScript files',
          '  - Use "src/**/*.ts" to find TS files in src/',
          '  - Use "*.json" for JSON files in the root directory',
          '  - Try a broader pattern (e.g., use * instead of specific name)',
          '  - Remember: node_modules/, .git/, dist/, etc. are ignored by default',
        );
      } else {
        outputParts.push(
          `Found ${filtered.length} file(s) matching "${input.pattern}" in "${sanitized.path}"${truncated ? ` (showing first ${maxResults})` : ''}:`,
          '',
        );

        // Group by directory for readability
        const dirGroups = new Map<string, typeof results>();
        for (const file of results) {
          const dir = file.path.includes('/') ? file.path.split('/').slice(0, -1).join('/') : '.';
          if (!dirGroups.has(dir)) dirGroups.set(dir, []);
          dirGroups.get(dir)!.push(file);
        }

        for (const [dir, files] of dirGroups) {
          outputParts.push(`📁 ${dir}/`);
          for (const file of files) {
          const sizeStr = file.size ? ` (${formatSize(file.size)})` : '';
          outputParts.push(`  📄 ${file.name}${sizeStr}`);
          }
          outputParts.push('');
        }
      }

      const walkedNote = allFiles.length >= MAX_WALK_FILES ? ` (walk capped at ${MAX_WALK_FILES} files)` : '';
      const summary = `✨ Searched ${allFiles.length} file(s)${walkedNote}, found ${filtered.length} match(es) in ${durationMs}ms`;

      return {
        success: true,
        output: outputParts.join('\n') + '\n' + summary,
        data: {
          pattern: input.pattern,
          root: sanitized.path,
          files: results.map(f => ({ path: f.path, name: f.name, size: f.size })),
          totalMatches: filtered.length,
          truncated,
          durationMs,
        },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to search for files: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  CodeSearchTool
// ════════════════════════════════════════════════════════════════════════════

type CodeSearchInput = {
  /** Pattern to search for (regex or plain text) */
  pattern: string;
  /** Optional glob pattern to filter which files to search (e.g., "**\/*.ts") */
  filePattern?: string;
  /** Root directory to search from (default: Puter drive root) */
  root?: string;
  /** Whether to treat the pattern as a plain string instead of regex */
  plainText?: boolean;
  /** Case insensitive search (default: false) */
  caseInsensitive?: boolean;
  /** Maximum results (default: 250) */
  maxResults?: number;
  /** Show context lines before and after each match */
  contextLines?: number;
  /** Additional paths to ignore, comma-separated globs */
  ignore?: string;
};

type CodeSearchOutput = {
  pattern: string;
  results: Array<{
    file: string;
    line: number;
    column: number;
    lineContent: string;
    context?: string;
  }>;
  fileCount: number;
  totalMatches: number;
  truncated: boolean;
  durationMs: number;
};

const CODE_SEARCH_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    pattern: {
      type: 'string',
      description: 'The text or regex pattern to search for (e.g., "function handleSubmit", "TODO|FIXME", "import.*from"). Use plainText=true for literal string matching.',
    },
    filePattern: {
      type: 'string',
      description: 'Optional glob pattern to restrict which files to search (e.g., "**/*.ts" to only search TypeScript files, "**/*.{ts,tsx}" for TSX files).',
    },
    root: {
      type: 'string',
      description: 'Root directory to search from (e.g., "myproject/src"). Defaults to the Puter drive root.',
    },
    plainText: {
      type: 'string',
      description: 'If "true", treat the pattern as a plain text string (not a regex). Default: false (regex mode).',
    },
    caseInsensitive: {
      type: 'string',
      description: 'If "true", search case-insensitively. Default: false.',
    },
    maxResults: {
      type: 'string',
      description: 'Maximum number of match lines to return (default: 250, max: 500).',
    },
    contextLines: {
      type: 'string',
      description: 'Number of context lines to show before and after each match (default: 0).',
    },
    ignore: {
      type: 'string',
      description: 'Additional glob patterns to ignore, comma-separated (e.g., "*.generated.*,*.snap").',
    },
  },
  required: ['pattern'],
};

export class CodeSearchTool extends RetraiTool<CodeSearchInput, CodeSearchOutput> {
  readonly name = 'code_search';
  readonly description =
    'Search for text across files in the codebase. Like grep, returns matching files with line numbers and context. ' +
    'Use regex patterns for flexible matching (e.g., "import.*from.*@/components") or plainText=true for literal searches. ' +
    'Narrow to specific file types with filePattern (e.g., "**/*.ts"). ' +
    'Automatically ignores node_modules/, .git/, dist/, build/. ' +
    'Essential for understanding how symbols are defined, imported, and used across the codebase.';
  readonly schema = CODE_SEARCH_SCHEMA;
  readonly category = 'filesystem';
  readonly requiresConfirmation = false;

  async execute(
    input: CodeSearchInput,
    _context: ToolContext,
  ): Promise<ToolResult<CodeSearchOutput>> {
    const startTime = performance.now();

    if (!input.pattern || !input.pattern.trim()) {
      return {
        success: false,
        output: '',
        error: 'Search pattern cannot be empty. Provide a regex or text string to search for.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Parse options
    const rootPath = input.root || '.';
    const isPlainText = input.plainText === true || String(input.plainText).toLowerCase() === 'true';
    const caseInsensitive = input.caseInsensitive === true || String(input.caseInsensitive).toLowerCase() === 'true';
    const maxResults = Math.min(
      parseInt(String(input.maxResults), 10) || MAX_SEARCH_RESULTS,
      500,
    );
    const contextLines = Math.min(
      parseInt(String(input.contextLines), 10) || 0,
      5, // Max 5 context lines
    );

    // Build ignore filter
    const additionalIgnores: string[] = [];
    if (input.ignore) {
      input.ignore.split(',').map(s => s.trim()).filter(Boolean).forEach(p => {
        additionalIgnores.push(`!${p}`);
      });
    }

    const ignoreFilter = compileGlobFilter([
      ...DEFAULT_IGNORE_PATTERNS.map(p => `!${p}`),
      ...additionalIgnores,
      '!**/package-lock.json',
      '!**/yarn.lock',
      '!**/pnpm-lock.yaml',
      '!**/*.min.js',
      '!**/*.bundle.js',
    ]);

    // Compile the file filter if provided
    const fileFilter = input.filePattern
      ? compileGlobFilter([input.filePattern])
      : null;

    // Compile the search regex
    let searchRegex: RegExp;
    try {
      const patternSource = isPlainText
        ? input.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        : input.pattern;
      searchRegex = new RegExp(patternSource, caseInsensitive ? 'gi' : 'g');
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Invalid regex pattern: "${input.pattern}". ${err?.message || 'Regex compilation failed'}. Use plainText=true for literal string searches.`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Validate root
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
          error: `Root directory not found: "${sanitized.path}". Check the path and try again.`,
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // Walk the directory tree to get files
      const allFiles = await walkDirectory(sanitized.path, { ignoreFilter });

      // Filter by file pattern if provided
      const candidateFiles = fileFilter
        ? allFiles.filter(f => fileFilter(f.path) || fileFilter(f.name))
        : allFiles;

      // Search each file
      const matches: CodeSearchOutput['results'] = [];
      let filesWithMatches = 0;
      let truncated = false;

      for (const file of candidateFiles) {
        if (matches.length >= maxResults) {
          truncated = true;
          break;
        }

        // Skip large files
        if (file.size && file.size > MAX_FILE_SIZE) continue;

        let content: string;
        try {
          content = await fsReadText(file.path);
        } catch {
          continue; // Skip files we can't read (binary, permission denied)
        }

        // Skip binary content (null bytes)
        if (content.includes('\x00')) continue;

        // Reset regex for each file
        searchRegex.lastIndex = 0;
        const lines = content.split('\n');
        let fileHasMatch = false;

        for (let lineNum = 0; lineNum < lines.length; lineNum++) {
          if (matches.length >= maxResults) {
            truncated = true;
            break;
          }

          const line = lines[lineNum];
          let match: RegExpExecArray | null;

          // For regex patterns with 'g' flag, find all matches on this line
          searchRegex.lastIndex = 0;
          match = searchRegex.exec(line);

          if (match) {
            if (!fileHasMatch) {
              fileHasMatch = true;
              filesWithMatches++;
            }

            const column = (match.index || 0) + 1;
            const matchResult: CodeSearchOutput['results'][0] = {
              file: file.path,
              line: lineNum + 1,
              column,
              lineContent: line,
            };

            // Add context lines if requested
            if (contextLines > 0) {
              const contextStart = Math.max(0, lineNum - contextLines);
              const contextEnd = Math.min(lines.length, lineNum + contextLines + 1);
              const contextParts: string[] = [];
              for (let c = contextStart; c < contextEnd; c++) {
                const prefix = c === lineNum ? '>' : ' ';
                contextParts.push(`${prefix} ${c + 1}: ${lines[c]}`);
              }
              matchResult.context = contextParts.join('\n');
            }

            matches.push(matchResult);
          }
        }
      }

      const durationMs = Math.round(performance.now() - startTime);

      // Build output
      const outputParts: string[] = [];

      if (matches.length === 0) {
        outputParts.push(
          `No matches found for "${input.pattern}" in "${sanitized.path}".`,
          '',
          'Tips:',
          '  - Check your regex for special characters; use plainText=true for literal strings',
          '  - Use caseInsensitive=true for case-insensitive search',
          '  - Narrow with filePattern (e.g., "**/*.ts") to search specific file types',
          '  - Try a broader pattern or check if the files exist with file_glob',
        );
      } else {
        const matchWord = matches.length === 1 ? 'match' : 'matches';
        outputParts.push(
          `Found ${matches.length} ${matchWord} in ${filesWithMatches} file(s) for "${input.pattern}" in "${sanitized.path}"${truncated ? ' (truncated)' : ''}:`,
          '',
        );

        // Group by file
        const fileGroups = new Map<string, typeof matches>();
        for (const m of matches) {
          if (!fileGroups.has(m.file)) fileGroups.set(m.file, []);
          fileGroups.get(m.file)!.push(m);
        }

        for (const [filePath, fileMatches] of fileGroups) {
          outputParts.push(`📄 ${filePath} (${fileMatches.length} match${fileMatches.length === 1 ? '' : 'es'})`);
          for (const m of fileMatches) {
            if (m.context) {
              // Show context
              outputParts.push(`  ${m.context.split('\n').join('\n  ')}`);
            } else {
              // Show just the matching line
              const trimmed = m.lineContent.length > 120
                ? m.lineContent.slice(0, 120) + '...'
                : m.lineContent;
              outputParts.push(`  ${m.line}:${m.column}  ${trimmed}`);
            }
          }
          outputParts.push('');
        }
      }

      const walkedNote = candidateFiles.length >= MAX_WALK_FILES ? ` (walk capped at ${MAX_WALK_FILES} files)` : '';
      const searched = `${candidateFiles.length} file(s)${walkedNote}`;
      const summary = `✨ Searched ${searched}, found ${matches.length} match(es) in ${filesWithMatches} file(s) — ${durationMs}ms`;

      return {
        success: true,
        output: outputParts.join('\n') + '\n' + summary,
        data: {
          pattern: input.pattern,
          results: matches,
          fileCount: filesWithMatches,
          totalMatches: matches.length,
          truncated,
          durationMs,
        },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Code search failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}


