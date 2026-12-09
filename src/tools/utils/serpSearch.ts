/**
 * tools/utils/serpSearch.ts — Web Search via Puter AI
 *
 * Performs web searches using puter.ai.chat with web_search=true.
 * No external API keys needed — runs through Puter's native capabilities.
 *
 * Used by: latestNews, researcherWeb (NOT webSearchTool — that path was
 * consolidated into the server-executed web_search tool in aiService.ts).
 */

import type { AIChatOptions } from '@/services/aiService';

// ─── Types ───

export interface SerpSearchResult {
  title: string;
  url: string;
  snippet: string;
}

// ─── Date Resolution Helper ───

/**
 * Resolve time-sensitive keywords in a search query to concrete dates.
 * Replaces words like "today" and "yesterday" with their actual calendar dates
 * so the search backend receives a specific date rather than an ambiguous word.
 *
 * @example
 *   resolveTimeSensitiveQuery("lotto result today")
 *   // => "lotto result July 7, 2026"
 */
function resolveTimeSensitiveQuery(query: string): string {
  const now = new Date();
  const todayStr = now.toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  });
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  });

  // Replace standalone "today" / "yesterday" (word boundaries) with date strings
  let resolved = query
    .replace(/\btoday\b/gi, todayStr)
    .replace(/\byesterday\b/gi, yesterdayStr)
    .replace(/\bthis week\b/gi, `week of ${todayStr}`)
    .replace(/\bthis month\b/gi, now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));

  return resolved;
}

// ─── Search via Puter AI ───

/**
 * Search the web using puter.ai.chat with web_search enabled.
 * This uses Puter's native web search capability — no API keys needed.
 *
 * Automatically resolves time-sensitive keywords ("today", "yesterday") to their
 * actual calendar dates for better search accuracy.
 *
 * @param query - The search query
 * @returns Parsed search results with title, url, snippet
 */
export async function searchSerp(query: string): Promise<SerpSearchResult[]> {
  try {
    const { getPuter } = await import('@/services/puter');
    const puter = getPuter();

    // Resolve time-sensitive words to actual dates before sending to search backend
    const resolvedQuery = resolveTimeSensitiveQuery(query);

    const prompt = `Search the web for: "${resolvedQuery}"

Return ONLY a JSON array of search results with this exact format, no markdown, no code fences:
[
  {
    "title": "Result title",
    "url": "https://example.com/page",
    "snippet": "Brief description of the page content"
  }
]

Return at most 10 results. If no results, return an empty array [].`;

    const result = await puter.ai.chat(prompt, {
      model: 'gpt-4o-mini',
      max_tokens: 4096,
      temperature: 0.1,
      tools: [{ type: 'web_search' }],
      billed_to: 'user',
    });

    const text = result?.message?.content || result?.text || '';
    
    // Try to extract JSON from the response
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((r: any) => r.title && r.url)
          .slice(0, 10)
          .map((r: any) => ({
            title: String(r.title || '').trim(),
            url: String(r.url || '').trim(),
            snippet: String(r.snippet || '').trim(),
          }));
      }
    }

    console.warn('[serpSearch] Could not parse search results from Puter AI response');
    return [];
  } catch (err: any) {
    console.warn('[serpSearch] Search via Puter AI failed:', err?.message);
    return [];
  }
}
