/**
 * tools/utils/fetchPage.ts — Shared HTTP Fetch & HTML Text Extraction
 *
 * Common utility for fetching URLs and extracting readable text content.
 * Shared by: readUrl, researcherWeb, latestNews, and any future tools
 * that need to fetch and read web pages.
 *
 * Uses puter.net.fetch for CORS-free fetching, with browser fetch as fallback.
 * No backend proxy needed — everything runs through Puter's networking.
 */

// ─── Constants ───

export const DEFAULT_USER_AGENT = 'Mozilla/5.0 (compatible; RetraiBot/1.0; +https://retrai.app)';
const DEFAULT_FETCH_TIMEOUT_MS = 15000;
const DEFAULT_MAX_CHARS = 5000;
const ABSOLUTE_MAX_CHARS = 50000;

// ─── Types ───

export interface FetchPageResult {
  content: string;
  error?: string;
}

export interface ParsedHtml {
  title: string;
  description: string;
  bodyText: string;
}

/**
 * Attempt to fetch a URL using puter.net.fetch() — Puter's CORS-free proxy.
 * Bypasses CORS restrictions by routing through Puter's WISP protocol.
 * Returns null if puter.net is not available.
 */
async function fetchViaPuterNet(
  url: string,
  timeoutMs: number,
): Promise<{ status: number; contentType: string; body: string } | null> {
  try {
    const { isPuterReady, getPuter } = await import('@/services/puter');
    if (!isPuterReady()) return null;
    const puter = getPuter();
    if (!puter.net || typeof puter.net.fetch !== 'function') return null;

    const response = await puter.net.fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'User-Agent': DEFAULT_USER_AGENT,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    const contentType = response.headers?.get?.('content-type') || '';
    const body = await response.text();
    const status = response.status || 200;

    return { status, contentType, body };
  } catch {
    return null;
  }
}

/**
 * Attempt to fetch a URL using browser fetch(), falling back to puter.net CORS proxy.
 */
async function fetchWithFallback(
  url: string,
  timeoutMs: number,
): Promise<{ status: number; contentType: string; body: string; fromProxy: boolean }> {
  // Attempt 1: Puter.net CORS-free proxy (puter.net.fetch — WISP protocol)
  try {
    const puterResult = await fetchViaPuterNet(url, timeoutMs);
    if (puterResult) {
      return { ...puterResult, fromProxy: true };
    }
  } catch {
    // Fall through to browser fetch
  }

  // Attempt 2: Direct browser fetch
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'User-Agent': DEFAULT_USER_AGENT,
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });

    const contentType = response.headers.get('content-type') || '';
    const body = await response.text();

    return { status: response.status, contentType, body, fromProxy: false };
  } catch {
    throw new Error('All fetch strategies failed — check your internet connection or try a different URL.');
  }
}

// ─── Public API ───

/**
 * Fetch a URL and extract readable text content from the response.
 *
 * Tries puter.net.fetch first (CORS-free), then browser fetch() as fallback.
 *
 * @param url - The full http:// or https:// URL to fetch
 * @param maxChars - Maximum characters of extracted text to return (default: 5000, max: 50000)
 * @param timeoutMs - Fetch timeout in milliseconds (default: 15000)
 * @returns Object with `content` (the extracted text) and optional `error`
 */
