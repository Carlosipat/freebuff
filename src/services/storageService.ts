/**
 * storageService.ts — KV/FS storage wrapper
 *
 * Rules:
 * 1. KV first, cache second (localStorage is cache only)
 * 2. All Puter KV/FS calls go through here
 */

import { getPuter } from './puter';
import type { FSItem } from '@/types';

function cacheKey(key: string): string {
  return '__cache_' + key;
}

function cacheSet(key: string, value: any): void {
  try {
    localStorage.setItem(cacheKey(key), JSON.stringify(value));
  } catch (e: any) {
    console.warn('Cache write failed:', e.message);
  }
}

function cacheGet(key: string): any | undefined {
  try {
    const v = localStorage.getItem(cacheKey(key));
    return v ? JSON.parse(v) : undefined;
  } catch {
    return undefined;
  }
}

function cacheDel(key: string): void {
  try {
    localStorage.removeItem(cacheKey(key));
  } catch {
    /* ignore */
  }
}

// ─── KV Operations ───

export async function kvGet(key: string): Promise<any> {
  const puter = getPuter();
  try {
    const value = await puter.kv.get(key);
    if (value !== undefined && value !== null) {
      cacheSet(key, value);
    }
    return value;
  } catch (err: any) {
    console.warn('KV get failed for', key, '- trying cache:', err.message);
    return cacheGet(key);
  }
}

export async function kvSet(key: string, value: any): Promise<any> {
  const puter = getPuter();
  try {
    const result = await puter.kv.set(key, value);
    cacheSet(key, value);
    return result;
  } catch (err: any) {
    console.warn('KV set failed for', key, '- saving to cache only:', err.message);
    cacheSet(key, value);
    throw err;
  }
}

export async function kvDel(key: string): Promise<void> {
  const puter = getPuter();
  try {
    await puter.kv.del(key);
    cacheDel(key);
  } catch (err: any) {
    console.warn('KV del failed for', key, ':', err.message);
    cacheDel(key);
    throw err;
  }
}

export async function kvList(pattern: string, returnValues?: boolean): Promise<any[]> {
  const puter = getPuter();
  try {
    return await puter.kv.list(pattern, !!returnValues);
  } catch (err: any) {
    console.warn('KV list failed for pattern', pattern, ':', err.message);
    return [];
  }
}

/**
 * Set a TTL (time-to-live) expiry on a KV key so it auto-deletes after N seconds.
 * Useful for session tokens, temporary caches, and ephemeral state.
 *
 * @example
 *   await kvSet('session', token);
 *   await kvExpire('session', 3600); // expires in 1 hour
 */
export async function kvExpire(key: string, ttlSeconds: number): Promise<void> {
  const puter = getPuter();
  try {
    await puter.kv.expire(key, ttlSeconds);
  } catch (err: any) {
    console.warn('KV expire failed for', key, ':', err.message);
  }
}

/**
 * Atomically increment a numeric KV value by a given amount.
 * If the key doesn't exist, it's initialized to 0 before incrementing.
 *
 * @example
 *   await kvIncr('counter', 1); // counter becomes 1
 *   await kvIncr('counter', 5); // counter becomes 6
 */
export async function kvIncr(key: string, amount: number = 1): Promise<number> {
  const puter = getPuter();
  try {
    return await puter.kv.incr(key, amount);
  } catch (err: any) {
    console.warn('KV incr failed for', key, ':', err.message);
    throw err;
  }
}

/**
 * Atomically decrement a numeric KV value by a given amount.
 * If the key doesn't exist, it's initialized to 0 before decrementing.
 *
 * @example
 *   await kvDecr('counter', 1); // counter becomes -1
 */
export async function kvDecr(key: string, amount: number = 1): Promise<number> {
  const puter = getPuter();
  try {
    return await puter.kv.decr(key, amount);
  } catch (err: any) {
    console.warn('KV decr failed for', key, ':', err.message);
    throw err;
  }
}

