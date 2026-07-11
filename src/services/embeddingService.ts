/**
 * embeddingService.ts — Client-Side Text Embeddings via Transformers.js
 *
 * Generates real vector embeddings in the browser using Transformers.js.
 * No backend or API key needed — the model runs locally via ONNX runtime.
 * Uses a small, efficient model (all-MiniLM-L6-v2) for 384-dimensional embeddings.
 *
 * Features:
 * - getEmbedding(text): Generate a single embedding vector
 * - getEmbeddings(texts): Batch generate multiple embeddings
 * - cosineSimilarity(a, b): Compare two vectors
 * - semanticSearch(query, documents, topK): Rank documents by semantic relevance
 * - Lazy model loading (first call triggers download)
 */



// ─── Types ───

export interface EmbeddingResult {
  /** The embedding vector (array of numbers) */
  vector: number[];
  /** Dimensionality of the embedding model */
  dimensions: number;
  /** Time taken to generate the embedding in ms */
  durationMs: number;
}

export interface SemanticSearchResult {
  /** The document text */
  document: string;
  /** Cosine similarity score (0 to 1, higher = more similar) */
  similarity: number;
  /** Index in the original documents array */
  index: number;
}

/** Default model: small, fast, good quality for semantic similarity */
const DEFAULT_MODEL = 'Xenova/all-MiniLM-L6-v2';

/** Embedding dimensions for the default model */
const DEFAULT_DIMENSIONS = 384;

/** Maximum characters per text chunk (to avoid OOM on large documents) */
const MAX_CHUNK_LENGTH = 8000;

// ─── State ───

/** Lazy-loaded Transformers.js pipeline singleton */
let _pipeline: any = null;

/** Loading promise to avoid concurrent initialization */
let _loadingPromise: Promise<any> | null = null;

/** Whether the model has been loaded */
let _isLoaded = false;

/** Subscribers notified when model loads/unloads */
const _subscribers = new Set<(loaded: boolean) => void>();

// ─── Public API ───

/**
 * Check whether the embedding model has been loaded into memory.
 */
export function isEmbeddingModelLoaded(): boolean {
  return _isLoaded;
}

/**
 * Subscribe to model load/unload events.
 * Returns an unsubscribe function.
 */
export function onEmbeddingModelReady(fn: (loaded: boolean) => void): () => void {
  _subscribers.add(fn);
  // Immediately notify with current state
  if (_isLoaded) fn(true);
  return () => { _subscribers.delete(fn); };
}

/**
 * Preload the embedding model into memory.
 * Useful to call during app idle time to avoid a delay on first use.
 * Safe to call multiple times — subsequent calls are no-ops.
 */
export async function preloadEmbeddingModel(): Promise<void> {
  await getPipeline();
}

/**
 * Unload the embedding model from memory to free resources.
 * The model will be re-loaded on the next call to getEmbedding().
 */
export function unloadEmbeddingModel(): void {
  _pipeline = null;
  _isLoaded = false;
  _loadingPromise = null;
  _notifySubscribers();
}

/**
 * Generate an embedding vector for a single text string.
 *
 * @param text - The text to embed (max 8000 chars)
 * @returns The embedding vector with metadata
 */
export async function getEmbedding(text: string): Promise<EmbeddingResult> {
  const startTime = performance.now();
  const pipeline = await getPipeline();
  const truncated = text.slice(0, MAX_CHUNK_LENGTH);

  const result = await pipeline(truncated, {
    pooling: 'mean',
    normalize: true,
  });

  const vector = Array.from(result.data) as number[];

  return {
    vector,
    dimensions: vector.length,
    durationMs: Math.round(performance.now() - startTime),
  };
}

/**
 * Generate embedding vectors for multiple texts in batch.
 * More efficient than calling getEmbedding() repeatedly because
 * Transformers.js can batch-process texts internally.
 *
 * @param texts - Array of texts to embed
 * @returns Array of embedding results in the same order
 */
export async function getEmbeddings(texts: string[]): Promise<EmbeddingResult[]> {
  if (texts.length === 0) return [];

  const startTime = performance.now();
  const pipeline = await getPipeline();

  const truncated = texts.map(t => t.slice(0, MAX_CHUNK_LENGTH));

  const results = await pipeline(truncated, {
    pooling: 'mean',
    normalize: true,
  });

  // results.data is a flat Float32Array; we need to split by dimensions
  const dims = results.dims?.[1] || DEFAULT_DIMENSIONS;
  const durationMs = Math.round(performance.now() - startTime);

  const embeddings: EmbeddingResult[] = [];
  for (let i = 0; i < truncated.length; i++) {
    const start = i * dims;
    const end = start + dims;
    const vector = Array.from(results.data.slice(start, end)) as number[];
    embeddings.push({ vector, dimensions: dims, durationMs });
  }

  return embeddings;
}

/**
 * Compute cosine similarity between two vectors.
 * Returns a value between -1 (opposite) and 1 (identical).
 *
 * @throws If vectors have different lengths
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(
      `Vector dimension mismatch: ${a.length} vs ${b.length}. ` +
      'Both vectors must have the same number of dimensions.',
    );
  }

  let dotProduct = 0;
  let magnitudeA = 0;
  let magnitudeB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    magnitudeA += a[i] * a[i];
    magnitudeB += b[i] * b[i];
  }

  const denom = Math.sqrt(magnitudeA) * Math.sqrt(magnitudeB);
  if (denom === 0) return 0;

  return dotProduct / denom;
}

/**
 * Search through documents to find the most semantically similar
 * to the given query.
 *
 * @param query - The search query text
 * @param documents - Array of document texts to search through
 * @param topK - Number of top results to return (default: 3)
 * @returns Array of results sorted by similarity (highest first)
 */
export async function semanticSearch(
  query: string,
  documents: string[],
  topK: number = 3,
): Promise<SemanticSearchResult[]> {
  if (documents.length === 0) return [];
  if (!query.trim()) {
    return documents.slice(0, topK).map((doc, i) => ({
      document: doc,
      similarity: 0,
      index: i,
    }));
  }

  const k = Math.max(1, Math.min(topK, documents.length));

  // Get query embedding
  const queryResult = await getEmbedding(query);

  // Get document embeddings in batch
  const docResults = await getEmbeddings(documents);

  // Compute similarities
  const similarities: SemanticSearchResult[] = docResults.map((docResult, i) => ({
    document: documents[i],
    similarity: cosineSimilarity(queryResult.vector, docResult.vector),
    index: i,
  }));

  // Sort by similarity descending, take top K
  return similarities
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, k);
}

// ─── Internal ───

/**
 * Get or initialize the Transformers.js pipeline singleton.
 * Lazy-loaded on first call — subsequent calls return the cached instance.
 */
async function getPipeline(): Promise<any> {
  if (_pipeline) return _pipeline;

  if (_loadingPromise) return _loadingPromise;

  _loadingPromise = (async () => {
    try {
      const mod = await import('@xenova/transformers');
      const pipeFn = (mod as any).pipeline;

      // Use remote model — Transformers.js handles downloading and caching
      const pipe = await pipeFn('feature-extraction', DEFAULT_MODEL);

      _pipeline = pipe;
      _isLoaded = true;
      _notifySubscribers();
      return pipe;
    } catch (err) {
      _loadingPromise = null;
      throw err;
    }
  })();

  return _loadingPromise;
}

/** Notify all subscribers of model load/unload state change */
function _notifySubscribers(): void {
  for (const fn of _subscribers) {
    try { fn(_isLoaded); } catch { /* subscriber error — skip */ }
  }
}
