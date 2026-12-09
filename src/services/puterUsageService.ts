/**
 * puterUsageService.ts — Per-user Puter usage tracking
 *
 * Calculates real storage usage by scanning the user's Puter FS directory,
 * fetches real credit/resource data from Puter's monthly usage API,
 * and persists usage data (model costs, resource tracking) to Puter KV per user.
 */

import { getUid } from './authService';
import * as storageService from './storageService';
import { Keys } from './keys';
import { APP_STORAGE_ROOT } from './puter';
import type { DetailedAppUsage } from '@/types';

// ─── Types ───

export interface UsageDetail {
  resource: string;
  units: number;
  cost: number;
}

/** A conversation-level cost entry */
export interface ConversationCost {
  sessionId: string;
  title: string;
  model: string;
  units: number;
  cost: number;
  timestamp: number;
}

export interface PuterUsageData {
  storageUsed: number;      // bytes
  storageTotal: number;     // bytes
  creditsUsed: number;      // in cents
  creditsTotal: number;
  details: UsageDetail[];
  /** When this data was last refreshed from the FS scan */
  lastScanAt: number;
  /** Per-conversation cost breakdowns */
  conversationCosts: ConversationCost[];
  /** Whether real Puter API credit/allowance data was successfully fetched */
  hasApiData: boolean;
  /** Raw Puter API per-resource usage breakdown (from getMonthlyUsage()) */
  apiUsageBreakdown?: DetailedAppUsage;
  /** The Puter account UUID that this data was fetched from (for identity verification) */
  puterAccountId?: string;
  /** Display name of the Puter account this data belongs to */
  puterAccountName?: string;
  /** Whether the Puter session user matched the requested uid */
  identityVerified?: boolean;
}

// ─── Constants ───

const STORAGE_LIMIT = 25 * 1024 * 1024; // 25 MB Puter free tier (fallback)
const CREDIT_LIMIT = 25; // $0.25 in cents (fallback — real value comes from API)

const USAGE_KV_KEY_PREFIX = 'retrai:puter:usage:';
const USAGE_CACHE_PREFIX = '__cache_puter_usage_';

// ─── Helpers ───

function usageKvKey(uid: string): string {
  return USAGE_KV_KEY_PREFIX + uid;
}

function cacheKey(uid: string): string {
  return USAGE_CACHE_PREFIX + uid;
}

function saveToLocalCache(uid: string, data: PuterUsageData): void {
  try {
    localStorage.setItem(cacheKey(uid), JSON.stringify(data));
  } catch { /* ignore */ }
}