/**
 * Set a TTL (time-to-live) expiry on a KV key at a specific Unix timestamp.
 * The key will be auto-deleted at the given timestamp.
 *
 * @example
 *   await kvSet('token', 'abc');
 *   const tomorrow = Math.floor(Date.now() / 1000) + 86400;
 *   await kvExpireAt('token', tomorrow); // expires at midnight tomorrow
 */
export async function kvExpireAt(key: string, unixTimestampSeconds: number): Promise<void> {
  const puter = getPuter();
  try {
    await puter.kv.expireAt(key, unixTimestampSeconds);
  } catch (err: any) {
    console.warn('KV expireAt failed for', key, ':', err.message);
  }
}

/**
 * Delete all keys in the KV store for the current user/app context.
 * Use with caution — this is destructive and cannot be undone.
 */
export async function kvFlush(): Promise<void> {
  const puter = getPuter();
  try {
    await puter.kv.flush();
    // Clear local cache entries that might shadow KV keys
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('__cache_')) {
        localStorage.removeItem(k);
      }
    }
  } catch (err: any) {
    console.warn('KV flush failed:', err.message);
  }
}

// ─── Rate-limit helpers ───

/**
 * Check if an error is a Puter rate-limit / 503 Slow Down error.
 * These are transient and should be retried with backoff.
 */
function isRateLimitError(err: any): boolean {
  if (!err) return false;
  const status = err?.status ?? err?.statusCode ?? 0;
  const msg = (err?.message || '').toLowerCase();
  const isTransient = status === 503
    || status === 429
    || status === 409
    || msg.includes('slow down')
    || msg.includes('rate limit')
    || msg.includes('too many requests')
    || msg.includes('conflict')
    || msg.includes('signed batch')
    || msg.includes('batch operation');
  return isTransient;
}

/**
 * Global rate-limit cooldown tracker.
 * When we receive a 503 / Slow Down, we pause all FS writes briefly
 * so we don't keep hammering the API while it's recovering.
 */
const RATE_LIMIT_COOLDOWN_MS = 5_000; // 5 seconds
let _lastRateLimitAt = 0;

function isInCooldown(): boolean {
  return Date.now() - _lastRateLimitAt < RATE_LIMIT_COOLDOWN_MS;
}

function markRateLimited(): void {
  _lastRateLimitAt = Date.now();
}

/**
 * Pending writes cache for when FS is rate-limited.
 * Keys are FS paths, values are serializable content (strings).
 * On the next successful write, pending entries for the same path are cleared.
 */
const PENDING_WRITES_KEY = '__cache_fs_pending_writes';

function loadPendingWrites(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PENDING_WRITES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function savePendingWrites(writes: Record<string, string>): void {
  try {
    localStorage.setItem(PENDING_WRITES_KEY, JSON.stringify(writes));
  } catch {
    /* ignore */
  }
}

function addPendingWrite(path: string, content: string): void {
  const writes = loadPendingWrites();
  writes[path] = content;
  savePendingWrites(writes);
}

function removePendingWrite(path: string): void {
  const writes = loadPendingWrites();
  delete writes[path];
  savePendingWrites(writes);
}

/**
 * Flush all pending writes that were cached locally during rate-limiting.
 * Retries each write silently with exponential backoff.
 * Call this after a successful write to recover any writes that were skipped.
 */
export async function flushPendingWrites(): Promise<void> {
  const writes = loadPendingWrites();
  if (Object.keys(writes).length === 0) return;

  const puter = getPuter();
  const succeeded: string[] = [];

  for (const [path, content] of Object.entries(writes)) {
    try {
      await retryWithBackoff(() => puter.fs.write(path, content), { maxRetries: 2, baseDelayMs: 500 });
      succeeded.push(path);
    } catch {
      // Leave it in the cache for the next flush attempt
    }
  }

  // Remove only successfully written entries
  if (succeeded.length > 0) {
    const remaining = loadPendingWrites();
    for (const path of succeeded) {
      delete remaining[path];
    }
    savePendingWrites(remaining);
  }
}

/**
 * Retry a promise-returning function with exponential backoff, but only
 * for rate-limit / 503 errors. Other errors throw immediately.
 */
async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  options?: { maxRetries?: number; baseDelayMs?: number },
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 3;
  const baseDelayMs = options?.baseDelayMs ?? 1000;
  let lastError: any;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      if (!isRateLimitError(err) || attempt >= maxRetries) {
        throw err;
      }
      // Exponential backoff with jitter
      const delay = baseDelayMs * Math.pow(2, attempt) + Math.random() * 500;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  throw lastError;
}

