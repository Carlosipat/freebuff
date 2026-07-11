/**
 * builtin/readUrl.ts — Read URL Tool
 *
 * Fetches a URL and extracts readable text content from the HTML page.
 * Lightweight alternative to browser_use for quick documentation lookups
 * and web page reading. Uses the browser's native fetch + DOMParser.
 *
 * No shell server or Playwright needed — pure browser-side HTTP fetch.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { fetchPageWithMetadata } from '../utils/fetchPage';

// ─── Types ───

export type ReadUrlInput = {
  /** URL to fetch and read */
  url: string;
  /** Maximum characters of extracted text to return (default: 20000) */
  maxChars?: string;
};

export type ReadUrlOutput = {
  url: string;
  title: string;
  content: string;
  truncated: boolean;
  contentType: string;
  status: number;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    url: {
      type: 'string',
      description: 'The full http:// or https:// URL to fetch and extract readable text from. Example: "https://react.dev/reference/react/useState".',
    },
    maxChars: {
      type: 'string',
      description: 'Maximum number of extracted text characters to return (default: 20000, max: 50000).',
    },
  },
  required: ['url'],
};

// ─── Tool ───

export class ReadUrlTool extends RetraiTool<ReadUrlInput, ReadUrlOutput> {
  readonly name = 'read_url';
  readonly description =
    'Fetch a URL and extract the readable text content from the page. ' +
    'Returns the page title, meta description, and body text with HTML tags stripped. ' +
    'Use for quick documentation lookups, reading articles, checking API responses, ' +
    'or extracting information from web pages. ' +
    'Lightweight alternative to browser_use — no browser automation needed, just pure HTTP fetch. ' +
    'Does NOT execute JavaScript — only fetches the initial HTML. ' +
    'For pages that require JavaScript rendering, use browser_use with the "extract" action instead.';
  readonly schema = SCHEMA;
  readonly category = 'execution';
  readonly requiresConfirmation = false;

  // ─── Configurable Guardrails ───
  // These can be set after construction before registration to enforce
  // usage limits and domain restrictions at the tool level.

  /**
   * Maximum number of times this tool instance can be called.
   * 0 = unlimited (default). Set to a positive integer to cap usage.
   * Once the limit is reached, further calls are rejected until the
   * counter resets (page reload / new tool instance).
   */
  maxUses: number = 0;

  /**
   * If non-empty, ONLY URLs whose hostname matches one of these
   * domain patterns are allowed. Patterns support:
   *   - Exact match: "docs.python.org"
   *   - Subdomain wildcard: "*.python.org" matches "docs.python.org", "wiki.python.org"
   *   - Leading dot: ".python.org" matches "python.org" and any subdomain
   * Does NOT match by path — only the hostname is checked.
   * Takes precedence over blockedDomains (allowlist is checked first).
   */
  allowedDomains: string[] = [];

  /**
   * If non-empty, URLs whose hostname matches any of these domain
   * patterns are blocked. Same pattern format as allowedDomains.
   * Only checked if allowedDomains is empty (allowlist takes priority).
   */
  blockedDomains: string[] = [];

  /**
   * When true, the tool can ONLY fetch URLs that have been explicitly
   * mentioned in the conversation context (registered via addContextUrl()
   * or seedContextUrls()). The chat service automatically extracts URLs
   * from user messages and AI responses and registers them.
   *
   * Exact URL match is used (after hostname-lowercasing and trailing-slash
   * normalization). This is distinct from allowedDomains — this checks
   * the full URL against URLs found in the conversation, not just the domain.
   * Default: false.
   */
  contextUrlOnly: boolean = false;

  /** In-memory set of URLs extracted from conversation context */
  private static _contextUrls = new Set<string>();

  /**
   * Register a URL from the conversation context so read_url can fetch it
   * when contextUrlOnly is enabled. Called automatically by the chat service
   * whenever a URL appears in a user message or AI response.
   * URL is normalized before storage (hostname lowercased, trailing slash stripped).
   */
  static addContextUrl(url: string): void {
    const normalized = ReadUrlTool._normalizeUrlSimple(url);
    if (normalized) ReadUrlTool._contextUrls.add(normalized);
  }

  /**
   * Seed multiple context URLs at once. Clears the existing set and replaces it.
   * Called when loading a new conversation session.
   */
  static seedContextUrls(urls: string[]): void {
    ReadUrlTool._contextUrls.clear();
    for (const url of urls) {
      const normalized = ReadUrlTool._normalizeUrlSimple(url);
      if (normalized) ReadUrlTool._contextUrls.add(normalized);
    }
  }

