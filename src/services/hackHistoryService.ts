/**
 * hackHistoryService.ts — Persist successful hack results
 *
 * Stores a history of successful hack attempts (WiFi passwords cracked,
 * credential captures, hash cracks, etc.) so users can review past results
 * via the /hackingmemory slash command.
 *
 * Each entry is stored in KV under a per-user key and includes:
 *   - type: what kind of hack (wifi_password, cracked_password, credential)
 *   - value: the password or credential captured
 *   - context: optional metadata (SSID, hash type, service name, etc.)
 *   - timestamp: when it was captured
 *   - source: the slash command used (/wifihack, /crack, etc.)
 */

import { kvGet, kvSet } from './storageService';
import { getUid } from './authService';
import { generateId } from '@/utils/helpers';

// ─── Types ───

export interface HackHistoryEntry {
  id: string;
  type: 'wifi_password' | 'cracked_password' | 'credential';
  value: string;
  /** Optional context like SSID, WiFi name, hash type, service name */
  context?: string;
  /** When the hack was successful */
  timestamp: number;
  /** Source command that produced this result */
  source?: string;
}

// ─── Key ───

function hackHistoryKey(uid: string): string {
  return 'retrai:hacking_memory:' + uid;
}

// ─── Public API ───

/**
 * Save a successful hack entry to persistent storage.
 * Automatically deduplicates: if an identical entry (same type + value + context)
 * already exists, it will not be duplicated.
 */
export async function saveHackEntry(entry: Omit<HackHistoryEntry, 'id'>): Promise<void> {
  const uid = getUid();
  if (!uid || uid === 'guest') return; // not persisted for guests

  const history = await loadHackHistoryRaw(uid);

  // Deduplicate: skip if same type + value + context already exists
  const duplicate = history.some(
    (e) => e.type === entry.type && e.value === entry.value && e.context === entry.context,
  );
  if (duplicate) return;

  const newEntry: HackHistoryEntry = {
    ...entry,
    id: generateId(),
    timestamp: entry.timestamp || Date.now(),
  };

  history.push(newEntry);

  try {
    await kvSet(hackHistoryKey(uid), history);
  } catch (err) {
    console.warn('[hackHistoryService] Failed to save hack entry:', err);
  }
}

/**
 * Load all hack history entries (most recent first).
 */
export async function loadHackHistory(): Promise<HackHistoryEntry[]> {
  const uid = getUid();
  if (!uid || uid === 'guest') return [];

  const history = await loadHackHistoryRaw(uid);
  return history.sort((a, b) => b.timestamp - a.timestamp);
}

/**
 * Delete a single hack entry by ID.
 */
export async function deleteHackEntry(entryId: string): Promise<void> {
  const uid = getUid();
  if (!uid || uid === 'guest') return;

  const history = await loadHackHistoryRaw(uid);
  const filtered = history.filter((e) => e.id !== entryId);
  try {
    await kvSet(hackHistoryKey(uid), filtered);
  } catch (err) {
    console.warn('[hackHistoryService] Failed to delete hack entry:', err);
  }
}

/**
 * Clear all hack history for the current user.
 */
export async function clearHackHistory(): Promise<void> {
  const uid = getUid();
  if (!uid || uid === 'guest') return;

  try {
    await kvSet(hackHistoryKey(uid), []);
  } catch (err) {
    console.warn('[hackHistoryService] Failed to clear hack history:', err);
  }
}

// ─── Internal ───

async function loadHackHistoryRaw(uid: string): Promise<HackHistoryEntry[]> {
  try {
    const data = await kvGet(hackHistoryKey(uid));
    if (Array.isArray(data)) return data as HackHistoryEntry[];
    return [];
  } catch {
    return [];
  }
}
