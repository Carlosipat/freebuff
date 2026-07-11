/**
 * authService.ts — Puter authentication wrapper
 *
 * Responsibilities:
 * - puter.auth.signIn()
 * - puter.auth.signOut()
 * - puter.auth.getUser()
 * - puter.auth.isSignedIn()
 * - Session restore on refresh
 */

import type { RetraiUser } from '@/types';
import { getPuter } from './puter';

let _currentUser: RetraiUser | null = null;
type AuthListener = (user: RetraiUser | null) => void;
const _listeners: AuthListener[] = [];

export async function signIn(): Promise<RetraiUser> {
  const puter = getPuter();
  if (puter.auth.isSignedIn()) {
    const user = await puter.auth.getUser();
    _currentUser = user;
    _notifyListeners(user);
    return user;
  }
  await puter.auth.signIn();
  const user = await puter.auth.getUser();
  _currentUser = user;
  _notifyListeners(user);
  return user;
}

export async function signOut(): Promise<void> {
  const p = getPuter();
  try {
    await p.auth.signOut();
  } catch (e) {
    // Ignore sign out errors
  }
  _currentUser = null;
  _notifyListeners(null);
}

export async function getUser(): Promise<RetraiUser | null> {
  if (_currentUser) return _currentUser;
  const p = getPuter();
  try {
    if (p.auth.isSignedIn()) {
      const user = await p.auth.getUser();
      _currentUser = user;
      return user;
    }
  } catch (e) {
    // Not signed in
  }
  return null;
}

export function isSignedIn(): boolean {
  if (_currentUser) return true;
  const p = getPuter();
  try {
    return p.auth.isSignedIn();
  } catch {
    return false;
  }
}

export function getUid(): string {
  if (_currentUser?.uuid) return _currentUser.uuid;
  if (_currentUser?.id) return _currentUser.id;
  if (_currentUser?.username) return _currentUser.username;
  return 'guest';
}

export function getDisplayName(): string {
  if (!_currentUser) return 'Guest';
  return _currentUser.name || _currentUser.username || _currentUser.email || _currentUser.uuid || 'User';
}

export function getEmail(): string | null {
  if (!_currentUser) return null;
  return _currentUser.email || _currentUser.username || null;
}

export function currentUser(): RetraiUser | null {
  return _currentUser;
}

export function onAuthChange(listener: AuthListener): () => void {
  _listeners.push(listener);
  return () => {
    const idx = _listeners.indexOf(listener);
    if (idx >= 0) _listeners.splice(idx, 1);
  };
}

function _notifyListeners(user: RetraiUser | null): void {
  _listeners.forEach((l) => {
    try {
      l(user);
    } catch (e) {
      console.warn('Auth listener error:', e);
    }
  });
}

// ─── Usage Tracking ───

/**
 * Get the current user's monthly AI usage stats from Puter.
 * Returns an object with total, used, and remaining quota info.
 *
 * @example
 *   const usage = await getMonthlyUsage();
 *   // { total: 1000, used: 342, remaining: 658, resetAt: "2026-07-01T00:00:00Z" }
 */
export async function getMonthlyUsage(): Promise<any> {
  try {
    const p = getPuter();
    if (typeof p.auth.getMonthlyUsage === 'function') {
      return await p.auth.getMonthlyUsage();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Get detailed per-app usage breakdown for the current user.
 * Shows which apps are consuming Puter resources and how much.
 *
 * @example
 *   const detail = await getDetailedAppUsage();
 *   // [{ app: "OmniStudio", model: "claude-sonnet-4-6", tokens: 1234, cost: 0.02 }, ...]
 */
export async function getDetailedAppUsage(): Promise<any> {
  try {
    const p = getPuter();
    if (typeof p.auth.getDetailedAppUsage === 'function') {
      return await p.auth.getDetailedAppUsage();
    }
    return null;
  } catch {
    return null;
  }
}

// Auto-restore on module load
export function autoRestoreAuth(): Promise<RetraiUser | null> {
  return getUser();
}
