/**
 * searchResultsService.ts — Puter.js Search Results with Citations
 *
 * Puter.js equivalent of Anthropic's search_result content blocks feature.
 * Since Puter.js doesn't natively support the search_result block type,
 * this is implemented via:
 *
 * 1. Search results are formatted as structured XML blocks and injected
 *    into the system prompt as search context
 * 2. The AI is instructed to cite sources using <search_result_citation> tags
 * 3. Client-side parsing extracts structured citation metadata from the response
 *
 * Two usage methods (matching Anthropic's approach):
 * - From tool calls: Convert tool return values into search result blocks
 * - As top-level content: Provide pre-fetched search results directly
 *
 * @see https://docs.anthropic.com/en/docs/build-with-claude/search-results
 */

import type {
  SearchResultBlock,
  SearchResultCitation,
  SearchResultContentBlock,
  SearchResultsConfig,
} from '@/types';

// ─── Constants ───

/** Maximum search results per request */
export const MAX_SEARCH_RESULTS = 20;

/** Maximum content blocks per search result */
export const MAX_CONTENT_BLOCKS = 20;

/** Maximum characters per content block */
export const MAX_BLOCK_CHARS = 50000;

// ─── Building Search Result Blocks ───

/**
 * Build a single SearchResultBlock from raw data.
 * Puter.js equivalent of Anthropic's SearchResultBlockParam.
 *
 * @example
 * const block = buildSearchResultBlock(
 *   'https://docs.example.com/api',
 *   'API Reference',
 *   ['All API requests require an API key.', 'Rate limit: 1000 req/hour.']
 * );
 */
export function buildSearchResultBlock(
  source: string,
  title: string,
  contentBlocks: string[],
  enableCitations: boolean = true,
): SearchResultBlock {
  // Validate
  if (!source || !source.trim()) {
    throw new Error('Search result source is required');
  }
  if (!title || !title.trim()) {
    throw new Error('Search result title is required');
  }
  if (!contentBlocks || contentBlocks.length === 0) {
    throw new Error('Search result must have at least one content block');
  }

  const blocks = contentBlocks.slice(0, MAX_CONTENT_BLOCKS).map((text) => ({
    type: 'text' as const,
    text: text.length > MAX_BLOCK_CHARS
      ? text.slice(0, MAX_BLOCK_CHARS) + `\n...[truncated at ${(MAX_BLOCK_CHARS / 1000).toFixed(0)}KB]`
      : text,
  }));

  return {
    type: 'search_result',
    source: source.trim(),
    title: title.trim(),
    content: blocks,
    citations: enableCitations ? { enabled: true } : undefined,
  };
}

/**
 * Build SearchResultBlocks from an array of search results.
 * Useful for converting search API responses into the block format.
 *
 * @example
 * const results = await searchSerp('API rate limits');
 * const blocks = buildSearchResultBlocksFromSearchResults(
 *   results.map(r => ({
 *     url: r.url,
 *     title: r.title,
 *     snippets: [r.snippet],
 *   }))
 * );
 */
export function buildSearchResultBlocksFromSearchResults(
  items: Array<{
    url: string;
    title: string;
    snippets: string[];
    enableCitations?: boolean;
  }>,
): SearchResultBlock[] {
  return items.slice(0, MAX_SEARCH_RESULTS).map((item) =>
    buildSearchResultBlock(
      item.url,
      item.title,
      item.snippets,
      item.enableCitations !== false,
    ),
  );
}

// ─── System Prompt Building ───

/**
 * Build a system prompt that injects search results with citation instructions.
 * Puter.js equivalent of the native search_result block behavior.
 *
 * The prompt:
 * 1. Lists all search results with their source, title, and content blocks
 * 2. Instructs the AI to cite sources using <search_result_citation> XML tags
 * 3. Provides the exact citation format matching Anthropic's citation fields
 *
 * @example
 * const blocks = buildSearchResultBlocksFromSearchResults(searchData);
 * const prompt = buildSearchResultsSystemPrompt({ results: blocks });
 * // Then inject prompt as a system message
 */
