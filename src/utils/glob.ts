/**
 * glob.ts — Glob pattern matching utility
 *
 * Converts glob patterns (e.g., "**\/*.ts", "src\/**\/*.test.ts", "*.js")
 * to JavaScript RegExp objects for matching file paths.
 *
 * Supported syntax:
 *   *       — matches any characters except /
 *   **      — matches any characters including /
 *   ?       — matches a single character except /
 *   [abc]   — matches one of the characters in brackets
 *   [a-z]   — matches a range of characters
 *   {a,b}   — matches one of the comma-separated alternatives
 *   !       — prefix to negate (exclude) the pattern
 */

// ─── Types ───

export interface GlobOptions {
  /** Case insensitive matching (default: false) */
  caseInsensitive?: boolean;
  /** Whether the pattern is a negation pattern (starts with !) */
  negated?: boolean;
}

// ─── Pattern → Regex ───

/**
 * Convert a single glob pattern segment (between / separators) into a regex string.
 */
function segmentToRegex(segment: string): string {
  let result = '';
  let i = 0;

  while (i < segment.length) {
    const ch = segment[i];

    if (ch === '*' && segment[i + 1] === '*') {
      // ** matches everything including /
      // But only valid as a standalone segment
      result += '.*';
      i += 2;
    } else if (ch === '*') {
      // * matches everything except /
      result += '[^/]*';
      i += 1;
    } else if (ch === '?') {
      // ? matches a single character except /
      result += '[^/]';
      i += 1;
    } else if (ch === '[') {
      // Character class [...]
      const closeBracket = segment.indexOf(']', i);
      if (closeBracket === -1) {
        // No closing bracket, treat as literal
        result += '\\[';
        i += 1;
      } else {
        const inner = segment.slice(i + 1, closeBracket);
        // Handle negation with !
        const neg = inner.startsWith('!') ? '^' : '';
        const chars = inner.startsWith('!') ? inner.slice(1) : inner;
        result += `[${neg}${chars.replace(/[\]\\]/g, '\\$&')}]`;
        i = closeBracket + 1;
      }
    } else if (ch === '{') {
      // Brace expansion {a,b,c}
      const closeBrace = segment.indexOf('}', i);
      if (closeBrace === -1) {
        result += '\\{';
        i += 1;
      } else {
        const inner = segment.slice(i + 1, closeBrace);
        const alternatives = inner.split(',').map(alt =>
          alt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        );
        result += `(?:${alternatives.join('|')})`;
        i = closeBrace + 1;
      }
    } else {
      // Escape special regex characters
      if ('+^${}()|\\'.includes(ch)) {
        result += '\\' + ch;
      } else {
        result += ch;
      }
      i += 1;
    }
  }

  return result;
}

/**
 * Convert a glob pattern to a JavaScript RegExp object.
 *
 * @param pattern - Glob pattern (e.g., "**\/*.ts", "src\/**\/*.test.ts")
 * @param options - Matching options
 * @returns RegExp that matches file paths against the pattern
 */
export function globToRegex(pattern: string, options: GlobOptions = {}): RegExp {
  const trimmed = pattern.trim();

  // Handle negation patterns
  const negated = trimmed.startsWith('!');
  const actualPattern = negated ? trimmed.slice(1).trim() : trimmed;

  if (options.negated !== undefined) {
    // If negated was explicitly passed, use it
  }

  const flags = options.caseInsensitive ? 'i' : '';

  // Split the pattern into segments
  const segments = actualPattern.split('/');
  const regexParts: string[] = [];

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (segment === '**') {
      // ** as a standalone segment matches any number of directories
      const isLast = i === segments.length - 1;
      const isFirst = i === 0;

      if (isLast) {
        // Trailing ** matches everything
        regexParts.push('.*');
      } else if (isFirst) {
        // Leading **/ means match from anywhere
        regexParts.push('(?:.*/)?');
      } else {
        regexParts.push('/(?:[^/]+/)*');
      }
    } else if (segment === '') {
      // Empty segment (e.g., from leading / or trailing /)
      if (i === 0) regexParts.push('^/');
    } else {
      // Normal segment — convert to regex
      const segRegex = segmentToRegex(segment);
      if (i > 0 && regexParts.length > 0 && !regexParts[regexParts.length - 1].endsWith('/')) {
        regexParts.push('/');
      }
      regexParts.push(segRegex);
    }
  }

  // If the pattern doesn't start with **, anchor to the start
  const fullRegex = regexParts.join('');

  // For patterns like "*.ts" (no directory component), match against basename
  if (!actualPattern.includes('/') && !actualPattern.startsWith('**')) {
    return new RegExp(`^${fullRegex}$`, flags);
  }

  // For patterns with directory components, match against full path
  // Allow matching from anywhere if the pattern starts with **
  if (actualPattern.startsWith('**')) {
    return new RegExp(fullRegex, flags);
  }

  // Otherwise anchor to start, but allow matching mid-path
  return new RegExp(`(?:^|/)${fullRegex}$`, flags);
}

/**
 * Test whether a file path matches a glob pattern.
 *
 * @param pattern - Glob pattern
 * @param filePath - File path to test
 * @param options - Matching options
 * @returns True if the path matches the pattern
 */
export function globMatch(
  pattern: string,
  filePath: string,
  options: GlobOptions = {},
): boolean {
  const regex = globToRegex(pattern, options);
  return regex.test(filePath);
}

/**
 * Compile multiple glob patterns into a single test function.
 * Supports negation patterns (prefixed with !).
 *
 * @param patterns - Array of glob patterns
 * @param options - Matching options
 * @returns A test function that returns true if a path matches the pattern set
 */
export function compileGlobFilter(
  patterns: string[],
  options: GlobOptions = {},
): (filePath: string) => boolean {
  const includePatterns: string[] = [];
  const excludePatterns: string[] = [];

  for (const p of patterns) {
    const trimmed = p.trim();
    if (trimmed.startsWith('!')) {
      excludePatterns.push(trimmed.slice(1).trim());
    } else if (trimmed) {
      includePatterns.push(trimmed);
    }
  }

  const includeRegexes = includePatterns.map(p => globToRegex(p, options));
  const excludeRegexes = excludePatterns.map(p => globToRegex(p, options));

  return (filePath: string): boolean => {
    // If no include patterns, everything is included by default
    if (includeRegexes.length > 0) {
      const matched = includeRegexes.some(re => re.test(filePath));
      if (!matched) return false;
    }

    // Check exclusion patterns
    for (const re of excludeRegexes) {
      if (re.test(filePath)) return false;
    }

    return true;
  };
}

// ─── Common ignore patterns (like .gitignore) ───

export const DEFAULT_IGNORE_PATTERNS = [
  '**/node_modules/**',
  '**/.git/**',
  '**/dist/**',
  '**/build/**',
  '**/.next/**',
  '**/__pycache__/**',
  '**/.cache/**',
  '**/*.min.*',
  '**/*.map',
  '**/*.bundle.*',
];

/**
 * Create a filter that excludes common generated/vendor directories.
 */
export function createDefaultFilter(additionalIgnores: string[] = []): (path: string) => boolean {
  const ignores = [...DEFAULT_IGNORE_PATTERNS, ...additionalIgnores];
  const ignoreFilter = compileGlobFilter(ignores.map(p => `!${p}`));
  return ignoreFilter;
}