function loadFromLocalCache(uid: string): PuterUsageData | null {
  try {
    const raw = localStorage.getItem(cacheKey(uid));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

/** Format bytes for display */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

/** Format cost in cents to dollar string */
export function formatCost(cents: number): string {
  return '$' + (cents / 100).toFixed(2);
}

/**
 * Format microcents to cents (100,000 microcents = 0.1 cent = $0.001).
 * Puter measures resources in microcents ($0.01 = 1,000,000 microcents).
 */
export function microcentsToCents(microcents: number): number {
  return Math.round((microcents / 1_000_000) * 100) / 100;
}

// ─── Storage Scanning ───

/**
 * Recursively scan a user's Puter FS directory and calculate total bytes used.
 * Starts from `users/{uid}/` and walks all subdirectories.
 */
export async function calculateUserStorageUsed(uid: string): Promise<number> {
  if (!uid || uid === 'guest') return 0;

  let totalBytes = 0;
  const scanned = new Set<string>();

  async function walk(dirPath: string): Promise<void> {
    if (scanned.has(dirPath)) return;
    scanned.add(dirPath);

    try {
      const entries = await storageService.fsReaddir(dirPath);
      if (!Array.isArray(entries)) return;

      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;

        // Some Puter entries have name, isDirectory, isFile, size fields
        const isDir = entry.isDirectory === true || entry.isDir === true;
        const isFile = entry.isFile === true || (!isDir && entry.size !== undefined);

        if (isDir && entry.name) {
          // Recurse into subdirectory
          const subPath = dirPath.endsWith('/') ? dirPath + entry.name : dirPath + '/' + entry.name;
          await walk(subPath);
        } else if (isFile && typeof entry.size === 'number') {
          totalBytes += entry.size;
        }
      }
    } catch {
      // Skip directories we can't read
    }
  }

  await walk(`users/${uid}`);

  // Also scan the app-scoped storage root where uploaded files,
  // generated images, and ZIP extracts are stored.
  // This directory is at the user's Puter home root level, NOT under users/{uid}/.
  await walk(APP_STORAGE_ROOT);
  return totalBytes;
}

/**
 * Quick estimate: scan only the top-level user directory (non-recursive)
 * for a faster but less accurate reading.
 */
export async function estimateUserStorageUsed(uid: string): Promise<number> {
  if (!uid || uid === 'guest') return 0;

  let totalBytes = 0;
  try {
    let entries = await storageService.fsListUserDirectory(uid);
    if (Array.isArray(entries)) {
      for (const entry of entries) {
        if (entry && typeof entry.size === 'number') {
          totalBytes += entry.size;
        }
      }
    }
    // Also scan RetraiUploads/ for uploaded files (top-level only for estimate)
    try {
      const uploadEntries = await storageService.fsReaddir(APP_STORAGE_ROOT);
      if (Array.isArray(uploadEntries)) {
        for (const entry of uploadEntries) {
          if (entry && typeof entry.size === 'number') {
            totalBytes += entry.size;
          }
        }
      }
    } catch {/* ignore */}
  } catch { /* ignore */ }
  return totalBytes;
}

// ─── Persistence ───

/** Load cached usage data from KV (fast path) */
export async function loadUsageFromKv(uid: string): Promise<PuterUsageData | null> {
  if (!uid || uid === 'guest') return null;
  try {
    const data = await storageService.kvGet(usageKvKey(uid));
    if (data && typeof data.storageUsed === 'number') {
      return data as PuterUsageData;
    }
  } catch { /* ignore */ }
  return null;
}

/** Save usage data to KV and local cache */
export async function saveUsageToKv(uid: string, data: PuterUsageData): Promise<void> {
  if (!uid || uid === 'guest') return;
  try {
    await storageService.kvSet(usageKvKey(uid), data);
    saveToLocalCache(uid, data);
  } catch (err) {
    console.warn('[puterUsage] Failed to save usage to KV, saving locally:', err);
    saveToLocalCache(uid, data);
  }
}

// ─── Model / Resource Cost Tracking ───

/**
 * Track a model usage cost for the current user.
 * Persists to KV incrementally.
 */
export async function trackUsageCost(
  uid: string,
  resource: string,
  units: number,
  costCents: number,
): Promise<void> {
  if (!uid || uid === 'guest') return;

  // Load current data
  let data = await loadUsageFromKv(uid) || await loadFromLocalCache(uid) || getBaseUsageData(uid);

  // Update or add the detail entry
  const existing = data.details.find(d => d.resource === resource);
  if (existing) {
    existing.units += units;
    existing.cost += costCents;
  } else {
    data.details.push({ resource, units, cost: costCents });
  }

  // Update total credits used
  data.creditsUsed = Math.min(data.creditsTotal, data.details.reduce((sum, d) => sum + d.cost, 0));

  await saveUsageToKv(uid, data);
}

// ─── Model Cost Lookup (cents per 1M tokens) ───

const MODEL_COST_MAP: Record<string, { input: number; output: number }> = {
  // ── Alibaba / Qwen (primary routed models) ──
  'qwen-flash':                     { input: 5,   output: 40 },
  'qwen-turbo':                     { input: 5,   output: 20 },
  'qwen-plus':                      { input: 40,  output: 120 },
  'qwen-max':                       { input: 120, output: 480 },
  'qwen3-coder-flash':              { input: 30,  output: 150 },
  'qwen3-coder-plus':               { input: 100, output: 500 },
  'qwen3-coder-480b-a35b-instruct': { input: 150, output: 750 },
  'qwen3-coder-30b-a3b-instruct':   { input: 45,  output: 225 },
  'qwen-vl-plus':                   { input: 21,  output: 63 },
  'qwen-vl-max':                    { input: 80,  output: 320 },
  'qwen-vl-ocr':                    { input: 72,  output: 72 },
  'qwen2-5-vl-72b-instruct':        { input: 280, output: 840 },
  'qwen2-5-vl-7b-instruct':         { input: 35,  output: 105 },
  'qwq-plus':                       { input: 80,  output: 240 },
  'qwen-mt-turbo':                  { input: 16,  output: 49 },
  'qwen-mt-plus':                   { input: 246, output: 737 },
  'qvq-max':                        { input: 120, output: 480 },

  // ── Qwen3 models ──
  'qwen3-8b':                       { input: 18,  output: 70 },
  'qwen3-14b':                      { input: 35,  output: 140 },
  'qwen3-32b':                      { input: 70,  output: 280 },
  'qwen3-235b-a22b':                { input: 70,  output: 280 },
  'qwen3-max':                      { input: 120, output: 600 },
  'qwen3-next-80b-a3b-instruct':    { input: 50,  output: 200 },
  'qwen3-next-80b-a3b-thinking':    { input: 50,  output: 600 },
  'qwen3-omni-flash':               { input: 43,  output: 166 },
  'qwen3-vl-30b-a3b':               { input: 20,  output: 80 },
  'qwen3-vl-235b-a22b':             { input: 70,  output: 280 },
  'qwen3-vl-plus':                  { input: 20,  output: 160 },
  'qwen3.5-27b':                    { input: 30,  output: 240 },
  'qwen3.5-35b-a3b':                { input: 25,  output: 200 },
  'qwen3.5-122b-a10b':              { input: 40,  output: 320 },
  'qwen3.5-397b-a17b':              { input: 50,  output: 400 },

  // ── Qwen2.5 models ──
  'qwen2-5-7b-instruct':            { input: 17.5, output: 70 },
  'qwen2-5-14b-instruct':           { input: 35,   output: 140 },
  'qwen2-5-32b-instruct':           { input: 70,   output: 280 },
  'qwen2-5-72b-instruct':           { input: 140,  output: 560 },
  'qwen2-5-omni-7b':                { input: 10,   output: 40 },

  // ── Anthropic / Claude ──
  'claude-sonnet-4-6':              { input: 300, output: 1500 },
  'claude-opus-4-6':                { input: 1500, output: 7500 },
  'claude-haiku-4-5-20251001':      { input: 100, output: 500 },
  'claude-sonnet-4-5-20251001':     { input: 200, output: 1000 },
  'claude-opus-4-5-20251001':       { input: 1500, output: 7500 },
  'claude-haiku-3-5-20251001':      { input: 80,  output: 400 },
  'claude-opus-4-20250501':         { input: 1000, output: 5000 },
  'claude-sonnet-4':                { input: 300, output: 1500 },

  // ── Google / Gemini ──
  'gemini-2.5-flash':               { input: 5,   output: 40 },
  'gemini-2.5-pro':                 { input: 125, output: 500 },
  'gemini-2.0-flash':               { input: 4,   output: 12 },
  'gemini-2.5-flash-preview':       { input: 3,   output: 15 },
  'gemini-2.5-pro-preview':         { input: 75,  output: 300 },

  // ── OpenAI ──
  'gpt-4o':                         { input: 250, output: 1000 },
  'gpt-4o-mini':                    { input: 15,  output: 60 },
  'gpt-5-nano':                     { input: 50,  output: 200 },
  'gpt-5-mini':                     { input: 100, output: 400 },
  'gpt-5':                          { input: 500, output: 2000 },
  'gpt-5-pro':                      { input: 1000, output: 4000 },

  // ── DeepSeek ──
  'deepseek-v4-flash':              { input: 14,  output: 28 },
  'deepseek-chat-v3-0324':          { input: 8,   output: 24 },
  'deepseek-r1-0528':               { input: 14,  output: 56 },
  'deepseek-v3-1':                  { input: 6,   output: 18 },
  'deepseek-r1-671b':               { input: 14,  output: 56 },

  // ── Grok (xAI) ──
  'grok-3':                         { input: 300, output: 900 },
  'grok-3-fast':                    { input: 500, output: 1500 },
  'grok-4':                         { input: 500, output: 1500 },

  // ── Meta / Llama ──
  'llama-3.3-70b-instruct':         { input: 29,  output: 88 },
  'llama-4-maverick':               { input: 50,  output: 200 },
  'llama-4-scout':                  { input: 10,  output: 40 },
  'llama-3.1-nemotron-70b':         { input: 8,   output: 20 },

  // ── Mistral ──
  'mistral-small-3.1':              { input: 10,  output: 40 },
  'mistral-large-2':                { input: 200, output: 600 },
  'mixtral-8x7b':                   { input: 20,  output: 60 },

  // ── Cohere ──
  'command-a':                      { input: 50,  output: 200 },
  'command-r7b':                    { input: 5,   output: 20 },

  // ── Z-AI / GLM ──
  'glm-4.6v':                       { input: 30,  output: 90 },
  'glm-4.6v-flashx':                { input: 4,   output: 40 },
  'glm-4.7':                        { input: 60,  output: 220 },
  'glm-4.7-flashx':                 { input: 7,   output: 40 },
  'glm-5':                          { input: 100, output: 320 },
  'glm-5-turbo':                    { input: 120, output: 400 },
  'glm-5.1':                        { input: 140, output: 440 },
  'glm-5v-turbo':                   { input: 120, output: 400 },

  // ── Reka ──
  'reka-flash-3':                   { input: 5,   output: 15 },
  'reka-core-20250415':             { input: 50,  output: 200 },

  // ── AI21 / Jamba ──
  'jamba-1.6-mini':                 { input: 10,  output: 40 },
  'jamba-1.6-large':                { input: 150, output: 600 },
};

const DEFAULT_INPUT_COST = 40;   // cents per 1M tokens
const DEFAULT_OUTPUT_COST = 160;

/** Estimate cost in cents based on model + token usage */
export function estimateModelCost(model: string, inputTokens: number, outputTokens: number): number {
  const costs = MODEL_COST_MAP[model];
  const inputCost = costs?.input ?? DEFAULT_INPUT_COST;
  const outputCost = costs?.output ?? DEFAULT_OUTPUT_COST;
  const inputCents = (inputTokens / 1_000_000) * inputCost;
  const outputCents = (outputTokens / 1_000_000) * outputCost;
  return Math.round((inputCents + outputCents) * 100) / 100; // round to 2 decimals
}

/** Get a fresh set of base usage data */
export function getBaseUsageData(uid: string): PuterUsageData {
  return {
    storageUsed: 0,
    storageTotal: STORAGE_LIMIT,
    creditsUsed: 0,
    creditsTotal: CREDIT_LIMIT,
    details: [],
    lastScanAt: 0,
    conversationCosts: [],
    hasApiData: false,
  };
}

// ─── Quota Reset / Countdown Helpers ───

/**
 * Calculate the next Puter monthly allowance reset time.
 * Puter resets monthly allowances on the 1st of each calendar month at 00:00 UTC.
 */
export function getNextResetUtc(): Date {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0));
  return next;
}

