/**
 * builtin/latestNews.ts — Latest News Tool
 *
 * Searches for the latest news on a given topic using SerpAPI (Google results).
 * Detects source types (news sites, YouTube, social media, government, etc.)
 * and returns results with emoji source icons for easy visual identification.
 *
 * Routes through Vite dev server proxy to keep the API key server-side.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { fetchPageContent } from '../utils/fetchPage';
import { searchSerp } from '../utils/serpSearch';

// ─── Types ───

export type LatestNewsInput = {
  /** The news topic, country, or query to search for (e.g., "Philippines latest news", "AI regulations 2026") */
  query: string;
  /** Optional country or region to focus news on (e.g., "philippines", "japan", "usa") */
  country?: string;
  /** Maximum number of news results to return (1-15, default: 10) */
  maxResults?: string;
  /** If "true", fetches full article content from the top results for detailed explanations. Default: false. */
  fetchFullContent?: string;
  /** Maximum characters of extracted text per article when fetchFullContent is true (default: 5000, max: 20000) */
  maxChars?: string;
};

export interface NewsResult {
  title: string;
  url: string;
  source: string;
  sourceIcon: string;
  sourceType: string;
  snippet: string;
  published?: string;
  domain: string;
  content?: string;
  contentError?: string;
}

export type LatestNewsOutput = {
  query: string;
  totalResults: number;
  results: NewsResult[];
  error?: string;
};

// ─── Constants ───

// No DDG constants needed — using SerpAPI via searchSerp()

// ─── Source Detection ───

interface SourceInfo {
  icon: string;
  type: string;
  name: string;
}

/**
 * Detect the source type from a URL domain and return appropriate
 * icon/name/type information for display.
 *
 * Exported for unit testing.
 */
