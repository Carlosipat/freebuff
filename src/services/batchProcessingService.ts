/**
 * batchProcessingService.ts — Puter.js Message Batches API equivalent
 *
 * Since Puter.js doesn't have a native Message Batches API, this service
 * implements client-side batch processing: multiple puter.ai.chat() calls
 * are dispatched concurrently with a configurable concurrency limit.
 *
 * The lifecycle mirrors Anthropic's Message Batches API:
 *   submitBatch()  → in_progress → ended → getBatchResults()
 *   cancelBatch()  → canceling → ended
 *   listBatches()  → view all batches
 *   waitForCompletion() → poll until ended
 *
 * Key differences from Anthropic's API (by design):
 * - Batch processing is entirely client-side (no server-side queue)
 * - There is no 50% cost reduction (Puter is user-pays)
 * - Results are stored in-memory only (not persisted server-side for 29 days)
 * - Concurrency is controlled client-side (default: 5 parallel requests)
 * - All processing happens immediately, not asynchronously in a queue
 *
 * @see https://docs.anthropic.com/en/docs/build-with-claude/batch-processing
 */

import { chatNonStreaming } from './aiService';
import type {
  MessageBatch,
  BatchRequest,
  BatchResult,
  BatchSubmitConfig,
  BatchCallbacks,
  BatchProcessingStatus,
  BatchResultType,
} from '@/types';
import { generateId } from '@/utils/helpers';

// ─── In-Memory Batch Store ───
// Stores all active and completed batches during the session.
// Batches are cleared on page reload (no persistence, unlike Anthropic's 29-day retention).
const _batches = new Map<string, MessageBatch>();

// ─── Active Abort Controllers ───
// Tracks abort controllers by batch ID so cancelBatch() can abort in-flight requests.
const _abortControllers = new Map<string, AbortController>();

// ─── Processing Trackers ───
// Tracks which batches are currently being processed to prevent duplicate submissions.
const _processingBatches = new Set<string>();

// ─── Default Configuration ───
const DEFAULT_CONCURRENCY = 5;
const BATCH_EXPIRY_HOURS = 24;

// ─── Batch ID Generation ───
// Mimics Anthropic's "msgbatch_" prefix for recognizability.
function generateBatchId(): string {
  return `msgbatch_${generateId()}`;
}

// ─── ISO Timestamp Helper ───
function nowISO(): string {
  return new Date().toISOString();
}

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

// ─── Private: Process Batch Requests ───

/**
 * Process a single batch request and return a BatchResult.
 * Maps to Anthropic's individual message creation within a batch.
 */
async function processSingleRequest(
  request: BatchRequest,
  signal: AbortSignal,
  timeoutMs: number = 120000,
): Promise<BatchResult> {
  const startTime = Date.now();

  try {
    // Build messages array with system content injected as [System instruction] user message.
    // Puter.js doesn't support system role natively — the normalizePuterMessages pattern
    // converts system messages to user messages with a [System instruction] prefix.
    // We inject system content directly into the messages array at the start so
    // Puter's API receives it as a formatted user message.
    let messages = request.params.messages;
    if (request.params.system) {
      let systemText: string;
      if (typeof request.params.system === 'string') {
        systemText = request.params.system;
      } else if (Array.isArray(request.params.system)) {
        systemText = request.params.system
          .filter((b: any) => b.type === 'text')
          .map((b: any) => b.text)
          .join('\n');
      } else {
        systemText = '';
      }
      if (systemText) {
        messages = [
          { role: 'user', content: `[System instruction]\n${systemText}` },
          ...request.params.messages,
        ];
      }
    }

    // Call the AI (non-streaming for batched requests)
    const response = await chatNonStreaming(messages, {
      model: request.params.model,
      max_tokens: request.params.max_tokens || 4096,
      temperature: request.params.temperature,
      signal,
      timeoutMs,
    });

    const duration = Date.now() - startTime;

    return {
      custom_id: request.custom_id,
      result: {
        type: 'succeeded',
        message: response,
      },
      processedAt: Date.now(),
    };
  } catch (err: any) {
    // Check if aborted (canceled)
    if (signal.aborted) {
      return {
        custom_id: request.custom_id,
        result: {
          type: 'canceled',
          error: {
            type: 'canceled_error',
            message: 'Request was canceled by the user',
          },
        },
        processedAt: Date.now(),
      };
    }

    // Check for timeout (expired)
    const msg = (err?.message || '').toLowerCase();
    const isTimeout = msg.includes('timeout') || Date.now() - startTime >= timeoutMs;
    if (isTimeout) {
      return {
        custom_id: request.custom_id,
        result: {
          type: 'expired',
          error: {
            type: 'expired_error',
            message: `Request exceeded ${timeoutMs}ms timeout`,
          },
        },
        processedAt: Date.now(),
      };
    }

    // Categorize the error (similar to Anthropic's error types)
    const errMsg = err?.message || 'Unknown error';
    const isInvalid = msg.includes('invalid') || msg.includes('bad request') || msg.includes('validation');
    return {
      custom_id: request.custom_id,
      result: {
        type: 'errored',
        error: {
          type: isInvalid ? 'invalid_request_error' : 'server_error',
          message: errMsg.slice(0, 500),
        },
      },
      processedAt: Date.now(),
    };
  }
}