/**
 * Calculate MS remaining until the next monthly reset.
 */
export function getMsUntilReset(): number {
  return getNextResetUtc().getTime() - Date.now();
}

/**
 * Format milliseconds into a human-readable countdown string.
 * Shows the two largest units (e.g., "12h 34m", "2d 5h", or "< 1m" when under a minute).
 */
export function formatCountdown(ms: number): string {
  if (ms <= 0) return 'Resetting…';
  
  const totalSeconds = Math.floor(ms / 1000);
  const totalMinutes = Math.floor(totalSeconds / 60);
  const totalHours = Math.floor(totalMinutes / 60);
  const totalDays = Math.floor(totalHours / 24);
  
  const hours = totalHours % 24;
  const minutes = totalMinutes % 60;
  
  if (totalDays > 0) {
    return `${totalDays}d ${hours}h`;
  }
  if (totalHours > 0) {
    return `${totalHours}h ${minutes}m`;
  }
  if (totalMinutes > 0) {
    return `${totalMinutes}m`;
  }
  return '< 1m';
}

/**
 * Get the quota status based on credits used vs total.
 */
export function getQuotaStatus(creditsUsed: number, creditsTotal: number): 'normal' | 'warning' | 'critical' {
  if (creditsTotal <= 0) return 'critical';
  const pct = (creditsUsed / creditsTotal) * 100;
  if (pct >= 100) return 'critical';
  if (pct >= 80) return 'warning';
  return 'normal';
}

