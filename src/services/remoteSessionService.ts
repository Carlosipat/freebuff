/**
 * remoteSessionService.ts — Remote Agent Session Manager
 *
 * Manages connections to remote AI agents via WebSocket or SSH tunneling.
 * Each remote session provides a persistent channel for executing commands,
 * running code, and relaying results back to the local Retrai agent.
 *
 * Transport types:
 *   - websocket: Direct browser WebSocket connection to a remote agent relay server
 *   - ssh: SSH tunnel through the companion shell server, then WebSocket over the tunnel
 *
 * Architecture:
 *   RemoteSessionService owns the host config store and session lifecycle.
 *   Each session wraps a transport that handles the low-level I/O.
 *   Messages are relayed between local and remote agents asynchronously.
 */

import type {
  RemoteHostConfig,
  RemoteSession,
  RemoteSessionStatus,
  RemoteAction,
  RemoteTransportType,
  RemoteAgentMessage,
} from '@/types';
import { generateId } from '@/utils/helpers';

// ─── Module State ───

/** Registered remote host configurations (persisted to Puter FS) */
let _hostConfigs: RemoteHostConfig[] = [];

/** Active remote sessions keyed by session ID */
const _sessions = new Map<string, RemoteSession>();

/** WebSocket connections keyed by session ID */
const _wsConnections = new Map<string, WebSocket>();

/** Session reconnect timeout handles */
const _reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();

/** Listeners for session state changes */
const _sessionListeners = new Set<(session: RemoteSession) => void>();

/** Persistence key for host configs */
const REMOTE_CONFIG_KEY = '.retrai/remote-hosts.json';

// ─── Host Configuration ───

/**
 * Register a remote host configuration.
 */
export function addHostConfig(config: Omit<RemoteHostConfig, 'id' | 'lastUsed'>): RemoteHostConfig {
  const host: RemoteHostConfig = {
    ...config,
    id: generateId(),
  };
  _hostConfigs.push(host);
  persistConfigs();
  return host;
}

/**
 * Update an existing host configuration.
 */
export function updateHostConfig(id: string, updates: Partial<RemoteHostConfig>): RemoteHostConfig | undefined {
  const idx = _hostConfigs.findIndex(h => h.id === id);
  if (idx === -1) return undefined;
  _hostConfigs[idx] = { ..._hostConfigs[idx], ...updates };
  persistConfigs();
  return _hostConfigs[idx];
}

/**
 * Remove a host configuration.
 */
export function removeHostConfig(id: string): boolean {
  const idx = _hostConfigs.findIndex(h => h.id === id);
  if (idx === -1) return false;
  _hostConfigs.splice(idx, 1);
  persistConfigs();
  return true;
}

/**
 * Get all registered host configurations.
 */
export function getHostConfigs(): RemoteHostConfig[] {
  return [..._hostConfigs];
}

/**
 * Get a specific host configuration by ID.
 */
export function getHostConfig(id: string): RemoteHostConfig | undefined {
  return _hostConfigs.find(h => h.id === id);
}

// ─── Persistence ───

async function persistConfigs(): Promise<void> {
  try {
    const { fsWrite } = await import('./storageService');
    await fsWrite(REMOTE_CONFIG_KEY, JSON.stringify(_hostConfigs));
  } catch {
    console.warn('[RemoteSession] Failed to persist host configs');
  }
}

/**
 * Load host configurations from Puter FS.
 */
export async function loadHostConfigs(): Promise<void> {
  try {
    const { fsReadText } = await import('./storageService');
    const raw = await fsReadText(REMOTE_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        _hostConfigs = parsed;
      }
    }
  } catch {
    // File doesn't exist yet — that's fine
    _hostConfigs = [];
  }
}

// ─── Session Lifecycle ───

/**
 * Create and connect to a remote agent session.
 * Returns the session object once connected.
 */
export async function connectRemoteSession(configId: string): Promise<RemoteSession> {
  const config = getHostConfig(configId);
  if (!config) {
    throw new Error(`Remote host config "${configId}" not found. Add it first with remote_connect.`);
  }

  // Check for existing session
  for (const [, session] of _sessions) {
    if (session.config.id === configId && session.status === 'connected') {
      return session;
    }
  }

  const session: RemoteSession = {
    id: generateId(),
    config,
    status: 'connecting',
    history: [],
  };

  _sessions.set(session.id, session);
  notifyListeners(session);

  try {
    switch (config.transport) {
      case 'websocket':
        await connectWebSocket(session);
        break;
      case 'ssh':
        await connectSshProxy(session);
        break;
      default:
        throw new Error(`Unsupported transport: ${config.transport}`);
    }

    session.status = 'connected';
    session.connectedAt = Date.now();
    config.lastUsed = Date.now();
    notifyListeners(session);

    return session;
  } catch (err: any) {
    session.status = 'error';
    session.error = err.message || String(err);
    notifyListeners(session);
    throw err;
  }
}