// ─── FS Operations ───

export async function fsWrite(path: string, content: string | Blob | ArrayBuffer, options?: { dedupeName?: boolean; createMissingParents?: boolean; overwrite?: boolean }): Promise<any> {
  const puter = getPuter();

  // If we're in rate-limit cooldown, skip the write and cache it locally instead.
  // This prevents cascading failures while Puter recovers.
  if (isInCooldown()) {
    if (typeof content === 'string') {
      // Cache string content for later retry
      addPendingWrite(path, content);
    }
    throwRateLimitError('Write skipped due to recent rate-limit cooldown');
  }

  try {
    // Retry up to 3 times with exponential backoff for rate-limit errors
    const hasOptions = options && (options.dedupeName !== undefined || options.createMissingParents !== undefined || options.overwrite !== undefined);
    const result = await retryWithBackoff(() => hasOptions ? puter.fs.write(path, content, options) : puter.fs.write(path, content), { maxRetries: 3 });
    // On success, clear any pending write for this path
    removePendingWrite(path);
    // Fire-and-forget: try to flush any remaining pending writes from previous rate-limits
    flushPendingWrites().catch(() => {});
    return result;
  } catch (err: any) {
    if (isRateLimitError(err)) {
      markRateLimited();
      if (typeof content === 'string') {
        addPendingWrite(path, content);
      }
      // Rate-limit errors are transient; callers already handle them gracefully.
      // Don't log to console to avoid noise.
      throw err;
    }
    console.warn('FS write failed for', path, ':', err.message);
    throw err;
  }
}

function throwRateLimitError(message: string): never {
  const err = new Error(message);
  (err as any).status = 503;
  throw err;
}

function getParentDirectory(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length <= 1) return '.';
  return segments.slice(0, -1).join('/');
}

export async function fsEnsureDirectory(path: string): Promise<void> {
  const puter = getPuter();
  try {
    await puter.fs.mkdir(path, { recursive: true });
  } catch (err: any) {
    console.warn('FS mkdir failed for', path, ':', err.message);
    throw err;
  }
}

export async function fsRead(path: string, options?: { offset?: number; byte_count?: number }): Promise<Blob> {
  const puter = getPuter();
  try {
    const hasOptions = options && (options.offset !== undefined || options.byte_count !== undefined);
    return await (hasOptions ? puter.fs.read(path, options) : puter.fs.read(path));
  } catch (err: any) {
    // Expected for files that don't exist yet (e.g., profile_pic.png, compaction files, artifacts)
    // Suppress console noise for 404/not-found errors — callers handle these gracefully
    const msg = (err?.message || '').toLowerCase();
    const isNotFound = msg.includes('not found') || msg.includes('entry not found') || msg.includes('eexist') || err?.status === 404;
    if (!isNotFound) {
      console.warn('FS read failed for', path, ':', err.message);
    }
    throw err;
  }
}

export async function fsReadText(path: string, options?: { offset?: number; byte_count?: number }): Promise<string> {
  const blob = await fsRead(path, options);
  return await blob.text();
}

export async function fsDelete(path: string, options?: { recursive?: boolean; descendantsOnly?: boolean }): Promise<void> {
  const puter = getPuter();
  try {
    const hasOptions = options && (options.recursive !== undefined || options.descendantsOnly !== undefined);
    await (hasOptions ? puter.fs.delete(path, options) : puter.fs.delete(path));
  } catch (err: any) {
    console.warn('FS delete failed for', path, ':', err.message);
    throw err;
  }
}