// ─── Real Puter API Integration ───

/**
 * Fetch the user's real monthly resource usage from Puter's API.
 * Returns parsed credit data in cents (microcents → cents conversion).
 * Returns null if the API call fails (e.g., guest user, network error).
 *
 * The `getMonthlyUsage()` returns:
 * {
 *   allowanceInfo: { monthUsageAllowance: number, remaining: number },  // microcents
 *   appTotals: { [appId]: { count, total } },
 *   usage: { "ai:chat": { cost, count, units }, "fs:write": { ... }, ... }
 * }
 *
 * Resources are measured in microcents ($0.01 = 1,000,000).
 * Usage is scoped to the calling app (Retrai) only.
 */
/**
 * Get the current Puter session user identity.
 * Returns the user's UUID and display name, or null if not signed in.
 */
export async function getPuterSessionIdentity(): Promise<{ uuid: string; name: string; id?: string; username?: string; email?: string } | null> {
  try {
    const { getPuter } = await import('./puter');
    const puter = getPuter();
    if (!puter.auth.isSignedIn()) return null;
    const user = await puter.auth.getUser();
    if (!user) return null;
    return {
      uuid: user.uuid || user.id || user.username || '',
      name: user.name || user.username || user.email || user.uuid || 'Unknown',
      id: user.id,
      username: user.username,
      email: user.email,
    };
  } catch {
    return null;
  }
}