/**
 * Process batch requests with concurrency control.
 * Manages the lifecycle: submits individual requests in chunks,
 * tracks each request's status, and updates the batch as requests complete.
 */
async function processBatchRequests(
  batch: MessageBatch,
  requests: BatchRequest[],
  signal: AbortSignal,
  concurrency: number,
  callbacks?: BatchCallbacks,
): Promise<void> {
  const results: BatchResult[] = [];
  let nextIdx = 0;
  const total = requests.length;

  // Track per-request abort signals
  // When the batch is canceled, all active requests are aborted
  const requestControllers = new Map<number, AbortController>();

  async function processChunk(): Promise<void> {
    while (nextIdx < total && !signal.aborted) {
      const idx = nextIdx++;
      const request = requests[idx];

      // Create an abort controller for this individual request
      const requestController = new AbortController();
      requestControllers.set(idx, requestController);

      // Merge batch signal with request signal
      const combinedSignal = combineAbortSignals(signal, requestController.signal);

      try {
        // Mark as processing in the batch counts
        updateBatchCounts(batch);

        // Process the request
        const result = await processSingleRequest(request, combinedSignal);

        // Store result
        results.push(result);

        // Update batch counts based on result
        updateBatchCountsForResult(batch, result);

        // Notify callbacks
        if (result.result.type === 'succeeded') {
          callbacks?.onRequestComplete?.(result);
        } else {
          callbacks?.onRequestError?.(request.custom_id, result.result.error?.message || 'Unknown error');
        }
        callbacks?.onProgress?.({ ...batch.request_counts });
      } finally {
        requestControllers.delete(idx);
      }
    }
  }

  // Run chunks in parallel up to the concurrency limit
  const workers: Promise<void>[] = [];
  for (let i = 0; i < concurrency; i++) {
    workers.push(processChunk());
  }

  try {
    await Promise.all(workers);
  } catch (err) {
    // Individual request errors are caught in processSingleRequest.
    // Unexpected errors here indicate a bug in the worker/chunk logic.
    console.warn('[batchProcessing] Unexpected error in batch worker pool:', err instanceof Error ? err.message : String(err));
  }

  // Handle canceled requests (requests that were never started)
  if (signal.aborted) {
    // Mark all unprocessed requests as canceled
    for (const request of requests) {
      if (!results.find(r => r.custom_id === request.custom_id)) {
        results.push({
          custom_id: request.custom_id,
          result: {
            type: 'canceled',
            error: {
              type: 'canceled_error',
              message: 'Batch was canceled before this request could be processed',
            },
          },
          processedAt: Date.now(),
        });
        batch.request_counts.canceled++;
        batch.request_counts.processing--;
      }
    }
  }

  // Finalize batch with all results
  batch.results = results;
  batch.processing_status = 'ended';
  batch.ended_at = nowISO();

  // Notify completion
  callbacks?.onBatchComplete?.(batch);
  callbacks?.onProgress?.({ ...batch.request_counts });
}