export function buildSearchResultsSystemPrompt(
  config: SearchResultsConfig,
): string {
  const { results } = config;
  const citationsEnabled = config.citations !== false;

  if (!results || results.length === 0) return '';

  const now = new Date().toISOString().split('T')[0];

  const parts: string[] = [
    '=== SEARCH RESULTS (WITH CITATIONS) ===',
    '',
    `Date: ${now}`,
    `Total search results: ${results.length}`,
    '',
    'Below are search results that you can reference in your response.',
    'When you use information from these results, you MUST cite the source.',
    '',
    '=== SEARCH RESULTS ===',
    '',
  ];

  // Format each search result
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const citationStatus = r.citations?.enabled && citationsEnabled
      ? '[Citations enabled]'
      : '[Citations disabled]';

    parts.push(`--- SEARCH RESULT [${i}] ---`);
    parts.push(`Source: ${r.source}`);
    parts.push(`Title: ${r.title}`);
    parts.push(`Status: ${citationStatus}`);
    parts.push('');

    // Content blocks
    for (let bi = 0; bi < r.content.length; bi++) {
      parts.push(`[BLOCK ${bi}]:`);
      parts.push(r.content[bi].text);
      parts.push('');
    }

    parts.push(`--- END SEARCH RESULT [${i}] ---`);
    parts.push('');
  }

  if (citationsEnabled) {
    parts.push('=== CITATION INSTRUCTIONS ===');
    parts.push('');
    parts.push('When you reference specific information from a search result,');
    parts.push('you MUST include a citation using this XML format:');
    parts.push('');
    parts.push(
      '<search_result_citation index="[N]" block="[start]" end_block="[end]">exact cited text</search_result_citation>',
    );
    parts.push('');
    parts.push('Where:');
    parts.push('  - index: The search result index [N] from above (0-based)');
    parts.push(
      '  - block: The starting content block index (0-based) being cited',
    );
    parts.push(
      '  - end_block: The exclusive end content block index (0-based)',
    );
    parts.push(
      '  - The text between the tags should be the EXACT text from the cited blocks',
    );
    parts.push('');
    parts.push('EXAMPLES:');
    parts.push('');
    parts.push(
      '  To authenticate, use your API key in the Authorization header.',
    );
    parts.push(
      '  <search_result_citation index="0" block="0" end_block="1">All API requests require an API key in the Authorization header.</search_result_citation>',
    );
    parts.push('');
    parts.push('RULES:');
    parts.push(
      '  - Cite EVERY factual claim that comes from a search result',
    );
    parts.push(
      '  - The cited_text must be the EXACT text from the result (character-for-character)',
    );
    parts.push(
      '  - If citing from multiple results, include separate citation tags',
    );
    parts.push(
      '  - If citing from multiple blocks in the same result, set end_block accordingly',
    );
    parts.push(
      '  - Do NOT cite common knowledge or information from your training data',
    );
    parts.push(
      '  - Multiple citations in one response are expected and encouraged',
    );
    parts.push('=== END CITATION INSTRUCTIONS ===');
  }

  parts.push('=== END SEARCH RESULTS ===');

  return parts.join('\n');
}

// ─── Citation Parsing ───

/**
 * Parse an AI response for <search_result_citation> XML tags and extract
 * structured citation metadata. Returns both the parsed citations and the
 * clean text with citation tags removed.
 *
 * Puter.js equivalent of Anthropic's search_result_location citation parsing.
 * Anthropic returns these natively; here we parse the XML tag format that
 * the AI was instructed to use in buildSearchResultsSystemPrompt().
 *
 * @returns Object with citedBlocks (interleaved text + citation blocks for UI)
 *          and cleanText (text stripped of all citation XML tags)
 */
export function parseSearchResultsCitations(
  response: string,
  searchResults?: SearchResultBlock[],
): {
  citedBlocks: Array<{ type: 'text'; text: string; citations?: SearchResultCitation[] }>;
  cleanText: string;
} {
  const blocks: Array<{
    type: 'text';
    text: string;
    citations?: SearchResultCitation[];
  }> = [];
  const citationRegex =
    /<search_result_citation\s+index="(\d+)"\s+block="(\d+)"\s+end_block="(\d+)"\s*>([\s\S]*?)<\/search_result_citation>/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const cleanChunks: string[] = [];

  while ((match = citationRegex.exec(response)) !== null) {
    // Text before this citation
    const textBefore = response.slice(lastIndex, match.index);
    if (textBefore) {
      cleanChunks.push(textBefore);
    }

    const searchResultIndex = parseInt(match[1], 10);
    const startBlock = parseInt(match[2], 10);
    const endBlock = parseInt(match[3], 10);
    const citedText = match[4]?.trim() || '';

    // Look up the source search result for metadata
    const sourceResult = searchResults?.[searchResultIndex];

    const citation: SearchResultCitation = {
      type: 'search_result_location',
      cited_text: citedText,
      source: sourceResult?.source || `search_result_${searchResultIndex}`,
      title: sourceResult?.title || null,
      search_result_index: searchResultIndex,
      start_block_index: startBlock,
      end_block_index: endBlock,
    };

    // Add preceding text block
    if (textBefore) {
      blocks.push({ type: 'text', text: textBefore });
    }

    // Add citation block
    blocks.push({
      type: 'text',
      text: citedText,
      citations: [citation],
    });

    lastIndex = citationRegex.lastIndex;
  }

  // Remaining text after last citation
  const remaining = response.slice(lastIndex);
  if (remaining) {
    blocks.push({ type: 'text', text: remaining });
    cleanChunks.push(remaining);
  }

  // If no citations found, return original as single block
  if (blocks.length === 0) {
    blocks.push({ type: 'text', text: response });
    cleanChunks.push(response);
  }

  // Strip any remaining malformed or unclosed citation tags
  const cleanText = cleanChunks
    .join('')
    .replace(/<search_result_citation[\s\S]*?(?:<\/search_result_citation>|$)/gi, '');

  return {
    citedBlocks: blocks,
    cleanText,
  };
}