  /**
   * Get a copy of the current context URL allowlist (for debugging/inspection).
   */
  static getContextUrls(): string[] {
    return [...ReadUrlTool._contextUrls];
  }

  /**
   * Clear all registered context URLs (e.g., on session reset).
   */
  static clearContextUrls(): void {
    ReadUrlTool._contextUrls.clear();
  }

  /**
   * Minimal URL normalization for context URL comparison:
   * - Lowercases the hostname
   * - Strips trailing slash from the path
   * - Keeps protocol, pathname, query, and hash
   * Returns null if the URL is invalid.
   */
  private static _normalizeUrlSimple(raw: string): string | null {
    let urlStr = raw.trim();
    if (!urlStr.startsWith('http://') && !urlStr.startsWith('https://')) {
      urlStr = 'https://' + urlStr;
    }
    try {
      const parsed = new URL(urlStr);
      // Rebuild with lowercased hostname, stripped trailing slash
      let normalized = `${parsed.protocol}//${parsed.hostname.toLowerCase()}`;
      let path = parsed.pathname;
      if (path.length > 1 && path.endsWith('/')) {
        path = path.slice(0, -1);
      }
      normalized += path;
      if (parsed.search) normalized += parsed.search;
      if (parsed.hash) normalized += parsed.hash;
      return normalized;
    } catch {
      return null;
    }
  }

  /** Internal usage counter for this tool instance */
  private _useCount = 0;

  /** Pre-execution guard: check usage limits and domain restrictions. */
  override canExecute(input: ReadUrlInput): { allowed: boolean; reason?: string } {
    // ── max_uses check ──
    if (this.maxUses > 0 && this._useCount >= this.maxUses) {
      return {
        allowed: false,
        reason: `Tool "${this.name}" has reached its usage limit (${this.maxUses} call(s)). The counter resets on page reload.`,
      };
    }

    // ── Domain validation ──
    const rawUrl = (input.url || '').trim();
    if (!rawUrl) return { allowed: true }; // Let execute() handle empty URL

    let url: string;
    if (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://')) {
      url = 'https://' + rawUrl;
    } else {
      url = rawUrl;
    }

    let hostname: string;
    try {
      hostname = new URL(url).hostname;
    } catch {
      return { allowed: true }; // Invalid URL — let execute() produce the proper error
    }

    // ── allowed_domains allowlist ──
    if (this.allowedDomains.length > 0) {
      if (!this._matchesDomain(hostname, this.allowedDomains)) {
        return {
          allowed: false,
          reason: `Domain "${hostname}" is not in the allowed domains list. Allowed: ${this.allowedDomains.join(', ')}`,
        };
      }
    }

    // ── blocked_domains denylist ──
    if (this.blockedDomains.length > 0) {
      if (this._matchesDomain(hostname, this.blockedDomains)) {
        return {
          allowed: false,
          reason: `Domain "${hostname}" is blocked by the blocked domains list.`,
        };
      }
    }

    // ── context URL allowlist ──
    // When enabled, only URLs explicitly mentioned in the conversation are allowed.
    // This is checked AFTER domain rules so domain-level allowlisting still works
    // independently for trusted domains, while arbitrary URLs require context registration.
    if (this.contextUrlOnly && ReadUrlTool._contextUrls.size > 0) {
      const normalized = ReadUrlTool._normalizeUrlSimple(url);
      if (!normalized || !ReadUrlTool._contextUrls.has(normalized)) {
        return {
          allowed: false,
          reason: `URL "${url}" was not found in the conversation context. When context URL mode is enabled, only URLs explicitly mentioned in the conversation can be fetched.`,
        };
      }
    }

    return { allowed: true };
  }

  /**
   * Check if a hostname matches any of the given domain patterns.
   * Patterns support:
   *   - Exact: "example.com" matches "example.com"
   *   - Subdomain wildcard: "*.example.com" matches "sub.example.com"
   *   - Leading dot: ".example.com" matches "example.com" and "sub.example.com"
   *   - Plain wildcard: "*" matches everything
   */
  private _matchesDomain(hostname: string, patterns: string[]): boolean {
    const lower = hostname.toLowerCase();
    for (const pattern of patterns) {
      const p = pattern.toLowerCase().trim();
      if (!p) continue;

      // Wildcard matches everything
      if (p === '*') return true;

      // Subdomain wildcard: *.example.com → matches anything.example.com
      if (p.startsWith('*.')) {
        const suffix = p.slice(1); // .example.com
        if (lower === suffix.slice(1)) return true; // exact match for example.com
        if (lower.endsWith(suffix)) return true; // sub.example.com
        continue;
      }

      // Leading dot: .example.com → matches example.com and sub.example.com
      if (p.startsWith('.')) {
        if (lower === p.slice(1)) return true;
        if (lower.endsWith(p)) return true;
        continue;
      }

      // Exact match
      if (lower === p) return true;
    }
    return false;
  }

