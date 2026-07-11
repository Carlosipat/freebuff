/**
 * hackSessionService.ts — Persist hacking mode sessions when incognito is disabled
 *
 * When the user is in incognito mode + hacking mode and disables incognito,
 * the hacking chat sessions are saved to KV storage for later review
 * under Settings → Privacy → Hacking Chats.
 */

import { kvGet, kvSet, kvDel } from './storageService';
import { Keys } from './keys';
import { getUid } from './authService';

// ─── Types ───

export interface SavedHackSession {
  /** Unique session ID (from the original incognito session) */
  id: string;
  /** Title of the session */
  title: string;
  /** When the session was created */
  createdAt: number;
  /** When the session was saved (incognito exit time) */
  savedAt: number;
  /** Number of messages in the session */
  messageCount: number;
}

// ─── Keys ───

function hackSessionsKey(uid: string): string {
  return `retrai:hacking_sessions:${uid}`;
}

function hackSessionMessagesKey(uid: string, sessionId: string): string {
  return `retrai:hacking_messages:${uid}:${sessionId}`;
}

// ─── API ───

/**
 * Save a hacking mode session from incognito cache to persistent KV storage.
 * Called when incognito is being disabled with active hacking mode.
 */
export async function saveHackingSession(
  sessionId: string,
  title: string,
  messages: any[],
  createdAt: number,
): Promise<void> {
  const uid = getUid();
  if (!uid || uid === 'guest') return;

  try {
    // Save the session metadata
    const key = hackSessionsKey(uid);
    const sessions: SavedHackSession[] = (await kvGet(key)) || [];
    if (!Array.isArray(sessions)) return;

    // Don't duplicate
    if (sessions.some(s => s.id === sessionId)) return;

    sessions.push({
      id: sessionId,
      title: title || 'Hacking session',
      createdAt,
      savedAt: Date.now(),
      messageCount: messages.length,
    });

    await kvSet(key, sessions);

    // Save the actual messages
    if (messages.length > 0) {
      await kvSet(hackSessionMessagesKey(uid, sessionId), messages);
    }
  } catch (e) {
    console.warn('[hackSessionService] Failed to save hacking session:', e);
  }
}

/**
 * Load all saved hacking sessions (metadata only, not messages).
 * Returns newest-first.
 */
export async function loadHackingSessions(): Promise<SavedHackSession[]> {
  const uid = getUid();
  if (!uid || uid === 'guest') return [];

  try {
    const sessions: SavedHackSession[] = (await kvGet(hackSessionsKey(uid))) || [];
    if (!Array.isArray(sessions)) return [];
    return sessions.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

/**
 * Load messages for a specific saved hacking session.
 */
export async function loadHackingSessionMessages(sessionId: string): Promise<any[]> {
  const uid = getUid();
  if (!uid || uid === 'guest') return [];

  try {
    const messages = await kvGet(hackSessionMessagesKey(uid, sessionId));
    return Array.isArray(messages) ? messages : [];
  } catch {
    return [];
  }
}

/**
 * Delete a specific saved hacking session and its messages.
 */
export async function deleteHackingSession(sessionId: string): Promise<void> {
  const uid = getUid();
  if (!uid || uid === 'guest') return;

  try {
    // Remove from sessions list
    const key = hackSessionsKey(uid);
    const sessions: SavedHackSession[] = (await kvGet(key)) || [];
    if (Array.isArray(sessions)) {
      const filtered = sessions.filter(s => s.id !== sessionId);
      await kvSet(key, filtered);
    }

    // Delete messages
    await kvDel(hackSessionMessagesKey(uid, sessionId)).catch(() => {});
  } catch (e) {
    console.warn('[hackSessionService] Failed to delete hacking session:', e);
  }
}

/**
 * Delete all saved hacking sessions.
 */
export async function clearAllHackingSessions(): Promise<void> {
  const uid = getUid();
  if (!uid || uid === 'guest') return;

  try {
    const key = hackSessionsKey(uid);
    const sessions: SavedHackSession[] = (await kvGet(key)) || [];
    if (Array.isArray(sessions)) {
      // Delete all message data
      for (const s of sessions) {
        await kvDel(hackSessionMessagesKey(uid, s.id)).catch(() => {});
      }
    }
    await kvSet(key, []);
  } catch (e) {
    console.warn('[hackSessionService] Failed to clear hacking sessions:', e);
  }
}

/**
 * Check if there are any saved hacking sessions.
 */
export async function hasHackingSessions(): Promise<boolean> {
  const sessions = await loadHackingSessions();
  return sessions.length > 0;
}
