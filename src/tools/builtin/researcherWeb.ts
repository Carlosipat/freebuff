/**
 * builtin/researcherWeb.ts — Web Research Tool
 *
 * Searches the web for a given query and returns summarized findings.
 * Uses SerpAPI (Google search results) to find relevant pages,
 * then fetches the full page content from top results.
 *
 * Two-phase approach:
 *   1. SEARCH — Use SerpAPI to search, returns titles/URLs/snippets
 *   2. FETCH — Fetch full text content from top N result pages
 *
 * Returns a structured research report with all findings.
 * Routes through Vite dev server proxy to keep the API key server-side.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { fetchPageContent } from '../utils/fetchPage';
import { searchSerp } from '../utils/serpSearch';

// ─── Types ───

export type ResearcherWebInput = {
  /** The research query or question to search for */
  query: string;
  /** Maximum number of search results to fetch content from (1-10, default: 5) */
  maxResults?: string;
  /** Maximum characters of extracted text per page (default: 5000, max: 20000) */
  maxChars?: string;
};

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  content?: string;
  error?: string;
}

export type ResearcherWebOutput = {
  query: string;
  totalResults: number;
  results: SearchResult[];
  truncated: boolean;
};

// ─── Constants ───

// No DDG constants needed — using SerpAPI via searchSerp()

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    query: {
      type: 'string',
      description: 'The research query or question to search for. Be specific for better results. Example: "React 19 useActionState hook API documentation".',
    },
    maxResults: {
      type: 'string',
      description: 'Maximum number of search results to fetch full content from (1-10, default: 5). Higher values give more comprehensive results but take longer.',
    },
    maxChars: {
      type: 'string',
      description: 'Maximum characters of extracted text per page (default: 5000, max: 20000).',
    },
  },
  required: ['query'],
};

// ─── Tool ───

export class ResearcherWebTool extends RetraiTool<ResearcherWebInput, ResearcherWebOutput> {
  readonly name = 'researcher_web';
  readonly description =
    'Search the web for a research query and return summarized findings. ' +
    'Performs a two-phase research process: ' +
    '(1) searches DuckDuckGo for relevant pages, parsing titles, URLs, and snippets; ' +
    '(2) fetches and extracts the full readable text content from the top result pages. ' +
    'Returns a structured research report with page titles, URLs, snippets, and extracted content. ' +
    'Use for answering questions that require up-to-date web information, researching technologies, ' +
    'finding documentation, or gathering information from multiple sources. ' +
    'No API keys or shell server required — runs entirely in the browser via HTTP fetch. ' +
    'For pages that require JavaScript rendering, use browser_use with action="navigate" instead.';
  readonly schema = SCHEMA;
  readonly category = 'execution';
  readonly requiresConfirmation = false;

  async execute(
    input: ResearcherWebInput,
    _context: ToolContext,
  ): Promise<ToolResult<ResearcherWebOutput>> {
    const startTime = performance.now();

    // Build the search query from input
    let query = input.query?.trim() || '';

    // ─── Validation with auto-fallback ───
    if (!query) {
      // Auto-substitute with today's date if no query was provided
      const now = new Date();
      const todayStr = now.toLocaleDateString('en-US', {
        month: 'long', day: 'numeric', year: 'numeric',
      });
      query = `top news headlines ${todayStr}`;
      console.warn('[researcherWeb] Empty query — auto-substituted with:', query);
    }
    const maxResults = Math.max(1, Math.min(parseInt(input.maxResults || '5', 10) || 5, 10));
    const maxChars = Math.max(1000, Math.min(parseInt(input.maxChars || '5000', 10) || 5000, 20000));

    // ─── Phase 1: Search via SerpAPI ───
    let searchResults: SearchResult[] = [];

    try {
      const serpResults = await searchSerp(query);
      searchResults = serpResults.map(r => ({
        title: r.title,
        url: r.url,
        snippet: r.snippet,
      }));

      if (searchResults.length === 0) {
        const durationMs = Math.round(performance.now() - startTime);
        return {
          success: true,
          output: `## Web Research: "${query}"\n\nNo search results found for this query. Try rephrasing or using different keywords.`,
          data: {
            query,
            totalResults: 0,
            results: [],
            truncated: false,
          },
          durationMs,
        };
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (msg.includes('Failed to fetch') || msg.includes('NetworkError')) {
        return {
          success: false,
          output: '',
          error: `Network error while searching for "${query}". Check your internet connection and try again.`,
          durationMs: Math.round(performance.now() - startTime),
        };
      }
      return {
        success: false,
        output: '',
        error: `Search failed for "${query}": ${msg}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // ─── Phase 2: Fetch Page Content ───
    // Fetch full content from top N results in parallel (with concurrency limit)
    const pagesToFetch = searchResults.slice(0, maxResults);
    const CONCURRENCY_LIMIT = 3;

    for (let i = 0; i < pagesToFetch.length; i += CONCURRENCY_LIMIT) {
      const batch = pagesToFetch.slice(i, i + CONCURRENCY_LIMIT);
      const fetchPromises = batch.map(async (result) => {
        const { content, error } = await fetchPageContent(result.url, maxChars);
        result.content = content || undefined;
        result.error = error || undefined;
      });
      await Promise.all(fetchPromises);
    }

    // ─── Build Output ───
    const durationMs = Math.round(performance.now() - startTime);

    // Build a structured markdown research report
    const outputParts: string[] = [];
    outputParts.push(`# Web Research: "${query}"`);
    outputParts.push('');
    outputParts.push(`Found ${searchResults.length} result(s), fetched content from ${pagesToFetch.length} page(s) in ${durationMs}ms`);
    outputParts.push('');

    for (let i = 0; i < pagesToFetch.length; i++) {
      const r = pagesToFetch[i];
      outputParts.push(`---`);
      outputParts.push(`## Result ${i + 1}: ${r.title}`);
      outputParts.push(`**URL:** ${r.url}`);
      outputParts.push('');
      outputParts.push(`**Snippet:** ${r.snippet}`);
      outputParts.push('');

      if (r.content) {
        outputParts.push('**Extracted Content:**');
        outputParts.push(r.content);
      } else if (r.error) {
        outputParts.push(`⚠️ *Could not fetch page content: ${r.error}*`);
      } else {
        outputParts.push('*(No content extracted)*');
      }
      outputParts.push('');
    }

    // Show additional results (titles and URLs only)
    if (searchResults.length > pagesToFetch.length) {
      outputParts.push('---');
      outputParts.push(`## Additional Results (${searchResults.length - pagesToFetch.length} more)`);
      outputParts.push('');
      for (let i = pagesToFetch.length; i < Math.min(searchResults.length, 20); i++) {
        const r = searchResults[i];
        outputParts.push(`- [${r.title}](${r.url}) — ${r.snippet.slice(0, 100)}${r.snippet.length > 100 ? '...' : ''}`);
      }
      if (searchResults.length > 20) {
        outputParts.push(`*... and ${searchResults.length - 20} more results*`);
      }
      outputParts.push('');
    }

    // Add key takeaways section
    outputParts.push('---');
    outputParts.push('> **Research complete.** The information above can be used to answer the research question. Key sources are linked in each result.');

    const output = outputParts.join('\n');
    const truncated = false; // We respect maxChars per page

    return {
      success: true,
      output,
      data: {
        query,
        totalResults: searchResults.length,
        results: pagesToFetch,
        truncated,
      },
      durationMs,
    };
  }
}