// ─── Utility: Convert Search Tool Output ───

/**
 * Convert the output of serpSearch or researcherWeb into SearchResultBlock[].
 * Makes it easy to wire existing search tools into search result blocks.
 *
 * @example
 * const searchResults = await searchSerp('API documentation');
 * const blocks = toolResultsToSearchBlocks(searchResults);
 * const prompt = buildSearchResultsSystemPrompt({ results: blocks });
 */
export function toolResultsToSearchBlocks(
  toolResults: Array<{
    title: string;
    url: string;
    snippet?: string;
    content?: string;
  }>,
): SearchResultBlock[] {
  return toolResults.slice(0, MAX_SEARCH_RESULTS).map((r) => {
    const blocks: string[] = [];
    if (r.snippet) blocks.push(r.snippet);
    if (r.content && r.content !== r.snippet) {
      // Split content into smaller blocks for finer citation granularity
      const contentParts = splitIntoContentBlocks(r.content, 2000);
      blocks.push(...contentParts);
    }
    return buildSearchResultBlock(r.url, r.title, blocks, true);
  });
}

/**
 * Split content into smaller text blocks for finer citation boundaries.
 * Puter.js equivalent of Anthropic's multiple content blocks pattern.
 * Smaller blocks = more precise citations.
 */
export function splitIntoContentBlocks(
  text: string,
  targetSize: number = 2000,
): string[] {
  if (!text || text.length <= targetSize) {
    return [text];
  }

  // Try paragraph boundaries first
  const paragraphs = text.split(/\n\n+/);
  const blocks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if (current.length + para.length > targetSize && current) {
      blocks.push(current.trim());
      current = para;
    } else {
      current += (current ? '\n\n' : '') + para;
    }
  }

  if (current.trim()) {
    blocks.push(current.trim());
  }

  // Fall back to character split if paragraphs are too large
  if (blocks.length <= 1 && text.length > targetSize) {
    blocks.length = 0;
    for (let i = 0; i < text.length; i += targetSize) {
      blocks.push(text.slice(i, i + targetSize));
    }
  }

  return blocks;
}

// ─── Validation ───

/**
 * Validate a search result configuration.
 * Checks for required fields, source format, and citation consistency.
 * All-or-nothing rule: either all results have citations enabled, or none do.
 *
 * @returns Array of validation error messages (empty if valid)
 */
export function validateSearchResultsConfig(
  config: SearchResultsConfig,
): string[] {
  const errors: string[] = [];

  if (!config.results || config.results.length === 0) {
    errors.push('At least one search result is required');
    return errors;
  }

  if (config.results.length > MAX_SEARCH_RESULTS) {
    errors.push(`Maximum ${MAX_SEARCH_RESULTS} search results allowed`);
  }

  // Check citation consistency (all-or-nothing)
  const hasCitations = config.results.some(
    (r) => r.citations?.enabled !== false,
  );
  const allHaveCitations = config.results.every(
    (r) => r.citations?.enabled !== false,
  );

  if (hasCitations && !allHaveCitations) {
    errors.push(
      'Citations must be enabled on ALL search results or NONE. Mixed citation settings are not allowed.',
    );
  }

  // Validate each result
  for (let i = 0; i < config.results.length; i++) {
    const r = config.results[i];
    if (!r.source || !r.source.trim()) {
      errors.push(`Search result [${i}] is missing source URL`);
    }
    if (!r.title || !r.title.trim()) {
      errors.push(`Search result [${i}] is missing title`);
    }
    if (!r.content || r.content.length === 0) {
      errors.push(`Search result [${i}] has no content blocks`);
    }
    for (let bi = 0; bi < (r.content || []).length; bi++) {
      const block = r.content[bi];
      if (block.type !== 'text') {
        errors.push(
          `Search result [${i}] content block [${bi}] must be type "text"`,
        );
      }
      if (!block.text || !block.text.trim()) {
        errors.push(
          `Search result [${i}] content block [${bi}] has empty text`,
        );
      }
    }
  }

  return errors;
}