export function detectSource(url: string): SourceInfo {
  try {
    const domain = new URL(url).hostname.toLowerCase().replace('www.', '');

    // ════════════════════════════════════════════════
    // SECTION 1: Named Sources (matched by domain name, before TLD fallbacks)
    // ════════════════════════════════════════════════

    // ── Social Media & Video Platforms ──
    if (domain.includes('youtube.com') || domain.includes('youtu.be')) {
      return { icon: '🎥', type: 'video', name: 'YouTube' };
    }
    if (domain.includes('instagram.com')) {
      return { icon: '📸', type: 'social', name: 'Instagram' };
    }
    if (domain.includes('facebook.com') || domain.includes('fb.com')) {
      return { icon: '👍', type: 'social', name: 'Facebook' };
    }
    if (domain.includes('twitter.com') || domain.includes('x.com')) {
      return { icon: '🐦', type: 'social', name: 'Twitter / X' };
    }
    if (domain.includes('tiktok.com')) {
      return { icon: '🎵', type: 'social', name: 'TikTok' };
    }
    if (domain.includes('reddit.com')) {
      return { icon: '💬', type: 'social', name: 'Reddit' };
    }
    if (domain.includes('linkedin.com')) {
      return { icon: '💼', type: 'professional', name: 'LinkedIn' };
    }
    if (domain.includes('t.me') || domain.includes('telegram.org')) {
      return { icon: '✈️', type: 'social', name: 'Telegram' };
    }
    if (domain.includes('discord.com') || domain.includes('discord.gg')) {
      return { icon: '🎮', type: 'social', name: 'Discord' };
    }
    if (domain.includes('whatsapp.com')) {
      return { icon: '💬', type: 'messaging', name: 'WhatsApp' };
    }

    // ── Search & Tech Platforms ──
    if (domain.includes('google.com') || domain.includes('google.')) {
      return { icon: '🔍', type: 'search', name: 'Google' };
    }
    if (domain.includes('github.com')) {
      return { icon: '💻', type: 'development', name: 'GitHub' };
    }
    if (domain.includes('stackoverflow.com') || domain.includes('stackexchange.com')) {
      return { icon: '📚', type: 'development', name: 'Stack Overflow' };
    }
    if (domain.includes('medium.com')) {
      return { icon: '✍️', type: 'blog', name: 'Medium' };
    }
    if (domain.includes('substack.com')) {
      return { icon: '✉️', type: 'newsletter', name: 'Substack' };
    }
    if (domain.includes('wikipedia.org')) {
      return { icon: '📖', type: 'encyclopedia', name: 'Wikipedia' };
    }

    // ── Major Global News Sources (named, checked before TLD fallbacks) ──
    if (domain.includes('bbc.com') || domain.includes('bbc.co.uk') || domain.includes('bbc.in')) {
      return { icon: '📰', type: 'news', name: 'BBC News' };
    }
    if (domain.includes('cnn.com')) {
      return { icon: '📰', type: 'news', name: 'CNN' };
    }
    if (domain.includes('nytimes.com') || domain.includes('nyti.ms')) {
      return { icon: '📰', type: 'news', name: 'The New York Times' };
    }
    if (domain.includes('reuters.com') || domain.includes('reuters.')) {
      return { icon: '📰', type: 'news', name: 'Reuters' };
    }
    if (domain.includes('apnews.com') || domain.includes('ap.org')) {
      return { icon: '📰', type: 'news', name: 'Associated Press' };
    }
    if (domain.includes('washingtonpost.com') || domain.includes('wapo.st')) {
      return { icon: '📰', type: 'news', name: 'The Washington Post' };
    }
    if (domain.includes('theguardian.com')) {
      return { icon: '📰', type: 'news', name: 'The Guardian' };
    }
    if (domain.includes('wsj.com')) {
      return { icon: '📰', type: 'news', name: 'The Wall Street Journal' };
    }
    if (domain.includes('bloomberg.com')) {
      return { icon: '📰', type: 'news', name: 'Bloomberg' };
    }
    if (domain.includes('msnbc.com')) {
      return { icon: '📰', type: 'news', name: 'MSNBC' };
    }
    if (domain.includes('nbcnews.com') || domain.includes('nbc.com')) {
      return { icon: '📰', type: 'news', name: 'NBC News' };
    }
    if (domain.includes('cbsnews.com') || domain.includes('cbs.com')) {
      return { icon: '📰', type: 'news', name: 'CBS News' };
    }
    if (domain.includes('foxnews.com') || domain.includes('fox.com')) {
      return { icon: '📰', type: 'news', name: 'Fox News' };
    }
    if (domain.includes('abcnews.go.com') || domain.includes('abc.com')) {
      return { icon: '📰', type: 'news', name: 'ABC News' };
    }
    if (domain.includes('aljazeera.com')) {
      return { icon: '📰', type: 'news', name: 'Al Jazeera' };
    }
    if (domain.includes('npr.org')) {
      return { icon: '📻', type: 'news', name: 'NPR' };
    }
    if (domain.includes('economist.com')) {
      return { icon: '📰', type: 'news', name: 'The Economist' };
    }
    if (domain.includes('newsweek.com')) {
      return { icon: '📰', type: 'news', name: 'Newsweek' };
    }
    if (domain.includes('time.com')) {
      return { icon: '📰', type: 'news', name: 'Time Magazine' };
    }
    if (domain.includes('forbes.com')) {
      return { icon: '📰', type: 'news', name: 'Forbes' };
    }
    if (domain.includes('businessinsider.com')) {
      return { icon: '📰', type: 'news', name: 'Business Insider' };
    }
    if (domain.includes('techcrunch.com')) {
      return { icon: '📰', type: 'tech', name: 'TechCrunch' };
    }
    if (domain.includes('theverge.com')) {
      return { icon: '📰', type: 'tech', name: 'The Verge' };
    }
    if (domain.includes('wired.com')) {
      return { icon: '📰', type: 'tech', name: 'Wired' };
    }
    if (domain.includes('arstechnica.com')) {
      return { icon: '📰', type: 'tech', name: 'Ars Technica' };
    }

    // ── Philippines-Specific Named News Sources ──
    if (domain.includes('rappler.com')) return { icon: '📰', type: 'news', name: 'Rappler' };
    if (domain.includes('inquirer.net')) return { icon: '📰', type: 'news', name: 'Inquirer' };
    if (domain.includes('philstar.com')) return { icon: '📰', type: 'news', name: 'Philstar' };
    if (domain.includes('abs-cbn.com') || domain.includes('news.abs-cbn.com')) return { icon: '📺', type: 'news', name: 'ABS-CBN News' };
    if (domain.includes('gmanetwork.com') || domain.includes('gmanews.tv')) return { icon: '📺', type: 'news', name: 'GMA News' };
    if (domain.includes('cnnphilippines.com')) return { icon: '📰', type: 'news', name: 'CNN Philippines' };
    if (domain.includes('mb.com.ph')) return { icon: '📰', type: 'news', name: 'Manila Bulletin' };

    // ════════════════════════════════════════════════
    // SECTION 2: TLD-Based Fallbacks (for unrecognized domains)
    // ════════════════════════════════════════════════

    // Government & Official
    if (domain.endsWith('.gov') || domain === 'gov.ph' || domain.endsWith('.gov.ph') ||
        domain.endsWith('.go.jp') || domain === 'gov.uk' || domain.endsWith('.gov.uk') ||
        domain.startsWith('gob.') || domain.includes('.gob.') || domain.includes('.gov.')) {
      return { icon: '🏛️', type: 'government', name: domain };
    }
    if (domain.endsWith('.edu') || domain.endsWith('.edu.ph') || domain.includes('.ac.')) {
      return { icon: '🎓', type: 'education', name: domain };
    }
    if (domain.endsWith('.org') || domain.endsWith('.org.ph') || domain.endsWith('.int')) {
      return { icon: '🏢', type: 'organization', name: domain };
    }

    // Country-specific (Philippines) — generic .ph fallback
    if (domain.endsWith('.ph')) {
      return { icon: '🇵🇭', type: 'philippines', name: domain };
    }

    // Detect news-related keywords in domain
    const newsKeywords = ['news', 'times', 'post', 'herald', 'tribune', 'chronicle', 'daily',
      'weekly', 'observer', 'mirror', 'sun', 'star', 'bulletin', 'express', 'mail',
      'telegraph', 'dispatch', 'gazette', 'journal', 'register', 'beacon'];
    for (const kw of newsKeywords) {
      if (domain.includes(kw)) {
        return { icon: '📰', type: 'news', name: domain };
      }
    }

    // Default by domain pattern
    if (domain.includes('blog')) return { icon: '✍️', type: 'blog', name: domain };
    if (domain.includes('forum')) return { icon: '💬', type: 'forum', name: domain };

    return { icon: '🌐', type: 'web', name: domain };
  } catch {
    return { icon: '🌐', type: 'web', name: url };
  }
}

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    query: {
      type: 'string',
      description: 'The news topic, country, or query to search for. Be specific for better results. Examples: "Philippines", "AI regulations 2026", "Japan economy latest", "technology news".',
    },
    country: {
      type: 'string',
      description: 'Optional country or region to focus news on. Examples: "philippines", "japan", "usa", "uk". This is added to the search query automatically.',
    },
    maxResults: {
      type: 'string',
      description: 'Maximum number of news results to return (1-15, default: 10).',
    },
    fetchFullContent: {
      type: 'string',
      description: 'If "true", fetches the full article text from the top results for in-depth explanations (default: false). Uses the same approach as read_url to extract readable content.',
    },
    maxChars: {
      type: 'string',
      description: 'Maximum characters of extracted text per article when fetchFullContent is true (default: 5000, max: 20000). Ignored if fetchFullContent is not enabled.',
    },
  },
  required: ['query'],
};