/**
 * Update batch counts when a request starts processing.
 */
function updateBatchCounts(batch: MessageBatch): void {
  batch.request_counts.processing++;
}

/**
 * Update batch counts based on a completed result.
 */
function updateBatchCountsForResult(batch: MessageBatch, result: BatchResult): void {
  batch.request_counts.processing = Math.max(0, batch.request_counts.processing - 1);

  switch (result.result.type) {
    case 'succeeded':
      batch.request_counts.succeeded++;
      break;
    case 'errored':
      batch.request_counts.errored++;
      break;
    case 'canceled':
      batch.request_counts.canceled++;
      break;
    case 'expired':
      batch.request_counts.expired++;
      break;
  }
}

/**
 * Combine two AbortSignals into one.
 * If either signal aborts, the combined signal aborts.
 */
function combineAbortSignals(
  ...signals: (AbortSignal | undefined)[]
): AbortSignal {
  const controller = new AbortController();

  for (const signal of signals) {
    if (!signal) continue;
    if (signal.aborted) {
      controller.abort(signal.reason);
      return controller.signal;
    }
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }

  return controller.signal;
}

/**
 * Check if a batch has expired (older than BATCH_EXPIRY_HOURS).
 */
function isBatchExpired(batch: MessageBatch): boolean {
  const created = new Date(batch.created_at).getTime();
  return Date.now() - created > BATCH_EXPIRY_HOURS * 60 * 60 * 1000;
}

// ─── Public API ───

/**
 * Submit a batch of AI requests for concurrent processing.
 * Puter.js equivalent of Anthropic's POST /v1/messages/batches.
 *
 * All requests are processed client-side with a configurable concurrency limit.
 * Returns a MessageBatch object immediately with processing_status 'in_progress'.
 * Processing happens in the background — poll with getBatch() or use waitForCompletion().
 *
 * @example
 * const batch = await submitBatch({
 *   label: 'My batch',
 *   requests: [{
 *     custom_id: 'req-1',
 *     params: {
 *       model: 'claude-opus-4-8',
 *       max_tokens: 1024,
 *       messages: [{ role: 'user', content: 'Hello' }],
 *     },
 *   }],
 *   concurrency: 3,
 * });
 * const results = await waitForCompletion(batch.id);
 */
export async function submitBatch(
  config: BatchSubmitConfig,
  callbacks?: BatchCallbacks,
): Promise<MessageBatch> {
  const {
    requests,
    label,
    concurrency = DEFAULT_CONCURRENCY,
    retry_expired = false,
  } = config;

  if (!requests || requests.length === 0) {
    throw new Error('Batch must contain at least one request');
  }

  if (requests.length > 100000) {
    throw new Error('Batch cannot contain more than 100,000 requests');
  }

  // Validate custom_ids are unique
  const seenIds = new Set<string>();
  for (const req of requests) {
    if (seenIds.has(req.custom_id)) {
      throw new Error(`Duplicate custom_id: ${req.custom_id}. Each request must have a unique custom_id.`);
    }
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(req.custom_id)) {
      throw new Error(
        `Invalid custom_id: "${req.custom_id}". Must be 1–64 characters, alphanumeric, hyphens, underscores only.`,
      );
    }
    seenIds.add(req.custom_id);
  }

  // Validate each request has max_tokens >= 1
  for (const req of requests) {
    if (req.params.max_tokens !== undefined && req.params.max_tokens < 1) {
      throw new Error(
        `Request "${req.custom_id}" has invalid max_tokens: ${req.params.max_tokens}. Must be at least 1.`,
      );
    }
  }

  const batchId = generateBatchId();
  const now = nowISO();

  const batch: MessageBatch = {
    id: batchId,
    type: 'message_batch',
    label,
    processing_status: 'in_progress',
    request_counts: {
      processing: 0,
      succeeded: 0,
      errored: 0,
      canceled: 0,
      expired: 0,
    },
    ended_at: null,
    created_at: now,
    expires_at: hoursFromNow(BATCH_EXPIRY_HOURS),
    cancel_initiated_at: null,
    results: [],
    concurrency,
    retry_expired,
  };

  // Register the batch
  _batches.set(batchId, batch);
  _processingBatches.add(batchId);

  // Create abort controller for this batch
  const abortController = new AbortController();
  _abortControllers.set(batchId, abortController);

  // Process in background (fire and forget — caller can poll for status)
  processBatchRequests(batch, requests, abortController.signal, concurrency, callbacks)
    .catch((err) => {
      console.error(`[batchProcessing] Batch ${batchId} processing error:`, err?.message);
    })
    .finally(() => {
      _processingBatches.delete(batchId);
      _abortControllers.delete(batchId);
    });

  return batch;
}