export async function fetchPageContent(
  url: string,
  maxChars: number = DEFAULT_MAX_CHARS,
  timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<FetchPageResult> {
  try {
    const clampedMaxChars = Math.min(maxChars, ABSOLUTE_MAX_CHARS);
    const actualTimeout = Math.max(5000, Math.min(timeoutMs, 60000));

    const { status, contentType, body, fromProxy } = await fetchWithFallback(url, actualTimeout);

    if (status !== 0 && status !== 200 && status !== 304 && !status.toString().startsWith('2')) {
      return { content: '', error: `HTTP ${status}` };
    }

    // For non-HTML content, return truncated raw text
    if (!contentType.includes('text/html') && !contentType.includes('text/xml') && !contentType.includes('text/')) {
      const truncated = body.length > clampedMaxChars;
      return {
        content: truncated
          ? body.slice(0, clampedMaxChars) + '\n... (truncated)'
          : body.slice(0, clampedMaxChars),
      };
    }

    // Parse HTML and extract text
    const parsed = parseHtml(body);
    const text = parsed.bodyText;

    if (!text) {
      return { content: '', error: 'No readable text content found' };
    }

    const truncated = text.length > clampedMaxChars;
    const content = truncated
      ? text.slice(0, clampedMaxChars) + '\n... (content truncated)'
      : text;

    const prefix = fromProxy ? '[via Puter.net] ' : '';
    return { content: prefix + content };
  } catch (err: any) {
    const msg = err?.message || String(err);
    if (msg.includes('timeout') || msg.includes('timed out')) {
      return { content: '', error: 'Request timed out' };
    }
    return { content: '', error: msg.slice(0, 200) };
  }
}

/**
 * Fetch a URL and return the full parsed result including title and description.
 *
 * Tries puter.net.fetch first, then browser fetch() as fallback.
 *
 * @param url - The full http:// or https:// URL to fetch
 * @param maxChars - Maximum characters of body text to return (default: 20000, max: 50000)
 * @param timeoutMs - Fetch timeout in milliseconds (default: 30000)
 */
export async function fetchPageWithMetadata(
  url: string,
  maxChars: number = 20000,
  timeoutMs: number = 30000,
): Promise<{
  title: string;
  description: string;
  bodyText: string;
  contentType: string;
  status: number;
  truncated: boolean;
  error?: string;
  fromProxy?: boolean;
}> {
  try {
    const clampedMaxChars = Math.min(maxChars, ABSOLUTE_MAX_CHARS);
    const actualTimeout = Math.max(5000, Math.min(timeoutMs, 60000));

    const { status, contentType, body, fromProxy } = await fetchWithFallback(url, actualTimeout);
    const displayType = detectContentType(contentType);

    if (status !== 0 && status !== 200 && status !== 304 && !status.toString().startsWith('2')) {
      return {
        title: '',
        description: '',
        bodyText: '',
        contentType: displayType,
        status,
        truncated: false,
        error: `HTTP ${status}: Failed to fetch page`,
        fromProxy,
      };
    }

    // For non-HTML content types, return raw text as body
    if (displayType !== 'html') {
      const truncated = body.length > clampedMaxChars;
      return {
        title: '',
        description: '',
        bodyText: truncated ? body.slice(0, clampedMaxChars) + '\n... (truncated)' : body,
        contentType: displayType,
        status,
        truncated,
        fromProxy,
      };
    }

    // Parse HTML for title, description, and body text
    const { title, description, bodyText } = parseHtml(body);

    const truncated = bodyText.length > clampedMaxChars;

    return {
      title,
      description,
      bodyText: truncated ? bodyText.slice(0, clampedMaxChars) : bodyText,
      contentType: displayType,
      status,
      truncated,
      fromProxy,
    };
  } catch (err: any) {
    const msg = err?.message || String(err);
    return {
      title: '',
      description: '',
      bodyText: '',
      contentType: 'unknown',
      status: 0,
      truncated: false,
      error: msg,
    };
  }
}

/**
 * Parse raw HTML using the browser's DOMParser and extract:
 * - Page title (from <title>)
 * - Meta description
 * - Body text content with HTML tags stripped (via .textContent)
 */
export function parseHtml(rawHtml: string): ParsedHtml {
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(rawHtml, 'text/html');
  } catch {
    try {
      doc = new DOMParser().parseFromString(rawHtml, 'text/xml');
    } catch {
      return { title: '', description: '', bodyText: '' };
    }
  }

  const title = doc.title || '';

  const metaDesc = doc.querySelector('meta[name="description"]');
  const description = metaDesc?.getAttribute('content')?.trim() || '';

  const body = doc.body;
  const rawText = body ? body.textContent || '' : '';

  const bodyText = cleanTextContent(rawText);

  return { title, description, bodyText };
}

/**
 * Clean up raw text content by normalizing whitespace.
 */
export function cleanTextContent(rawText: string): string {
  return rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map(line => line.trim())
    .join('\n')
    .replace(/^\n+/, '')
    .replace(/\n+$/, '')
    .trim();
}

/**
 * Simple content-type detection from response headers.
 */
export function detectContentType(contentType: string): string {
  const ct = contentType.toLowerCase();
  if (ct.includes('text/html')) return 'html';
  if (ct.includes('application/json')) return 'json';
  if (ct.includes('text/plain')) return 'text';
  if (ct.includes('text/markdown')) return 'markdown';
  if (ct.includes('application/xml') || ct.includes('text/xml')) return 'xml';
  if (ct.includes('application/pdf')) return 'pdf';
  if (ct.includes('image/')) return 'image';
  return ct.split(';')[0] || 'unknown';
}
