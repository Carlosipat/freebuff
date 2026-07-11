/**
 * routes/embeddings.js — Text Embeddings API
 *
 * POST /api/embeddings
 *   Body: { text: string }
 *   Response: { embedding: number[], dimensions: number, model: string }
 *
 * POST /api/embeddings/batch
 *   Body: { texts: string[] }
 *   Response: { embeddings: Array<{ embedding, dimensions }>, model: string }
 *
 * Uses Anthropic's Claude API with a structured prompt to generate
 * pseudo-embeddings. For production, use a real embedding model
 * (text-embedding-3-small, voyage-2) or the client-side Transformers.js
 * approach that runs entirely in the browser.
 */

const express = require('express');
const router = express.Router();

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const EMBEDDING_MODEL = 'claude-3-5-sonnet-20241022';
const EMBEDDING_DIMS = 384;
const MAX_TEXT_LENGTH = 4000;

/**
 * Generate a pseudo-embedding vector for a single text using Claude.
 * Note: This uses a prompt-based approach — not a real embedding model.
 * For production, prefer Transformers.js (client-side) or a dedicated
 * embedding API.
 */
async function generateEmbedding(text) {
  if (!ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY not configured');
  }

  const truncated = text.slice(0, MAX_TEXT_LENGTH);

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      max_tokens: 4096,
      system: 'You are an embedding generator. Respond with ONLY a valid JSON array of 384 numbers between -1 and 1. No explanation, no markdown, no code block — just the raw JSON array.',
      messages: [{
        role: 'user',
        content: `Generate a semantic embedding vector for this text:\n\n${truncated}`,
      }],
    }),
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    const error = await response.text().catch(() => 'Unknown error');
    throw new Error(`Anthropic API returned ${response.status}: ${error.slice(0, 200)}`);
  }

  const data = await response.json();
  const content = data.content?.[0]?.text || '';

  // Parse the JSON array from the response — strip any markdown code block wrappers first
  const cleaned = content
    .replace(/```(?:json)?\s*/gi, '')
    .replace(/\s*```/g, '')
    .trim();
  const jsonMatch = cleaned.match(/\[[\s\S]*?\]/);
  if (!jsonMatch) {
    throw new Error('Could not parse embedding from model response');
  }

  const embedding = JSON.parse(jsonMatch[0]);
  if (!Array.isArray(embedding) || embedding.length !== EMBEDDING_DIMS) {
    throw new Error(`Invalid embedding: expected ${EMBEDDING_DIMS} dimensions, got ${embedding?.length}`);
  }

  return embedding;
}

// ─── Single text embedding ───

router.post('/', async (req, res) => {
  try {
    const { text } = req.body;

    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Text is required' });
    }

    const embedding = await generateEmbedding(text);

    res.json({
      embedding,
      dimensions: EMBEDDING_DIMS,
      model: EMBEDDING_MODEL,
      text: text.slice(0, 200),
    });
  } catch (err) {
    console.error('[embeddings] Error:', err?.message || String(err));
    res.status(500).json({ error: err?.message || 'Embedding generation failed' });
  }
});

// ─── Batch embeddings ───

router.post('/batch', async (req, res) => {
  try {
    const { texts } = req.body;

    if (!Array.isArray(texts) || texts.length === 0) {
      return res.status(400).json({ error: 'Array of texts is required' });
    }

    if (texts.length > 20) {
      return res.status(400).json({ error: 'Maximum 20 texts per batch request' });
    }

    const embeddings = await Promise.all(
      texts.map(text => generateEmbedding(text))
    );

    res.json({
      embeddings: embeddings.map(embedding => ({ embedding, dimensions: EMBEDDING_DIMS })),
      count: embeddings.length,
      model: EMBEDDING_MODEL,
    });
  } catch (err) {
    console.error('[embeddings] Batch error:', err?.message || String(err));
    res.status(500).json({ error: err?.message || 'Batch embedding generation failed' });
  }
});

module.exports = router;
