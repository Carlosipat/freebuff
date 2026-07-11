/**
 * model.stats.ts — Model usage statistics tracking.
 *
 * Tracks per-day model usage for the "Today's models" display.
 * Uses Puter KV as primary storage with localStorage as fast cache fallback.
 * Stats are keyed by `retrai:model-stats:{date}` in both KV and localStorage.
 */

import type { Intent, ModelUsageStat } from '@/types/models';
import { kvGet, kvSet } from '@/services/storageService';
import { getUid } from '@/services/authService';

const STATS_PREFIX = 'retrai_model_stats_';

function uid(): string {
  return getUid() || 'guest';
}

function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function kvKey(): string {
  return 'retrai:model-stats:' + uid() + ':' + getTodayKey();
}

/** Load today's model usage stats from localStorage (fast path) */
function loadTodayStatsLocal(): ModelUsageStat[] | null {
  try {
    const raw = localStorage.getItem(STATS_PREFIX + uid() + '_' + getTodayKey());
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return null;
}

/** Load today's model usage stats from KV (primary, with localStorage fallback) */
async function loadTodayStats(): Promise<ModelUsageStat[]> {
  try {
    const fromKv = await kvGet(kvKey());
    if (fromKv && Array.isArray(fromKv)) {
      // Sync localStorage cache
      try { localStorage.setItem(STATS_PREFIX + uid() + '_' + getTodayKey(), JSON.stringify(fromKv)); } catch {}
      return fromKv as ModelUsageStat[];
    }
  } catch { /* ignore */ }
  // Fallback to localStorage
  const local = loadTodayStatsLocal();
  return local || [];
}

/** Save today's model usage stats to KV + localStorage */
async function saveTodayStats(stats: ModelUsageStat[]): Promise<void> {
  // KV primary (fire-and-forget for performance)
  kvSet(kvKey(), stats).catch(() => {});
  // localStorage cache
  try {
    localStorage.setItem(STATS_PREFIX + uid() + '_' + getTodayKey(), JSON.stringify(stats));
  } catch { /* ignore */ }
}

/** Track a model usage event — increments counter for intent+model combo */
export async function trackModelUsage(intent: Intent, model: string): Promise<void> {
  const stats = await loadTodayStats();
  const existing = stats.find(s => s.intent === intent && s.model === model);
  if (existing) {
    existing.count += 1;
  } else {
    stats.push({ intent, model, count: 1 });
  }
  await saveTodayStats(stats);
}

/** Get today's model usage stats grouped by intent (summed across models) */
export async function getTodayStats(): Promise<Array<{
  intent: Intent;
  totalCount: number;
  models: string[];
}>> {
  const stats = await loadTodayStats();
  const grouped = new Map<Intent, { totalCount: number; models: Set<string> }>();

  for (const stat of stats) {
    const existing = grouped.get(stat.intent);
    if (existing) {
      existing.totalCount += stat.count;
      existing.models.add(stat.model);
    } else {
      grouped.set(stat.intent, { totalCount: stat.count, models: new Set([stat.model]) });
    }
  }

  return Array.from(grouped.entries())
    .map(([intent, data]) => ({
      intent,
      totalCount: data.totalCount,
      models: Array.from(data.models),
    }))
    .sort((a, b) => b.totalCount - a.totalCount);
}

/** Clear all stored model stats (for testing/reset) */
export function clearModelStats(): void {
  try {
    const keys = Object.keys(localStorage).filter(k => k.startsWith(STATS_PREFIX));
    keys.forEach(k => localStorage.removeItem(k));
    // Also clear from KV for current user
    kvSet(kvKey(), []).catch(() => {});
  } catch { /* ignore */ }
}