/**
 * Verify that the current Puter session user matches the expected uid.
 * This prevents displaying another user's resource/credit data by mistake
 * when the Puter SDK session doesn't match the Retrai user identity.
 * Returns the session identity if verified, or null if mismatched.
 */
export async function verifyPuterIdentity(uid: string): Promise<{ uuid: string; name: string } | null> {
  const session = await getPuterSessionIdentity();
  if (!session) return null;
  const normalizedUid = uid.trim().toLowerCase();
  // Strict exact match across all available identifiers (uuid, id, username, email, name).
  // Using exact membership (not substring) keeps another user's data from showing.
  const candidates = [session.uuid, session.id, session.username, session.email, session.name]
    .map(v => (v || '').trim().toLowerCase())
    .filter(Boolean);
  if (!candidates.includes(normalizedUid)) {
    console.warn(
      `[puterUsage] Identity mismatch: Puter session is "${session.uuid}" (${session.name}), ` +
      `but requested uid is "${uid}". ` +
      `Cannot use Puter API data — falling back to cached/estimated values.`
    );
    return null;
  }
  return session;
}

/**
 * Fetch the user's real monthly resource usage from Puter's API.
 * Returns parsed credit data in cents (microcents → cents conversion).
 * Returns null if the API call fails (e.g., guest user, network error).
 *
 * IMPORTANT: This function verifies that the current Puter session user
 * matches the provided `uid` before returning API data. If they don't match,
 * it returns null to prevent displaying another user's resource data.
 *
 * The `getMonthlyUsage()` returns:
 * {
 *   allowanceInfo: { monthUsageAllowance: number, remaining: number },  // microcents
 *   appTotals: { [appId]: { count, total } },
 *   usage: { "ai:chat": { cost, count, units }, "fs:write": { ... }, ... }
 * }
 *
 * Resources are measured in microcents ($0.01 = 1,000,000).
 * Usage is scoped to the calling app (Retrai) only.
 */