// ─── User-scoped FS helpers ───
export function userFsPath(uid: string, relativePath: string): string {
  const normalized = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath;
  return `users/${uid}/${normalized}`;
}

export async function fsWriteUserFile(uid: string, relativePath: string, content: string | Blob | ArrayBuffer, options?: { dedupeName?: boolean; createMissingParents?: boolean; overwrite?: boolean }): Promise<any> {
  if (!uid) throw new Error('User must be authenticated to write user file');
  const fullPath = userFsPath(uid, relativePath);
  // Only ensure parent directory if not using createMissingParents (Puter handles it)
  if (!options?.createMissingParents) {
    const parentDir = getParentDirectory(fullPath);
    if (parentDir && parentDir !== '.' && parentDir !== fullPath) {
      await fsEnsureDirectory(parentDir);
    }
  }
  return fsWrite(fullPath, content, options);
}

export async function fsReadUserFile(uid: string, relativePath: string, options?: { offset?: number; byte_count?: number }): Promise<Blob> {
  if (!uid) throw new Error('User must be authenticated to read user file');
  return fsRead(userFsPath(uid, relativePath), options);
}

export async function fsReadTextUserFile(uid: string, relativePath: string, options?: { offset?: number; byte_count?: number }): Promise<string> {
  if (!uid) throw new Error('User must be authenticated to read user file');
  return fsReadText(userFsPath(uid, relativePath), options);
}

export async function fsDeleteUserFile(uid: string, relativePath: string): Promise<void> {
  if (!uid) throw new Error('User must be authenticated to delete user file');
  return fsDelete(userFsPath(uid, relativePath));
}

export async function fsListUserDirectory(uid: string, relativePath?: string): Promise<any[]> {
  if (!uid) throw new Error('User must be authenticated to list user directory');
  const path = relativePath ? userFsPath(uid, relativePath) : `users/${uid}`;
  return fsReaddir(path);
}

export async function fsWriteUserJsonFile(uid: string, relativePath: string, value: any): Promise<any> {
  if (!uid) throw new Error('User must be authenticated to write user JSON file');
  await fsMkdir(`users/${uid}`, { recursive: true });
  return fsWriteUserFile(uid, relativePath, JSON.stringify(value));
}