  async execute(
    input: ReadUrlInput,
    _context: ToolContext,
  ): Promise<ToolResult<ReadUrlOutput>> {
    const startTime = performance.now();

    // ─── Increment usage counter ───
    this._useCount++;

    // ─── Validation ───
    if (!input.url || !input.url.trim()) {
      return {
        success: false,
        output: '',
        error: 'URL cannot be empty. Provide a valid URL like "https://example.com/page".',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    let url = input.url.trim();

    // Add https:// prefix if missing
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }

    // Basic URL validation
    try {
      new URL(url);
    } catch {
      return {
        success: false,
        output: '',
        error: `Invalid URL: "${input.url}". Provide a valid URL like "https://example.com/page".`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const maxChars = Math.min(
      parseInt(input.maxChars || '20000', 10) || 20000,
      50000,
    );

    // ─── Fetch ───
    try {
      const result = await fetchPageWithMetadata(url, maxChars, 30000);

      if (result.error) {
        return {
          success: false,
          output: '',
          error: `Failed to fetch ${url}: ${result.error}`,
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // ── PDF auto-detection: delegate to pdfjs for proper text extraction ──
      if (result.contentType === 'pdf') {
        try {
          const { extractTextFromPdf } = await import('@/services/fileExtractionService');
          // Fetch the PDF as binary (response.text() in fetchPage already consumed the body)
          const pdfResponse = await fetch(url, {
            method: 'GET',
            signal: AbortSignal.timeout(30000),
          });
          const pdfBuffer = await pdfResponse.arrayBuffer();
          const extraction = await extractTextFromPdf(pdfBuffer, url);

          const extracted = extraction.text && !extraction.text.startsWith('(No extractable')
            ? extraction.text
            : '(No extractable text found in this PDF — it may be scanned/image-based.)';

          const output = `📄 PDF document: ${url}\n` +
            (extraction.warnings ? extraction.warnings.join(' | ') + '\n\n' : '\n') +
            extracted;

          return {
            success: true,
            output,
            data: {
              url,
              title: '',
              content: extracted,
              truncated: extracted.length > maxChars,
              contentType: 'pdf',
              status: result.status,
            },
            durationMs: Math.round(performance.now() - startTime),
          };
        } catch (pdfErr: any) {
          // PDF-specific extraction failed — fall through to raw content display
          console.warn('[readUrl] PDF extraction failed, showing raw data:', pdfErr?.message);
        }
      }

      // For non-HTML content types (non-PDF), show the raw content with type info
      if (result.contentType !== 'html') {
        const output = `Fetched ${url} (${result.contentType}, ${result.bodyText.length} chars):\n\n${result.bodyText}`;
        return {
          success: true,
          output,
          data: {
            url,
            title: '',
            content: result.bodyText,
            truncated: result.truncated,
            contentType: result.contentType,
            status: result.status,
          },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // Build output for HTML pages
      const parts: string[] = [];
      if (result.title) parts.push(`Title: ${result.title}`);
      if (result.description) parts.push(`Description: ${result.description}`);
      parts.push(`URL: ${url}`);
      parts.push('');

      if (!result.bodyText) {
        parts.push('(No readable text content found on this page.)');
        parts.push('');
        parts.push('The page may require JavaScript to render content. Try using browser_use with action="extract" instead.');
      } else {
        parts.push(result.bodyText);
        if (result.truncated) {
          parts.push('');
          parts.push('... (content truncated)');
        }
      }

      const output = parts.join('\n');

      return {
        success: true,
        output,
        data: {
          url,
          title: result.title,
          content: result.bodyText,
          truncated: result.truncated,
          contentType: result.contentType,
          status: result.status,
        },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      const msg = err?.message || String(err);

      let errorMsg: string;
      if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('network')) {
        errorMsg = `Network error fetching ${url}: ${msg}. Check the URL and ensure the site is accessible.`;
      } else if (msg.includes('timeout') || msg.includes('timed out')) {
        errorMsg = `Request timed out for ${url}. The page took too long to respond (max 30s).`;
      } else if (msg.includes('abort')) {
        errorMsg = `Request was aborted for ${url}.`;
      } else if (msg.includes('DNS') || msg.includes('dns')) {
        errorMsg = `DNS resolution failed for ${url}. Check that the domain exists.`;
      } else {
        errorMsg = `Failed to fetch ${url}: ${msg}`;
      }

      return {
        success: false,
        output: '',
        error: errorMsg,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