/**
 * Disconnect from a remote session.
 */
export async function disconnectRemoteSession(sessionId: string): Promise<void> {
  const session = _sessions.get(sessionId);
  if (!session) return;

  // Clear any pending reconnect
  const timer = _reconnectTimers.get(sessionId);
  if (timer) {
    clearTimeout(timer);
    _reconnectTimers.delete(sessionId);
  }

  // Close WebSocket
  const ws = _wsConnections.get(sessionId);
  if (ws) {
    try {
      ws.close(1000, 'Session disconnected by user');
    } catch { /* ignore */ }
    _wsConnections.delete(sessionId);
  }

  session.status = 'disconnected';
  session.disconnectedAt = Date.now();
  notifyListeners(session);
}

/**
 * Disconnect all active remote sessions.
 */
export function disconnectAllSessions(): void {
  for (const [id] of _sessions) {
    disconnectRemoteSession(id);
  }
}

/**
 * Remove a session from tracking (after disconnect).
 */
export function removeSession(sessionId: string): void {
  disconnectRemoteSession(sessionId);
  _sessions.delete(sessionId);
}

/**
 * Get all remote sessions.
 */
export function getRemoteSessions(): RemoteSession[] {
  return Array.from(_sessions.values());
}

/**
 * Get a specific remote session.
 */
export function getRemoteSession(sessionId: string): RemoteSession | undefined {
  return _sessions.get(sessionId);
}

/**
 * Get only connected sessions.
 */
export function getConnectedSessions(): RemoteSession[] {
  return Array.from(_sessions.values()).filter(s => s.status === 'connected');
}

// ─── WebSocket Transport ───

async function connectWebSocket(session: RemoteSession): Promise<void> {
  const config = session.config;
  if (!config.wsUrl) {
    throw new Error('WebSocket URL is required for websocket transport. Set wsUrl in the host config.');
  }

  return new Promise<void>((resolve, reject) => {
    try {
      const ws = new WebSocket(config.wsUrl!);
      const timeout = setTimeout(() => {
        ws.close();
        reject(new Error(`WebSocket connection timeout to ${config.wsUrl}`));
      }, 15000);

      ws.onopen = () => {
        clearTimeout(timeout);
        _wsConnections.set(session.id, ws);
        resolve();
      };

      // Per-command message handling is done in sendWsCommand via addEventListener.
      // No global onmessage handler to avoid double-processing with addEventListener listeners.

      ws.onerror = () => {
        clearTimeout(timeout);
        reject(new Error(`WebSocket connection failed to ${config.wsUrl}`));
      };

      ws.onclose = (event) => {
        _wsConnections.delete(session.id);
        if (session.status === 'connected') {
          session.status = 'disconnected';
          session.disconnectedAt = Date.now();
          notifyListeners(session);
        }
      };
    } catch (err: any) {
      reject(new Error(`Failed to create WebSocket: ${err.message}`));
    }
  });
}

// ─── SSH Transport (via companion shell server) ───

async function connectSshProxy(session: RemoteSession): Promise<void> {
  const config = session.config;
  if (!config.sshHost) {
    throw new Error('SSH host is required for ssh transport. Set sshHost in the host config.');
  }

  // Use the companion shell server to establish an SSH tunnel and then
  // connect a WebSocket through the tunnel to the remote agent relay.
  // This requires the shell server to support SSH tunneling.      // SSH transport disabled — shell execution was removed
      throw new Error('SSH transport is not available (shell execution was removed)');
}

// ─── Remote Execution ───

/**
 * Execute a command or code on the remote agent and return results.
 */
export async function executeOnRemote(
  sessionId: string,
  command: string,
  options?: { timeout?: number; type?: RemoteAction['type'] },
): Promise<RemoteAction> {
  const session = _sessions.get(sessionId);
  if (!session) {
    throw new Error(`Remote session "${sessionId}" not found. Connect first.`);
  }
  if (session.status !== 'connected') {
    throw new Error(`Remote session "${sessionId}" is not connected (status: ${session.status}).`);
  }

  const startTime = performance.now();
  const actionType = options?.type || 'command';

  try {
    switch (session.config.transport) {
      case 'websocket': {
        const ws = _wsConnections.get(sessionId);
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          throw new Error('WebSocket is not open. Reconnect and try again.');
        }

        // Send command via WebSocket and wait for response
        const result = await sendWsCommand(ws, command, options?.timeout);
        const action: RemoteAction = {
          id: generateId(),
          type: actionType,
          input: command,
          output: result.output,
          success: result.success,
          error: result.error,
          durationMs: Math.round(performance.now() - startTime),
          timestamp: Date.now(),
        };
        session.history.push(action);
        return action;
      }

      case 'ssh': {
        // SSH transport disabled — shell execution was removed
        throw new Error('SSH transport is not available (shell execution was removed)');
      }

      default:
        throw new Error(`Unsupported transport: ${session.config.transport}`);
    }
  } catch (err: any) {
    const action: RemoteAction = {
      id: generateId(),
      type: actionType,
      input: command,
      output: '',
      success: false,
      error: err.message || String(err),
      durationMs: Math.round(performance.now() - startTime),
      timestamp: Date.now(),
    };
    session.history.push(action);
    return action;
  }
}

