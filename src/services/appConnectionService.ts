/**
 * appConnectionService.ts — Puter App Connection Manager
 *
 * Manages AppConnection instances for inter-app communication via Puter.js.
 * The AI can launch apps, send/receive messages, and close apps through
 * these connections.
 *
 * API Reference:
 *   - puter.ui.launchApp(appName) → AppConnection
 *   - puter.ui.parentApp() → AppConnection | null
 *   - appConnection.on('message', handler)
 *   - appConnection.on('close', handler)
 *   - appConnection.off(event, handler)
 *   - appConnection.postMessage(message)
 *   - appConnection.close()
 *   - appConnection.usesSDK (boolean)
 */

import { getPuter } from './puter';

// ─── Types ───

export interface AppConnectionHandle {
  /** Unique ID for this connection (used to reference it in tool calls) */
  id: string;
  /** The launched app name */
  appName: string;
  /** Timestamp when the connection was established */
  createdAt: number;
  /** Whether the target app uses the Puter.js SDK */
  usesSDK: boolean;
  /** Whether this is the parent app connection (vs a launched child) */
  isParent: boolean;
  /** Whether the connection is still open */
  isOpen: boolean;
}

// ─── State ───

/** Map of connectionId → internal AppConnection object (from Puter.js SDK) */
const _connections = new Map<string, any>();

/** Map of connectionId → metadata for the AI */
const _handles = new Map<string, AppConnectionHandle>();

/** Auto-incrementing ID counter */
let _nextId = 1;

// ─── Listeners ───

/** Registered message listeners: connectionId → handler */
const _messageListeners = new Map<string, (msg: any) => void>();

/** Buffered received messages: connectionId → messages[] */
const _messageBuffers = new Map<string, any[]>();

/** Buffered close events: connectionId → closeData */
const _closeEventBuffers = new Map<string, any>();

/** Registered close listeners: connectionId → handler */
const _closeListeners = new Map<string, () => void>();

// ─── Public API ───

/**
 * Launch a Puter app and get an AppConnection.
 * Returns a handle with metadata and stores the internal connection.
 */
export async function launchApp(
  appName: string,
): Promise<AppConnectionHandle> {
  const puter = getPuter();
  const connection = await puter.ui.launchApp(appName);

  const id = `app_${_nextId++}`;
  const now = Date.now();

  const handle: AppConnectionHandle = {
    id,
    appName,
    createdAt: now,
    usesSDK: !!connection.usesSDK,
    isParent: false,
    isOpen: true,
  };

  _connections.set(id, connection);
  _handles.set(id, handle);

  // Set up default close listener to update state and buffer close event
  const closeHandler = (closeData?: any) => {
    const h = _handles.get(id);
    if (h) {
      h.isOpen = false;
    }
    // Buffer close event data so the AI can read it
    if (closeData) {
      _closeEventBuffers.set(id, closeData);
    }
    _connections.delete(id);
  };
  _closeListeners.set(id, closeHandler);
  connection.on('close', closeHandler);

  return handle;
}

/**
 * Get the parent app connection (when this app was launched by another app).
 * Returns null if not launched by another app.
 */
export async function getParentApp(): Promise<AppConnectionHandle | null> {
  const puter = getPuter();
  const connection = puter.ui.parentApp();

  if (!connection) return null;

  const id = `parent_app`;
  const now = Date.now();

  // If we already have a parent connection, return it
  if (_handles.has(id)) {
    return _handles.get(id)!;
  }

  const handle: AppConnectionHandle = {
    id,
    appName: 'parent',
    createdAt: now,
    usesSDK: !!connection.usesSDK,
    isParent: true,
    isOpen: true,
  };

  _connections.set(id, connection);
  _handles.set(id, handle);

  const closeHandler = (closeData?: any) => {
    const h = _handles.get(id);
    if (h) h.isOpen = false;
    if (closeData) {
      _closeEventBuffers.set(id, closeData);
    }
    _connections.delete(id);
  };
  _closeListeners.set(id, closeHandler);
  connection.on('close', closeHandler);

  return handle;
}

/**
 * Post a message to a connected app.
 */
export async function postMessage(
  connectionId: string,
  message: any,
): Promise<boolean> {
  const connection = _connections.get(connectionId);
  if (!connection) return false;
  if (!connection.usesSDK) return false;

  try {
    connection.postMessage(message);
    return true;
  } catch {
    return false;
  }
}

/**
 * Close a connected app.
 */
export async function closeApp(connectionId: string): Promise<boolean> {
  const connection = _connections.get(connectionId);
  if (!connection) return false;

  try {
    connection.close();
    const handle = _handles.get(connectionId);
    if (handle) handle.isOpen = false;
    _connections.delete(connectionId);
    _handles.delete(connectionId);
    _messageListeners.delete(connectionId);
    _closeListeners.delete(connectionId);
    return true;
  } catch {
    return false;
  }
}

/**
 * Register a message listener for a connection.
 * Returns an unsubscribe function.
 */
export function onMessage(
  connectionId: string,
  handler: (message: any) => void,
): () => void {
  const connection = _connections.get(connectionId);
  if (!connection) return () => {};

  // Remove any existing listener for this connection
  const existing = _messageListeners.get(connectionId);
  if (existing) {
    connection.off('message', existing);
  }

  const wrappedHandler = (msg: any) => {
    // Buffer the message for later retrieval via readMessages()
    if (!_messageBuffers.has(connectionId)) {
      _messageBuffers.set(connectionId, []);
    }
    _messageBuffers.get(connectionId)!.push(msg);
    // Also invoke the caller's handler if provided
    handler(msg);
  };

  _messageListeners.set(connectionId, wrappedHandler);
  connection.on('message', wrappedHandler);

  return () => {
    connection.off('message', wrappedHandler);
    _messageListeners.delete(connectionId);
  };
}

/**
 * Read all buffered messages for a connection and clear the buffer.
 * Returns an empty array if no messages are available.
 */
export function readMessages(connectionId: string): any[] {
  const messages = _messageBuffers.get(connectionId);
  if (!messages || messages.length === 0) return [];
  _messageBuffers.delete(connectionId);
  return messages;
}

/**
 * Read all buffered messages for a connection WITHOUT clearing the buffer.
 * Returns an empty array if no messages are available.
 */
export function peekMessages(connectionId: string): any[] {
  const messages = _messageBuffers.get(connectionId);
  if (!messages || messages.length === 0) return [];
  return [...messages];
}

/**
 * Get a handle by connection ID. Returns null if not found.
 */
export function getHandle(connectionId: string): AppConnectionHandle | null {
  return _handles.get(connectionId) || null;
}

/**
 * List all active app connections.
 */
export function listConnections(): AppConnectionHandle[] {
  return Array.from(_handles.values()).filter((h) => h.isOpen);
}

/**
 * Get the raw connection object (for internal use).
 */
export function getRawConnection(connectionId: string): any {
  return _connections.get(connectionId) || null;
}

/**
 * Clean up all connections (on shutdown/reset).
 */
export function cleanupAll(): void {
  for (const [id, conn] of _connections) {
    try {
      // Unregister listeners before closing
      const msgHandler = _messageListeners.get(id);
      if (msgHandler) conn.off('message', msgHandler);
      const closeHandler = _closeListeners.get(id);
      if (closeHandler) conn.off('close', closeHandler);
      conn.close();
    } catch { /* ignore */ }
  }
  _connections.clear();
  _handles.clear();
  _messageListeners.clear();
  _messageBuffers.clear();
  _closeEventBuffers.clear();
  _closeListeners.clear();
}