// ─── Search Result Parser ───

function parseNewsResults(serpResults: Array<{ title: string; url: string; snippet: string }>): NewsResult[] {
  const results: NewsResult[] = [];

  for (const r of serpResults) {
    const sourceInfo = detectSource(r.url);

    // Look for date patterns in snippet
    let published = '';
    const dateMatch = r.snippet.match(/\b(\d{1,2}\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}|\d{4}-\d{2}-\d{2}T|\d{1,2}\/\d{1,2}\/\d{4})\b/i);
    if (dateMatch) published = dateMatch[1];

    results.push({
      title: r.title,
      url: r.url,
      source: sourceInfo.name,
      sourceIcon: sourceInfo.icon,
      sourceType: sourceInfo.type,
      snippet: r.snippet,
      published,
      domain: sourceInfo.name,
    });

    if (results.length >= 30) break;
  }

  return results;
}

// ─── Tool ───

export class LatestNewsTool extends RetraiTool<LatestNewsInput, LatestNewsOutput> {
  readonly name = 'latest_news';
  readonly description =
    'Search for the latest news on any topic, country, or current event. ' +
    'Returns results with source icons (📰 for news sites, 🎥 for YouTube, 📸 for Instagram, ' +
    '👍 for Facebook, 🐦 for Twitter/X, 🎵 for TikTok, 💬 for Reddit, 🏛️ for government, etc.) ' +
    'so you can instantly identify the source type. ' +
    'Includes full article titles, URLs, snippets, timestamps, and source icons. ' +
    'When fetchFullContent="true", also fetches the full readable article text from the ' +
    'top results for in-depth explanations (like read_url for each article). ' +
    'Use when the user asks about current events, breaking news, or the latest developments ' +
    'in any country or topic. ' +
    'For country-specific news, provide the country name in the query or use the country parameter. ' +
    'Examples: "Philippines", "AI latest news", "Japan economy", "US politics", "technology news". ' +
    'No API keys or shell server needed — runs entirely in the browser.';
  readonly schema = SCHEMA;
  readonly category = 'execution';
  readonly requiresConfirmation = false;