/**
 * Send a command via WebSocket and wait for the response.
 */
function sendWsCommand(
  ws: WebSocket,
  command: string,
  timeoutMs: number = 60000,
): Promise<{ output: string; success: boolean; error?: string }> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      settle(new Error(`Remote command timed out after ${timeoutMs / 1000}s`));
    }, timeoutMs);

    const outputParts: string[] = [];
    let settled = false;

    function settle(err?: Error, result?: { output: string; success: boolean; error?: string }) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      ws.removeEventListener('message', onMessage);
      ws.removeEventListener('close', onClose);
      if (err) reject(err);
      else resolve(result!);
    }

    const onClose = () => {
      settle(new Error('WebSocket closed before command completed'));
    };
    ws.addEventListener('close', onClose);

    const onMessage = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'error') {
          settle(undefined, { output: '', success: false, error: data.content || data.error || 'Remote error' });
        } else if (data.type === 'result' || data.type === 'complete') {
          settle(undefined, {
            output: outputParts.join('\n') + (data.content ? '\n' + data.content : ''),
            success: true,
          });
        } else if (data.type === 'output' || data.type === 'stdout') {
          outputParts.push(data.content || data.text || '');
        } else if (data.type === 'stderr') {
          outputParts.push('[stderr] ' + (data.content || data.text || ''));
        } else {
          outputParts.push(event.data);
        }
      } catch {
        outputParts.push(event.data);
      }
    };

    ws.addEventListener('message', onMessage);

    // Remove the global onmessage handler if set (avoid duplicate processing)
    ws.onmessage = null;

    // Send the command
    ws.send(JSON.stringify({
      type: 'execute',
      command,
      id: generateId(),
      timestamp: Date.now(),
    }));
  });
}

// ─── Session State Listeners ───

/**
 * Subscribe to session state changes.
 */
export function onSessionChange(fn: (session: RemoteSession) => void): () => void {
  _sessionListeners.add(fn);
  return () => _sessionListeners.delete(fn);
}

function notifyListeners(session: RemoteSession): void {
  _sessionListeners.forEach(fn => fn(session));
}

// ─── Formatting Helpers ───

/**
 * Format a remote session for display.
 */
export function formatSession(session: RemoteSession): string {
  const lines: string[] = [];
  lines.push(`Session: ${session.id}`);
  lines.push(`Host: ${session.config.name}`);
  lines.push(`Transport: ${session.config.transport}`);
  lines.push(`Status: ${session.status}`);
  if (session.connectedAt) {
    lines.push(`Connected: ${new Date(session.connectedAt).toISOString()}`);
  }
  if (session.error) {
    lines.push(`Error: ${session.error}`);
  }
  if (session.remoteInfo) {
    if (session.remoteInfo.hostname) lines.push(`Remote hostname: ${session.remoteInfo.hostname}`);
    if (session.remoteInfo.platform) lines.push(`Platform: ${session.remoteInfo.platform}`);
  }
  lines.push(`Actions executed: ${session.history.length}`);
  return lines.join('\n');
}

/**
 * Format a remote action for display.
 */
export function formatAction(action: RemoteAction): string {
  const statusIcon = action.success ? '✓' : '✖';
  const timeLabel = `(${action.durationMs}ms)`;
  const inputPreview = action.input.length > 200
    ? action.input.slice(0, 200) + '...'
    : action.input;
  const outputPreview = action.output.length > 300
    ? action.output.slice(0, 300) + '...'
    : action.output;

  return [
    `${statusIcon} [${action.type}] ${timeLabel}`,
    `  Input: ${inputPreview}`,
    action.error ? `  Error: ${action.error}` : '',
    outputPreview ? `  Output: ${outputPreview}` : '',
  ].filter(Boolean).join('\n');
}

/**
 * Format all active sessions as a summary string.
 */
export function formatSessionsSummary(): string {
  const sessions = getConnectedSessions();
  if (sessions.length === 0) return 'No active remote sessions.';

  return sessions.map(s => formatSession(s)).join('\n\n---\n\n');
}

// ─── Session Cleanup ───

/**
 * Reset all remote sessions (for session cleanup).
 */
export function resetRemoteSessions(): void {
  disconnectAllSessions();
  _sessions.clear();
  _wsConnections.clear();
  for (const [id, timer] of _reconnectTimers) {
    clearTimeout(timer);
    _reconnectTimers.delete(id);
  }
}
