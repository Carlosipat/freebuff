/**
 * sessionTracker.ts — Per-user message session limiter (User-Pays Mode)
 *
 * Tracks message count in a pacing window (25 messages max):
 *   - STANDARD PACING: 3-hour window (10,800,000 ms) for everyday usage
 *   - HEAVY USAGE SPIKE: 15-hour window (54,000,000 ms) when credits are
 *     consumed too rapidly — prevents 25-day Puter monthly lockout.
 *
 * Persisted to localStorage so limits survive page refreshes.
 * Auto-detects heavy usage: if the user exhausts their 25 messages in under
 * 1 hour, the next window switches to 15-hour pacing.
 */

interface SessionWindow {
  /** UTC epoch ms when the current window started */
  startTime: number;
  /** Number of messages sent in this window */
  count: number;
  /** Whether this window uses extended (15h) pacing */
  heavyMode: boolean;
  /** Timestamps of the last few messages for rate detection */
  recentTimestamps: number[];
}

const STORAGE_KEY_PREFIX = 'retrai_session_tracker_';
const MAX_MESSAGES = 999_999_999;
const STANDARD_MS = 3 * 60 * 60 * 1000;    // 10,800,000 ms (3 hours)
const HEAVY_MS = 15 * 60 * 60 * 1000;       // 54,000,000 ms (15 hours)
const HEAVY_TRIGGER_RAPID_MS = 60 * 60 * 1000; // 1 hour to detect rapid consumption
const HEAVY_TRIGGER_MIN_MESSAGES = 20;          // if 20+ messages sent within the rapid window

function storageKey(uid: string): string {
  return STORAGE_KEY_PREFIX + uid;
}

function loadWindow(uid: string): SessionWindow {
  try {
    const raw = localStorage.getItem(storageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.startTime === 'number' && typeof parsed.count === 'number') {
        return {
          startTime: parsed.startTime,
          count: parsed.count,
          heavyMode: parsed.heavyMode === true,
          recentTimestamps: Array.isArray(parsed.recentTimestamps) ? parsed.recentTimestamps : [],
        };
      }
    }
  } catch {
    // Corrupted or missing — start fresh
  }
  return { startTime: 0, count: 0, heavyMode: false, recentTimestamps: [] };
}

function saveWindow(uid: string, w: SessionWindow): void {
  try {
    localStorage.setItem(storageKey(uid), JSON.stringify({
      startTime: w.startTime,
      count: w.count,
      heavyMode: w.heavyMode,
      recentTimestamps: w.recentTimestamps.slice(-MAX_MESSAGES),
    }));
  } catch {
    // localStorage full or unavailable — non-critical
  }
}

function windowMs(heavyMode: boolean): number {
  return heavyMode ? HEAVY_MS : STANDARD_MS;
}

/**
 * Detect whether the user is consuming credits too rapidly
 * by checking recent timestamp density.
 */
function detectHeavyUsage(w: SessionWindow): boolean {
  if (w.count < HEAVY_TRIGGER_MIN_MESSAGES) return false;
  const recent = w.recentTimestamps.slice(-HEAVY_TRIGGER_MIN_MESSAGES);
  if (recent.length < 2) return false;
  const elapsed = recent[recent.length - 1] - recent[0];
  return elapsed < HEAVY_TRIGGER_RAPID_MS;
}

/**
 * Get the effective window for the given uid.
 * If the stored window has expired, returns a fresh window (startTime=0, count=0).
 */
function effectiveWindow(uid: string): SessionWindow {
  const w = loadWindow(uid);
  const now = Date.now();
  const ms = windowMs(w.heavyMode);
  if (w.startTime === 0 || now - w.startTime >= ms) {
    return { startTime: 0, count: 0, heavyMode: false, recentTimestamps: [] };
  }
  return w;
}

export interface SessionUsage {
  /** Messages sent in the current window */
  count: number;
  /** Maximum messages allowed per window */
  max: number;
  /** Messages remaining before block */
  remaining: number;
  /** Milliseconds until the window resets (0 if no window active) */
  msUntilReset: number;
  /** Whether the user is blocked from sending */
  isBlocked: boolean;
  /** Whether the current window is in heavy-usage (15h) pacing */
  heavyMode: boolean;
  /** Human-readable window label */
  pacingLabel: string;
}

/**
 * Get the current session usage stats for a user.
 */
export function getSessionUsage(uid: string): SessionUsage {
  const w = effectiveWindow(uid);
  const now = Date.now();
  const ms = windowMs(w.heavyMode);

  if (w.startTime === 0) {
    return {
      count: 0, max: MAX_MESSAGES, remaining: MAX_MESSAGES,
      msUntilReset: 0, isBlocked: false,
      heavyMode: false, pacingLabel: '3h standard',
    };
  }

  const msUntilReset = Math.max(0, w.startTime + ms - now);
  const remaining = Math.max(0, MAX_MESSAGES - w.count);

  return {
    count: w.count,
    max: MAX_MESSAGES,
    remaining,
    msUntilReset,
    isBlocked: remaining <= 0,
    heavyMode: w.heavyMode,
    pacingLabel: w.heavyMode ? '15h extended' : '3h standard',
  };
}

/**
 * Check whether the user can send another message.
 */
export function canSendMessage(uid: string): boolean {
  return !getSessionUsage(uid).isBlocked;
}

/**
 * Increment the message count for a user.
 * If the window has expired, starts a new window.
 * Auto-detects heavy usage when messages are sent rapidly.
 */
export function incrementMessageCount(uid: string): void {
  const w = loadWindow(uid);
  const now = Date.now();
  const ms = windowMs(w.heavyMode);

  // Window expired → start a fresh one
  if (w.startTime === 0 || now - w.startTime >= ms) {
    saveWindow(uid, {
      startTime: now,
      count: 1,
      heavyMode: false,
      recentTimestamps: [now],
    });
    return;
  }

  // Still in window — increment
  const timestamps = [...w.recentTimestamps, now];
  const newWindow: SessionWindow = {
    startTime: w.startTime,
    count: w.count + 1,
    heavyMode: w.heavyMode,
    recentTimestamps: timestamps,
  };

  // Auto-detect heavy usage and switch to 15h if needed
  if (!newWindow.heavyMode && detectHeavyUsage(newWindow)) {
    newWindow.heavyMode = true;
  }

  saveWindow(uid, newWindow);
}

/**
 * Get remaining ms in the current window.
 */
export function getRemainingMs(uid: string): number {
  const usage = getSessionUsage(uid);
  return usage.msUntilReset;
}

/**
 * Reset the session tracker for a user (clears localStorage).
 */
export function resetTracker(uid: string): void {
  try {
    localStorage.removeItem(storageKey(uid));
  } catch {
    // non-critical
  }
}