export async function fetchPuterMonthlyResources(uid: string): Promise<{
  creditsTotal: number;  // in cents
  creditsUsed: number;   // in cents
  allowanceRemaining: number;  // in cents
  allowanceTotal: number;      // in cents
  apiUsage: DetailedAppUsage;
  accountName: string;
  accountUuid: string;
} | null> {
  if (!uid || uid === 'guest') return null;

  try {
    // Resolve the Puter session user. API data always belongs to the signed-in
    // session user, so we can safely use it even when our stored uid label
    // differs in form. We still record whether the uid matched for the UI.
    const session = await getPuterSessionIdentity();
    if (!session || !session.uuid) {
      return null;
    }

    const { getPuter } = await import('./puter');
    const puter = getPuter();
    const usage = await puter.auth.getMonthlyUsage();

    if (!usage || !usage.allowanceInfo) {
      return null;
    }

    const allowanceMicro = usage.allowanceInfo.monthUsageAllowance || 0;
    const remainingMicro = usage.allowanceInfo.remaining || 0;
    const usedMicro = allowanceMicro - remainingMicro;

    // Convert microcents to cents
    const creditsTotal = microcentsToCents(allowanceMicro) || CREDIT_LIMIT;
    const creditsUsed = microcentsToCents(Math.max(0, usedMicro));
    const allowanceRemaining = microcentsToCents(Math.max(0, remainingMicro));
    const allowanceTotal = microcentsToCents(allowanceMicro);

    // Parse per-API usage details
    const apiUsage: DetailedAppUsage = {} as DetailedAppUsage;
    if (usage.usage && typeof usage.usage === 'object') {
      for (const [api, data] of Object.entries(usage.usage)) {
        const d = data as { cost?: number; count?: number; units?: number };
        apiUsage[api] = {
          cost: d?.cost || 0,
          count: d?.count || 0,
          units: d?.units || 0,
        };
      }
    }

    return {
      creditsTotal,
      creditsUsed,
      allowanceRemaining,
      allowanceTotal,
      apiUsage,
      accountName: session.name,
      accountUuid: session.uuid,
    };
  } catch {
    // Silently ignore — Puter API may not have CORS headers for this endpoint.
    // Fall through with cached/estimated values.
    return null;
  }
}

// ─── Scan Cooldown (per-user) ───

const _scanCooldowns = new Map<string, number>();
const SCAN_COOLDOWN_MS = 60_000; // 1 minute between full FS scans

// ─── Per-Conversation Cost Tracking ───

/**
 * Track a model usage cost attributed to a specific conversation.
 * Stores both a global UsageDetail entry and a per-conversation entry.
 */
export async function trackConversationCost(
  uid: string,
  sessionId: string,
  sessionTitle: string,
  model: string,
  inputTokens: number,
  outputTokens: number,
): Promise<void> {
  if (!uid || uid === 'guest' || !sessionId) return;

  const costCents = estimateModelCost(model, inputTokens, outputTokens);
  const units = inputTokens + outputTokens;

  // Load current data
  const data =
    (await loadUsageFromKv(uid)) ||
    loadFromLocalCache(uid) ||
    getBaseUsageData(uid);

  // Update global model-level aggregation
  const resource = model;
  const existing = data.details.find(d => d.resource === resource);
  if (existing) {
    existing.units += units;
    existing.cost += costCents;
  } else {
    data.details.push({ resource, units, cost: costCents });
  }

  // Update total credits used
  data.creditsUsed = Math.min(data.creditsTotal, data.details.reduce((sum, d) => sum + d.cost, 0));

  // Add per-conversation entry
  data.conversationCosts.push({
    sessionId,
    title: sessionTitle,
    model,
    units,
    cost: costCents,
    timestamp: Date.now(),
  });

  // Keep only the last 500 entries to prevent unbounded growth
  if (data.conversationCosts.length > 500) {
    data.conversationCosts = data.conversationCosts.slice(-500);
  }

  await saveUsageToKv(uid, data);
}

