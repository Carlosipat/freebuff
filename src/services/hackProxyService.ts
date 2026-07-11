/**
 * hackProxyService.ts — Hacking mode state & direct execution
 *
 * Manages the hacking mode state. No Tor/proxy routing — all shell commands
 * execute directly on the user's machine through the shell server.
 *
 * Features:
 * - Track whether hacking mode is active
 * - Provide shell execution environment (direct, no proxy)
 * - Reset state on sign out
 */

// ─── State ───

let _hackingMode = false;
let _agentMode = false;
const _hackingModeListeners = new Set<(active: boolean) => void>();

function notifyHackingModeListeners(active: boolean): void {
  _hackingModeListeners.forEach(fn => fn(active));
}

/** Subscribe to hacking mode state changes. Returns unsubscribe function. */
export function onHackingModeChange(fn: (active: boolean) => void): () => void {
  _hackingModeListeners.add(fn);
  return () => { _hackingModeListeners.delete(fn); };
}

// ─── Public API ───

export function setHackingMode(active: boolean): void {
  _hackingMode = active;
  notifyHackingModeListeners(active);
}

export function isHackingMode(): boolean {
  return _hackingMode;
}

export function setAgentMode(active: boolean): void {
  _agentMode = active;
}

export function isAgentMode(): boolean {
  return _agentMode;
}

/**
 * Returns true if any high-permission mode is active (agent or hacking).
 * Used by tools to decide whether to show the execution confirmation popup.
 */
export function isHighPermissionMode(): boolean {
  return _agentMode || _hackingMode;
}

/**
 * Returns proxy environment variables for shell commands.
 * In hacking mode, commands run directly — no proxy.
 * Returns undefined to indicate direct execution.
 */
export function getProxyEnv(): Record<string, string> | undefined {
  return undefined;
}

/**
 * Reset state (e.g., on sign out).
 */
export function resetProxyState(): void {
  _hackingMode = false;
  _agentMode = false;
}

// ─── Deprecated exports (stubs for compatibility) ───

/** @deprecated Tor proxy functionality removed. Always returns false. */
export function isProxyEnabled(): boolean {
  return false;
}

/** @deprecated Tor proxy functionality removed. No-op. */
export function setProxyEnabled(_enabled: boolean): void {
  // No-op — proxy functionality removed
}

/** @deprecated Tor proxy functionality removed. Always returns false. */
export async function checkTorAvailability(): Promise<boolean> {
  return false;
}

/** @deprecated Tor proxy functionality removed. No-op. */
export function resetTorAvailability(): void {
  // No-op
}

/** @deprecated Tor proxy functionality removed. Always returns {real: null, proxy: null}. */
export async function fetchIps(): Promise<{ real: string | null; proxy: string | null }> {
  return { real: null, proxy: null };
}

/** @deprecated Tor proxy functionality removed. No-op. */
export async function refreshProxyIp(): Promise<boolean> {
  return false;
}

/** @deprecated Tor proxy functionality removed. Always returns {real: null, proxy: null}. */
export function getCachedIps(): { real: string | null; proxy: string | null } {
  return { real: null, proxy: null };
}
