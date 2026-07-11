/**
 * routes/search.js — Web Search API
 *
 * POST /api/search
 *   Body: { query: string, limit?: number }
 *   Response: { results: Array<{ title, url, snippet, date? }> }
 *
 * Uses SerpAPI if configured, otherwise falls back to a hint
 * telling the frontend to use Puter's built-in web_search.
 */

const express = require('express');
const router = express.Router();

const SERPAPI_KEY = process.env.SERPAPI_KEY;
const SERPAPI_BASE = 'https://serpapi.com/search';

router.post('/', async (req, res) => {
  try {
    const { query, limit = 5 } = req.body;

    if (!query || typeof query !== 'string' || !query.trim()) {
      return res.status(400).json({ error: 'Query is required' });
    }

    const clampedLimit = Math.max(1, Math.min(limit, 20));

    // ─── Option 1: SerpAPI (recommended) ───
    if (SERPAPI_KEY) {
      const params = new URLSearchParams({
        q: query.trim(),
        api_key: SERPAPI_KEY,
        num: String(clampedLimit),
        engine: 'google',
      });

      const response = await fetch(`${SERPAPI_BASE}?${params}`, {
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        throw new Error(`SerpAPI returned ${response.status}`);
      }

      const data = await response.json();
      const organic = data.organic_results || [];

      const results = organic.slice(0, clampedLimit).map(r => ({
        title: r.title || '',
        url: r.link || '',
        snippet: r.snippet || '',
        date: r.date || r.publication_date || null,
        source: r.source || '',
      }));

      return res.json({ results, total: results.length, engine: 'serpapi' });
    }

    // ─── Option 2: No search API configured — tell frontend to use Puter ───
    return res.status(501).json({
      error: 'No search API configured',
      hint: 'Set SERPAPI_KEY in environment, or use the frontend\'s built-in Puter web_search',
      results: [],
      total: 0,
    });
  } catch (err) {
    console.error('[search] Error:', err?.message || String(err));
    res.status(500).json({
      error: err?.message || 'Search failed',
      results: [],
      total: 0,
    });
  }
});

module.exports = router;