  async execute(
    input: LatestNewsInput,
    _context: ToolContext,
  ): Promise<ToolResult<LatestNewsOutput>> {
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
      console.warn('[latestNews] Empty query — auto-substituted with:', query);
    }

    // Build the search query — prepend country if provided
    if (input.country && input.country.trim()) {
      const country = input.country.trim().toLowerCase();
      // Avoid duplicating the country name if it's already in the query
      if (!query.toLowerCase().includes(country)) {
        query = `${query} ${country}`;
      }
    }

    const maxResults = Math.max(1, Math.min(parseInt(input.maxResults || '10', 10) || 10, 15));
    const fetchFullContent = String(input.fetchFullContent).toLowerCase() === 'true';
    const maxChars = fetchFullContent
      ? Math.max(1000, Math.min(parseInt(input.maxChars || '5000', 10) || 5000, 20000))
      : Math.max(100, Math.min(parseInt(input.maxChars || '500', 10) || 500, 2000));

    // ─── Search via SerpAPI ───
    let newsResults: NewsResult[] = [];

    try {
      const serpResults = await searchSerp(query);
      newsResults = parseNewsResults(serpResults);

      if (newsResults.length === 0) {
        const durationMs = Math.round(performance.now() - startTime);
        return {
          success: false,
          output: '',
          error: 'News search returned no results. The search service may be temporarily unavailable. Try again in a few moments or use a different query.',
          durationMs,
        };
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      return {
        success: false,
        output: '',
        error: `News search failed: ${msg}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // ─── Phase 2: Fetch Full Content (optional) ───
    // If fetchFullContent is true, fetch full article text from top results
    const displayResults = newsResults.slice(0, maxResults);

    if (fetchFullContent) {
      const CONCURRENCY_LIMIT = 3;
      for (let i = 0; i < displayResults.length; i += CONCURRENCY_LIMIT) {
        const batch = displayResults.slice(i, i + CONCURRENCY_LIMIT);
        const fetchPromises = batch.map(async (result) => {
          const { content, error } = await fetchPageContent(result.url, maxChars);
          result.content = content || undefined;
          result.contentError = error || undefined;
        });
        await Promise.all(fetchPromises);
      }
    }

    // ─── Build Output ───
    const durationMs = Math.round(performance.now() - startTime);

    const outputParts: string[] = [];
    outputParts.push(`# 📰 Latest News: "${input.query}"`);
    outputParts.push('');
    if (fetchFullContent) {
      const fetchedCount = displayResults.filter(r => r.content).length;
      outputParts.push(`Found ${newsResults.length} result(s), fetched ${fetchedCount} full article(s) in ${durationMs}ms`);
    } else {
      outputParts.push(`Found ${newsResults.length} result(s) in ${durationMs}ms`);
    }
    outputParts.push('');

    for (let i = 0; i < displayResults.length; i++) {
      const r = displayResults[i];
      const icon = r.sourceIcon || '🌐';
      const timeStr = r.published ? ` · ⏱️ ${r.published}` : '';

      outputParts.push(`### ${i + 1}. ${icon} ${r.title}`);
      outputParts.push(`**Source:** ${r.sourceType === 'news' ? '📰' : r.sourceIcon} ${r.source}${timeStr}`);
      outputParts.push(`**Link:** ${r.url}`);
      if (r.snippet) {
        outputParts.push(`**Snippet:** ${r.snippet}`);
      }

      if (fetchFullContent) {
        outputParts.push('');
        if (r.content) {
          outputParts.push('**Full Article Content:**');
          outputParts.push(r.content);
        } else if (r.contentError) {
          outputParts.push(`⚠️ *Could not fetch full article: ${r.contentError}*`);
        }
      }
      outputParts.push('');
    }

    // Add source legend at the bottom
    outputParts.push('---');
    outputParts.push('**Source Key:**');
    outputParts.push('📰 News site · 🎥 YouTube · 📸 Instagram · 👍 Facebook · 🐦 Twitter/X · 🎵 TikTok · 💬 Reddit/Forum');
    outputParts.push('💼 LinkedIn · 🏛️ Government · 🎓 Education · 🏢 Organization · 🌐 Web · 🇵🇭 Philippines');
    outputParts.push('');
    if (fetchFullContent) {
      outputParts.push('> 📖 *Full article content fetched for top stories. Each article\'s extracted text is shown above.*');
    } else {
      outputParts.push('> 💡 *For full article details, you can enable fetchFullContent="true" or use read_url on any specific story.*');
    }

    const output = outputParts.join('\n');

    return {
      success: true,
      output,
      data: {
        query: input.query,
        totalResults: newsResults.length,
        results: displayResults,
      },
      durationMs,
    };
  }
}