/**
 * Get the current status and results of a batch.
 * Puter.js equivalent of Anthropic's GET /v1/messages/batches/{batch_id}.
 *
 * Poll this method to track batch progress.
 * When processing_status is 'ended', results are available.
 *
 * @example
 * const status = getBatch(batchId);
 * if (status.processing_status === 'ended') {
 *   console.log('Batch complete!', status.results);
 * }
 */
export function getBatch(batchId: string): MessageBatch | null {
  return _batches.get(batchId) || null;
}

/**
 * Wait for a batch to complete by polling.
 * Puter.js equivalent of Anthropic's retrieve-and-poll pattern.
 *
 * Polls every `intervalMs` milliseconds until processing_status is 'ended'.
 * Returns the completed MessageBatch with all results.
 *
 * @example
 * const completed = await waitForCompletion('msgbatch_abc123');
 * for (const result of completed.results) {
 *   if (result.result.type === 'succeeded') {
 *     console.log(result.custom_id, result.result.message);
 *   }
 * }
 */
export async function waitForCompletion(
  batchId: string,
  intervalMs: number = 1000,
  timeoutMs: number = 300000, // 5 minutes max wait
): Promise<MessageBatch> {
  const batch = _batches.get(batchId);
  if (!batch) {
    throw new Error(`Batch not found: ${batchId}`);
  }

  // If already ended, return immediately
  if (batch.processing_status === 'ended') {
    return batch;
  }

  const startTime = Date.now();

  return new Promise<MessageBatch>((resolve, reject) => {
    const poll = setInterval(() => {
      const current = _batches.get(batchId);
      if (!current) {
        clearInterval(poll);
        reject(new Error(`Batch not found: ${batchId}`));
        return;
      }

      if (current.processing_status === 'ended') {
        clearInterval(poll);
        resolve(current);
        return;
      }

      // Timeout check
      if (Date.now() - startTime > timeoutMs) {
        clearInterval(poll);
        reject(new Error(`Wait for batch ${batchId} timed out after ${timeoutMs}ms`));
        return;
      }
    }, intervalMs);
  });
}

/**
 * List all batches created in this session.
 * Puter.js equivalent of Anthropic's GET /v1/messages/batches.
 *
 * Returns batches sorted by creation time (newest first).
 * Expired batches are still listed but have processing_status 'ended'.
 *
 * @example
 * const batches = listBatches();
 * batches.forEach(b => console.log(b.id, b.processing_status));
 */
