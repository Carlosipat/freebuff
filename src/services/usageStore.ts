/**
 * usageStore.ts — Single source of truth for Puter monthly usage.
 *
 * All UI (sidebar indicator, Settings > Puter Resources, Billing) reads
 * from this store. Data comes only from puter.auth.getMonthlyUsage().
 */

import { getUid } from './authService';
import { getPuter } from './puter';

export interface ApiUsage {
  cost: number; // dollars
  count: number;
  units: number;
}

export interface UsageState {
  allowance: number; // dollars
  remaining: number; // dollars
  used: number; // dollars
  perApi: Record<string, ApiUsage>;
  lastUpdated: number | null;
  status: 'loading' | 'ok' | 'error';
  error?: string;
  signedIn: boolean;
}

const MICROCENTS_PER_DOLLAR = 100_000_000;

function microToDollars(mc: number): number {
  if (!mc || !isFinite(mc)) return 0;
  return mc / MICROCENTS_PER_DOLLAR;
}

let state: UsageState = {
  allowance: 0,
  remaining: 0,
  used: 0,
  perApi: {},
  lastUpdated: null,
  status: 'loading',
  signedIn: false,
};

const listeners = new Set<() => void>();
let refreshTimer: ReturnType<typeof setInterval> | null = null;
let lastRefreshAt = 0;
let refreshing = false;
const MIN_REFRESH_INTERVAL = 5000;

function emit() {
  listeners.forEach((l) => l());
}

export function getUsageState(): UsageState {
  return state;
}

export function subscribeUsage(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function refreshUsage(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastRefreshAt < MIN_REFRESH_INTERVAL) return;
  if (refreshing) return;
  const uid = getUid();
  const signedIn = uid !== 'guest' && !!uid;
  if (!signedIn) {
    state = { ...state, signedIn: false, status: 'ok', allowance: 0, remaining: 0, used: 0, perApi: {} };
    emit();
    return;
  }
  refreshing = true;
  state = { ...state, signedIn: true, status: 'loading' };
  emit();
  try {
    const puter = getPuter();
    if (!puter.auth.isSignedIn()) {
      state = { ...state, signedIn: false, status: 'ok' };
      emit();
      return;
    }
    const usage = await puter.auth.getMonthlyUsage();
    const allowanceInfo = usage?.allowanceInfo || {};
    const allowance = microToDollars(allowanceInfo.monthUsageAllowance || 0);
    const remaining = microToDollars(allowanceInfo.remaining || 0);
    const used = Math.max(0, allowance - remaining);

    const perApi: Record<string, ApiUsage> = {};
    const rawUsage = usage?.usage;
    if (rawUsage && typeof rawUsage === 'object') {
      for (const [api, d] of Object.entries(rawUsage)) {
        const dd = d as { cost?: number; count?: number; units?: number };
        perApi[api] = {
          cost: microToDollars(dd?.cost || 0),
          count: dd?.count || 0,
          units: dd?.units || 0,
        };
      }
    }

    lastRefreshAt = Date.now();
    state = {
      allowance,
      remaining,
      used,
      perApi,
      lastUpdated: Date.now(),
      status: 'ok',
      signedIn: true,
    };
    emit();
  } catch (err: any) {
    state = {
      ...state,
      status: 'error',
      error: err?.message || 'Could not refresh',
      signedIn: true,
    };
    emit();
  } finally {
    refreshing = false;
  }
}

export function clearUsage(): void {
  state = {
    allowance: 0,
    remaining: 0,
    used: 0,
    perApi: {},
    lastUpdated: null,
    status: 'loading',
    signedIn: false,
  };
  emit();
}

export function startUsageAutoRefresh(): void {
  if (refreshTimer) return;
  refreshTimer = setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      refreshUsage();
    }
  }, 60000);
}

export function stopUsageAutoRefresh(): void {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
}

// Notify after an AI call finishes (success or error)
export function notifyAiCallFinished(): void {
  refreshUsage();
}

export function formatDollars(n: number): string {
  if (!isFinite(n)) n = 0;
  if (n < 0.01) return '$' + n.toFixed(4);
  return '$' + n.toFixed(2);
}