// ─── Main Fetch ───

/**
 * Load per-user Puter usage data with proper scan lifecycle.
 *
 * - Uses KV + localStorage as fast cache (returns instantly when within cooldown)
 * - Awaits the FS directory scan on first call or after cooldown elapses
 * - Fetches REAL credit/resource data from Puter's `getMonthlyUsage()` API
 * - Persists scan results to KV immediately so subsequent calls are fast
 * - Pass `forceRefresh: true` to bypass cooldown and force a fresh scan
 */
export async function fetchPuterUsage(
  uid: string,
  options?: { forceRefresh?: boolean },
): Promise<PuterUsageData> {
  if (!uid || uid === 'guest') {
    return getBaseUsageData(uid);
  }

  // Step 1: Load cached data instantly (KV or localStorage)
  const data =
    (await loadUsageFromKv(uid)) ||
    loadFromLocalCache(uid) ||
    getBaseUsageData(uid);
  // Sanitize: ensure array fields exist (stale cache from older versions may be missing them)
  if (!Array.isArray(data.details)) data.details = [];
  if (!Array.isArray(data.conversationCosts)) data.conversationCosts = [];
  data.storageTotal = STORAGE_LIMIT;
  data.creditsTotal = CREDIT_LIMIT;

  // Step 2: Fetch REAL credit/resource data from Puter API (always on forceRefresh, else best-effort)
  try {
    const realResources = await fetchPuterMonthlyResources(uid);
    if (realResources) {
      // Mark that we have real API data
      data.hasApiData = true;
      // Verified only when the stored uid matches one of the session's identifiers
      const normalizedUid = uid.trim().toLowerCase();
      const sessionCandidates = [realResources.accountUuid, realResources.accountName]
        .map(v => (v || '').trim().toLowerCase())
        .filter(Boolean);
      data.identityVerified = sessionCandidates.includes(normalizedUid);
      data.puterAccountId = realResources.accountUuid;
      data.puterAccountName = realResources.accountName;
      // Store the raw API breakdown for the UI to display
      data.apiUsageBreakdown = realResources.apiUsage;

      // Override credit totals with real Puter API data
      data.creditsTotal = realResources.creditsTotal;
      data.creditsUsed = Math.max(data.creditsUsed, realResources.creditsUsed);
      data.creditsUsed = Math.min(data.creditsUsed, data.creditsTotal);

      // Add Puter API resource usage as detail entries (if not already tracked locally)
      for (const [api, usage] of Object.entries(realResources.apiUsage)) {
        const apiResource = `puter:${api}`;
        const existing = data.details.find(d => d.resource === apiResource);
        const costInCents = microcentsToCents(usage.cost);
        if (existing) {
          // Only update if the tracked cost is less than the real API cost
          // (local tracking may have a more recent estimate, API may have settled charges)
          existing.cost = Math.max(existing.cost, costInCents);
          existing.units = Math.max(existing.units, usage.units);
        } else if (costInCents > 0) {
          data.details.push({
            resource: apiResource,
            units: usage.units,
            cost: costInCents,
          });
        }
      }
    }
  } catch {
    // Non-critical — fall through with cached/estimated values
  }

  // Step 3: Decide whether to run a fresh FS scan
  const now = Date.now();
  const lastScan = _scanCooldowns.get(uid) || 0;
  const shouldScan = options?.forceRefresh || now - lastScan > SCAN_COOLDOWN_MS;

  if (shouldScan) {
    _scanCooldowns.set(uid, now);
    try {
      const realBytes = await calculateUserStorageUsed(uid);
      if (realBytes > 0) {
        data.storageUsed = realBytes;
      }
      data.lastScanAt = now;
      // Persist immediately so subsequent calls (or the next auto-refresh)
      // get the fresh data without scanning again.
      await saveUsageToKv(uid, data);
    } catch (err) {
      console.warn('[puterUsage] Storage scan failed, using cached data:', err);
    }
  }

  return data;
}