export function listBatches(): MessageBatch[] {
  return Array.from(_batches.values())
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

/**
 * Cancel a running batch.
 * Puter.js equivalent of Anthropic's POST /v1/messages/batches/{batch_id}/cancel.
 *
 * Aborts all in-flight requests. Already completed requests are preserved in results.
 * Unprocessed requests are marked as 'canceled' in the results.
 * Returns the updated batch with processing_status 'canceling' immediately.
 * Use waitForCompletion() to wait until processing_status is 'ended'.
 *
 * @example
 * const batch = cancelBatch('msgbatch_abc123');
 * console.log(batch.processing_status); // 'canceling'
 * const completed = await waitForCompletion(batch.id);
 * console.log(completed.processing_status); // 'ended'
 */
export function cancelBatch(batchId: string): MessageBatch | null {
  const batch = _batches.get(batchId);
  if (!batch) return null;

  // Can only cancel batches that are in_progress
  if (batch.processing_status !== 'in_progress') {
    return batch;
  }

  // Mark as canceling
  batch.processing_status = 'canceling';
  batch.cancel_initiated_at = nowISO();

  // Abort in-flight requests
  const controller = _abortControllers.get(batchId);
  if (controller) {
    controller.abort();
  }

  return batch;
}

/**
 * Delete a batch from the in-memory store.
 * Puter.js equivalent of Anthropic's DELETE /v1/messages/batches/{batch_id}.
 *
 * First cancels the batch if it's still processing.
 * Returns true if the batch was deleted, false if not found.
 *
 * @example
 * const deleted = deleteBatch('msgbatch_abc123');
 */
export function deleteBatch(batchId: string): boolean {
  const batch = _batches.get(batchId);
  if (!batch) return false;

  // Cancel if still processing
  if (batch.processing_status === 'in_progress') {
    cancelBatch(batchId);
  }

  return _batches.delete(batchId);
}

/**
 * Get the results of a completed batch.
 * Puter.js equivalent of Anthropic's streaming results retrieval.
 *
 * Returns results sorted by custom_id for consistent ordering.
 * Throws if the batch is still processing — use waitForCompletion() first.
 *
 * @example
 * const results = getBatchResults('msgbatch_abc123');
 * for (const r of results) {
 *   switch (r.result.type) {
 *     case 'succeeded': handleSuccess(r.custom_id, r.result.message!); break;
 *     case 'errored': handleError(r.custom_id, r.result.error); break;
 *   }
 * }
 */
export function getBatchResults(batchId: string): BatchResult[] {
  const batch = _batches.get(batchId);
  if (!batch) {
    throw new Error(`Batch not found: ${batchId}`);
  }
  if (batch.processing_status !== 'ended') {
    throw new Error(`Batch ${batchId} has not ended yet (status: ${batch.processing_status})`);
  }
  // Sort by custom_id for consistent ordering
  return [...batch.results].sort((a, b) => a.custom_id.localeCompare(b.custom_id));
}

/**
 * Check if the batch processing service is available.
 * Always returns true — the service runs entirely client-side.
 */
export function isBatchProcessingAvailable(): boolean {
  return true;
}

/**
 * Clean up expired batches from memory.
 * Puter.js equivalent of Anthropic's 29-day retention cleanup.
 * We clean up after BATCH_EXPIRY_HOURS (24 hours) instead.
 *
 * Call this periodically or on app shutdown.
 */
export function cleanupExpiredBatches(): void {
  const now = Date.now();
  for (const [id, batch] of _batches) {
    if (isBatchExpired(batch)) {
      _batches.delete(id);
    }
  }
}

// ─── Utility for Building Batch Requests ───

/**
 * Build a BatchRequest from simple parameters.
 * Convenience helper for constructing batch requests programmatically.
 *
 * @example
 * const request = buildBatchRequest('req-1', 'Translate this to French', {
 *   model: 'claude-opus-4-8',
 *   system: 'You are a translator.',
 * });
 */
export function buildBatchRequest(
  customId: string,
  userMessage: string,
  params?: Partial<BatchRequest['params']>,
): BatchRequest {
  return {
    custom_id: customId,
    params: {
      messages: [{ role: 'user', content: userMessage }],
      model: params?.model,
      max_tokens: params?.max_tokens,
      temperature: params?.temperature,
      system: params?.system,
      reasoning_effort: params?.reasoning_effort,
      webSearch: params?.webSearch,
    },
  };
}


