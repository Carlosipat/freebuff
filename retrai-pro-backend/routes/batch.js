/**
 * routes/batch.js — Batch Processing API
 *
 * POST /api/batch
 *   Body: { requests: Array<{ id, model?, max_tokens?, messages }> }
 *   Response: { batchId: string }
 *
 * GET /api/batch/:id
 *   Response: { status, requests, results }
 *
 * Processes multiple AI requests in sequence. Results are stored in memory
 * (in a Map). For production, replace with Redis or a database.
 */

const express = require('express');
const router = express.Router();
const crypto = require('crypto');

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const DEFAULT_MODEL = 'claude-sonnet-4-20250514';
const DEFAULT_MAX_TOKENS = 1024;

// In-memory batch store (replace with Redis in production)
const batches = new Map();

// Clean up completed batches older than 1 hour
setInterval(() => {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [id, batch] of batches) {
    if (batch.completedAt && batch.completedAt < cutoff) {
      batches.delete(id);
    }
  }
}, 5 * 60 * 1000);

/**
 * Process a single chat request through Anthropic's API.
 */
async function processRequest(request) {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: request.model || DEFAULT_MODEL,
      max_tokens: request.max_tokens || DEFAULT_MAX_TOKENS,
      messages: request.messages,
    }),
    signal: AbortSignal.timeout(60000),
  });

  if (!response.ok) {
    const error = await response.text().catch(() => 'Unknown error');
    throw new Error(`API returned ${response.status}: ${error.slice(0, 200)}`);
  }

  const data = await response.json();
  return data.content?.[0]?.text || '';
}

/**
 * Process all requests in a batch sequentially and update the batch store.
 */
async function processBatch(batchId, requests) {
  const batch = batches.get(batchId);
  if (!batch) return;

  batch.status = 'processing';

  for (let i = 0; i < requests.length; i++) {
    const req = requests[i];
    try {
      const result = await processRequest(req);
      batch.results.push({ id: req.id, result, error: null });
      batch.progress = Math.round(((i + 1) / requests.length) * 100);
    } catch (err) {
      batch.results.push({
        id: req.id,
        result: null,
        error: err?.message || 'Processing failed',
      });
    }
  }

  batch.status = 'completed';
  batch.completedAt = Date.now();
}

// ─── Submit a batch ───

router.post('/', (req, res) => {
  try {
    const { requests } = req.body;

    if (!Array.isArray(requests) || requests.length === 0) {
      return res.status(400).json({ error: 'Array of requests is required' });
    }

    if (requests.length > 50) {
      return res.status(400).json({ error: 'Maximum 50 requests per batch' });
    }

    // Validate each request
    for (const r of requests) {
      if (!r.id || typeof r.id !== 'string') {
        return res.status(400).json({ error: 'Each request must have a string "id"' });
      }
      if (!Array.isArray(r.messages) || r.messages.length === 0) {
        return res.status(400).json({ error: `Request "${r.id}" must have messages array` });
      }
    }

    const batchId = crypto.randomUUID();
    const batch = {
      id: batchId,
      status: 'pending',
      progress: 0,
      total: requests.length,
      requests: requests.map(r => ({ id: r.id, model: r.model })),
      results: [],
      createdAt: Date.now(),
      completedAt: null,
    };

    batches.set(batchId, batch);

    // Process asynchronously
    processBatch(batchId, requests).catch(err => {
      console.error(`[batch] Batch ${batchId} processing error:`, err?.message);
      const b = batches.get(batchId);
      if (b) {
        b.status = 'error';
        b.error = err?.message || 'Unknown error';
      }
    });

    res.json({ batchId, status: 'pending' });
  } catch (err) {
    console.error('[batch] Submit error:', err?.message || String(err));
    res.status(500).json({ error: err?.message || 'Failed to submit batch' });
  }
});

// ─── Check batch status ───

router.get('/:id', (req, res) => {
  const batch = batches.get(req.params.id);
  if (!batch) {
    return res.status(404).json({ error: 'Batch not found' });
  }

  res.json({
    id: batch.id,
    status: batch.status,
    progress: batch.progress,
    total: batch.total,
    results: batch.results,
    createdAt: batch.createdAt,
    completedAt: batch.completedAt,
    error: batch.error || null,
  });
});

module.exports = router;