export async function fsReadJsonUserFile(uid: string, relativePath: string): Promise<any> {
  if (!uid) throw new Error('User must be authenticated to read user JSON file');
  const text = await fsReadTextUserFile(uid, relativePath);
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function fsMkdir(path: string, options?: any): Promise<any> {
  const puter = getPuter();
  try {
    return await puter.fs.mkdir(path, options || {});
  } catch (err: any) {
    console.warn('FS mkdir failed for', path, ':', err.message);
    throw err;
  }
}

export async function fsReaddir(path?: string): Promise<FSItem[]> {
  const puter = getPuter();
  try {
    const result = await puter.fs.readdir(path || './');
    return result as FSItem[];
  } catch (err: any) {
    // Directory doesn't exist or can't be read — return empty array.
    // Don't set a global broken flag: a 404 for one path doesn't mean
    // readdir is broken for all paths.
    return [];
  }
}

export async function fsUpload(
  items: File | Blob | File[],
  dirPath?: string,
  options?: { overwrite?: boolean; dedupeName?: boolean; createMissingParents?: boolean }
): Promise<any> {
  const puter = getPuter();
  try {
    const fileList = Array.isArray(items) ? items : [items];
    return await puter.fs.upload(fileList, dirPath || undefined, options || {});
  } catch (err: any) {
    console.warn('FS upload failed:', err.message);
    throw err;
  }
}

/**
 * Generate a public read URL for a file in Puter FS.
 * This creates a direct streaming URL for media assets (images, audio, video).
 * The URL is time-limited and provides direct access without authentication.
 */
export async function fsGetReadURL(path: string, expiresIn?: number): Promise<string> {
  const puter = getPuter();
  try {
    const url = expiresIn !== undefined
      ? await puter.fs.getReadURL(path, expiresIn)
      : await puter.fs.getReadURL(path);
    return url;
  } catch (err: any) {
    console.warn('FS getReadURL failed for', path, ':', err.message);
    throw err;
  }
}

/**
 * Rename a file or directory in Puter FS.
 * Uses puter.fs.rename(oldPath, newPath).
 */
export async function fsRename(oldPath: string, newPath: string): Promise<void> {
  const puter = getPuter();
  try {
    await puter.fs.rename(oldPath, newPath);
  } catch (err: any) {
    console.warn('FS rename failed:', oldPath, '->', newPath, err.message);
    throw err;
  }
}

export async function fsRenameUserFile(uid: string, oldRelativePath: string, newName: string): Promise<void> {
  if (!uid) throw new Error('User must be authenticated to rename user file');
  const oldFullPath = userFsPath(uid, oldRelativePath);
  // Extract directory from old path and build new full path with new name
  const dir = oldFullPath.includes('/') ? oldFullPath.split('/').slice(0, -1).join('/') : '';
  const newFullPath = dir ? `${dir}/${newName}` : `users/${uid}/${newName}`;
  return fsRename(oldFullPath, newFullPath);
}

/**
 * Copy a file or directory in Puter FS.
 * Uses puter.fs.copy(source, destination).
 */
export async function fsCopy(source: string, destination: string, options?: { overwrite?: boolean; dedupeName?: boolean; newName?: string }): Promise<void> {
  const puter = getPuter();
  try {
    const hasOptions = options && (options.overwrite !== undefined || options.dedupeName !== undefined || options.newName !== undefined);
    await (hasOptions ? puter.fs.copy(source, destination, options) : puter.fs.copy(source, destination));
  } catch (err: any) {
    console.warn('FS copy failed:', source, '->', destination, err.message);
    throw err;
  }
}

export async function fsStat(path: string, options?: { returnSubdomains?: boolean; returnPermissions?: boolean; returnVersions?: boolean; returnSize?: boolean }): Promise<FSItem> {
  const puter = getPuter();
  try {
    const hasOptions = options && (options.returnSubdomains !== undefined || options.returnPermissions !== undefined || options.returnVersions !== undefined || options.returnSize !== undefined);
    const result = await (hasOptions ? puter.fs.stat(path, options) : puter.fs.stat(path));
    return result as FSItem;
  } catch (err: any) {
    const msg = (err?.message || '').toLowerCase();
    const isNotFound = msg.includes('not found') || msg.includes('entry not found') || err?.status === 404;
    if (!isNotFound) {
      console.warn('FS stat failed for', path, ':', err.message);
    }
    throw err;
  }
}

export async function fsMove(source: string, destination: string, options?: { overwrite?: boolean; dedupeName?: boolean; createMissingParents?: boolean }): Promise<void> {
  const puter = getPuter();
  try {
    const hasOptions = options && (options.overwrite !== undefined || options.dedupeName !== undefined || options.createMissingParents !== undefined);
    await (hasOptions ? puter.fs.move(source, destination, options) : puter.fs.move(source, destination));
  } catch (err: any) {
    console.warn('FS move failed:', source, '->', destination, err.message);
    throw err;
  }
}

export async function fsExists(path: string): Promise<boolean> {
  try {
    const normalized = path.replace(/\\/g, '/');
    // The root/current directory always exists on Puter FS
    if (normalized === '.' || normalized === './' || normalized === '') return true;

    // Use fs.read() to check existence — it properly distinguishes "not found"
    // from other errors, and doesn't rely on the broken readdir endpoint.
    await getPuter().fs.read(normalized);
    return true;
  } catch (err: any) {
    // A "not found" error means the file doesn't exist; anything else we treat as absent
    const msg = (err?.message || '').toLowerCase();
    const isNotFound = msg.includes('not found') || msg.includes('entry not found') ||
                       msg.includes('eexist') || err?.status === 404;
    return false;
  }
}
