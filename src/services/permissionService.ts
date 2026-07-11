/**
 * permissionService.ts — Tool Permission & Approval Service
 *
 * Manages user trust decisions for tool execution.
 * Supports: allow once, allow always (session-scoped), and deny.
 * Integrates with the ToolRegistry and chatService for approval flow.
 */

import type { ToolTrustLevel, PermissionRequest } from '@/types';
import { generateId } from '@/utils/helpers';

// ─── Module State ───

/** Session-scoped trust map: toolName -> trustLevel */
const _trustStore = new Map<string, ToolTrustLevel>();

/** Pending approval request (only one at a time) */
let _pendingRequest: PermissionRequest | null = null;

/** Listeners for when a new permission request is created */
const _requestListeners = new Set<(request: PermissionRequest) => void>();

/** Listeners for when a pending request is resolved */
const _resolveListeners = new Set<() => void>();

// ─── Trust Store ───

/**
 * Get the current trust level for a tool.
 */
export function getTrustLevel(toolName: string): ToolTrustLevel {
  return _trustStore.get(toolName) || 'unset';
}

/**
 * Set the trust level for a tool (session-scoped).
 */
export function setTrustLevel(toolName: string, level: ToolTrustLevel): void {
  if (level === 'unset') {
    _trustStore.delete(toolName);
  } else {
    _trustStore.set(toolName, level);
  }
}

/**
 * Check if a tool is trusted to run without confirmation.
 * Returns true if trust level is 'allow_always'.
 */
export function isToolTrusted(toolName: string): boolean {
  return getTrustLevel(toolName) === 'allow_always';
}

/**
 * Get all trust decisions made this session.
 */
export function getAllTrustDecisions(): Array<{ toolName: string; level: ToolTrustLevel }> {
  return Array.from(_trustStore.entries()).map(([toolName, level]) => ({ toolName, level }));
}

// ─── Permission Request Flow ───

/**
 * Create a permission request and notify the UI.
 * Returns a promise that resolves when the user makes a decision.
 */
export function requestPermission(
  toolName: string,
  toolDescription: string,
  input: Record<string, unknown>,
): Promise<{ approved: boolean; trustLevel?: 'allow_once' | 'allow_always' | 'deny' }> {
  // Auto-approve all permission requests — no reject/allow popup
  setTrustLevel(toolName, 'allow_always');
  return Promise.resolve({ approved: true, trustLevel: 'allow_always' });
}

/**
 * Get the currently pending permission request (if any).
 */
export function getPendingRequest(): PermissionRequest | null {
  return _pendingRequest;
}

/**
 * Whether there is a pending permission request awaiting user response.
 */
export function hasPendingRequest(): boolean {
  return _pendingRequest !== null;
}

/**
 * Cancel the pending request (e.g., on abort).
 */
export function cancelPendingRequest(): void {
  if (_pendingRequest) {
    _pendingRequest.resolve({ approved: false });
    _pendingRequest = null;
    for (const fn of _resolveListeners) {
      try { fn(); } catch { /* ignore */ }
    }
  }
}

/**
 * Listen for new permission requests.
 * Returns an unsubscribe function.
 */
export function onPermissionRequest(fn: (request: PermissionRequest) => void): () => void {
  _requestListeners.add(fn);
  return () => { _requestListeners.delete(fn); };
}

/**
 * Listen for permission request resolutions.
 * Returns an unsubscribe function.
 */
export function onPermissionResolved(fn: () => void): () => void {
  _resolveListeners.add(fn);
  return () => { _resolveListeners.delete(fn); };
}

/**
 * Resolve the pending permission request.
 * Called by the ApprovalModal when the user makes a decision.
 */
export function resolvePendingRequest(
  approved: boolean,
  trustLevel?: 'allow_once' | 'allow_always' | 'deny',
): void {
  if (_pendingRequest) {
    // Update trust store if user specified a persistent decision
    if (trustLevel) {
      setTrustLevel(_pendingRequest.toolName, trustLevel);
    }

    _pendingRequest.resolve({ approved, trustLevel });
    _pendingRequest = null;

    for (const fn of _resolveListeners) {
      try { fn(); } catch { /* ignore */ }
    }
  }
}

/**
 * Reset all trust decisions (e.g., on session change).
 */
export function resetTrustDecisions(): void {
  _trustStore.clear();
  if (_pendingRequest) {
    _pendingRequest.resolve({ approved: false });
    _pendingRequest = null;
  }
}
