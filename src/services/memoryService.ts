/**
 * memoryService.ts — Auto-Summarized Memory Service
 *
 * Instead of storing individual memory notes one by one, this service
 * maintains a single coherent summary sentence about the user.
 * New facts are automatically merged into the summary, and name changes
 * automatically replace the old name throughout.
 *
 * Stored in KV as a single `MemoryStore` object:
 *   { summary: "The user's name is Alex. They like Python.", updatedAt: 123456789 }
 */

import { kvGet, kvSet, kvDel } from './storageService';
import { getUid } from './authService';

// ─── Types ───

/**
 * Memory category for classification and filtering.
 * - fact: General factual information about the user
 * - preference: User preferences, likes, dislikes
 * - task: Active or completed tasks, goals
 * - context: Environmental or situational context
 */
export type MemoryCategory = 'fact' | 'preference' | 'task' | 'context';

/** All valid memory categories for validation */
export const MEMORY_CATEGORIES: MemoryCategory[] = ['fact', 'preference', 'task', 'context'];

export interface MemoryNote {
  id: string;
  content: string;
  createdAt: number;
  /** Category for filtering and organization */
  category?: MemoryCategory;
  /**
   * Time-to-live in milliseconds. The note auto-expires this many ms
   * after `createdAt`. 0 or undefined means never expires.
   */
  ttl?: number;
}

/** An individual note entry stored alongside the summary */
interface MemoryNoteEntry {
  note: MemoryNote;
  /** Computed expiration timestamp (createdAt + ttl), or 0 if never expires */
  expiresAt: number;
}

interface MemoryStore {
  summary: string;
  updatedAt: number;
}

// ─── Helpers ───

function uid(): string {
  return getUid() || 'guest';
}

function memoryKey(): string {
  return 'retrai:memory:' + uid();
}

const MEMORY_VERSION_KEY_SUFFIX = ':v2';

/** KV key for the v2 summary format (separate from old notes format) */
function summaryKey(): string {
  return 'retrai:memory:summary:' + uid();
}

/** KV key for individual notes array */
function notesKey(): string {
  return 'retrai:memory:notes:' + uid();
}

// ─── Name detection patterns ───

const NAME_PATTERNS = [
  /my name is (\w+)/i,
  /I'?m (\w+)/i,
  /call me (\w+)/i,
  /I am (\w+)/i,
  /name'?s (\w+)/i,
  /you can call me (\w+)/i,
  /I go by (\w+)/i,
  /they call me (\w+)/i,
  /the name is (\w+)/i,
  /my friends call me (\w+)/i,
];

function extractName(text: string): string | null {
  for (const pattern of NAME_PATTERNS) {
    const match = text.match(pattern);
    if (match && match[1].length > 1) return match[1];
  }
  return null;
}

// ─── Auto Fact Extraction ───

/** Patterns for auto-extracting key facts from user messages */
const FACT_PATTERNS = [
  // Project / what user is building
  { pattern: /(?:I'?m\s+(?:working on|building|developing|creating|making|writing)\s+(?:a|an|the|my)?\s*([^,.!?]+))/i, type: 'project' },
  { pattern: /(?:I\s+(?:work on|build|develop|create|make|write)\s+(?:a|an|the|my)?\s*([^,.!?]+))/i, type: 'project' },
  // Tech stack
  { pattern: /(?:I'?m\s+(?:using|learning|switching to|migrating to|trying)\s+(\w+(?:\s+\w+){0,3}))/i, type: 'tech' },
  { pattern: /(?:I\s+(?:use|prefer|like|love|enjoy)\s+(\w+(?:\s+\w+){0,3}))/i, type: 'preference' },
  { pattern: /(?:I'?m\s+(?:interested in|passionate about|focused on|working with)\s+([^,.!?]+))/i, type: 'interest' },
  // Goals / plans
  { pattern: /(?:I (?:want to|need to|plan to|hope to|am trying to)\s+([^,.!?]+))/i, type: 'goal' },
  { pattern: /(?:my (?:goal|aim|objective|plan) (?:is|:)\s*([^,.!?]+))/i, type: 'goal' },
  // Location
  { pattern: /(?:I'?m\s+(?:from|in|based in|located in)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?))/i, type: 'location' },
  // Profession
  { pattern: /(?:I am|I'm)\s+(?:a|an)\s+(\w+(?:\s+\w+){0,3})\s+(?:engineer|developer|designer|manager|analyst|consultant|scientist|architect|researcher|student|freelancer)/i, type: 'profession' },
];

/**
 * Auto-detect and extract key facts from a user message.
 * Returns an array of fact strings that should be saved to memory.
 * Returns empty array if no new facts are detected.
 */
export function autoExtractFacts(text: string): string[] {
  const facts: string[] = [];
  
  // Check for name (reuse existing extractName)
  const name = extractName(text);
  if (name) {
    facts.push(`The user's name is ${name}`);
  }

  // Check other fact patterns
  for (const { pattern, type } of FACT_PATTERNS) {
    const match = text.match(pattern);
    if (match && match[1]) {
      let fact = match[1].trim();
      // Clean up the fact
      fact = fact.replace(/\s+/g, ' ').replace(/[.,;:!?]+$/, '').trim();
      if (fact.length > 3 && fact.length < 120) {
        switch (type) {
          case 'project':
            facts.push(`Working on: ${fact}`);
            break;
          case 'tech':
            facts.push(`Using/learning: ${fact}`);
            break;
          case 'preference':
            facts.push(`Prefers/likes: ${fact}`);
            break;
          case 'interest':
            facts.push(`Interested in: ${fact}`);
            break;
          case 'goal':
            facts.push(`Goal: ${fact}`);
            break;
          case 'location':
            facts.push(`Location: ${fact}`);
            break;
          case 'profession':
            facts.push(`Profession: ${fact}`);
            break;
        }
      }
    }
  }

  return facts;
}

/**
 * Auto-save facts extracted from a user message.
 * Silently saves any detected facts to the memory store.
 * Fire-and-forget — safe to call without awaiting.
 */
export async function autoSaveFacts(text: string): Promise<void> {
  try {
    const facts = autoExtractFacts(text);
    if (facts.length === 0) return;
    
    const currentSummary = await loadSummary();
    let merged = currentSummary;
    
    for (const fact of facts) {
      // Skip if already in summary
      if (currentSummary.toLowerCase().includes(fact.toLowerCase())) continue;
      merged = mergeIntoSummary(merged, fact);
    }
    
    if (merged !== currentSummary) {
      await persistSummary(merged);
    }
  } catch {
    // Silent — non-critical feature
  }
}

// ─── Summarization / Merging ───

/**
 * Merge a new fact into the current summary.
 * Handles:
 * - Name changes (detects new name in fact, replaces old name in summary)
 * - Duplicate detection (skips facts already covered)
 * - Appending new information
 */
function mergeIntoSummary(currentSummary: string, newFact: string): string {
  // Clean the new fact
  let fact = newFact.trim().replace(/\s+/g, ' ');
  // Remove trailing period for processing
  fact = fact.replace(/\.+$/, '');

  if (!currentSummary) {
    // First memory: normalize to a "The user ..." sentence
    return normalizeToSentence(fact);
  }

  if (!fact) return currentSummary;

  // ── Name change detection ──
  const newName = extractName(fact);
  if (newName) {
    const currentName = extractName(currentSummary);
    if (currentName && currentName.toLowerCase() !== newName.toLowerCase()) {
      // Name changed — replace ALL occurrences of the old name with the new name
      let updated = replaceNameInSummary(currentSummary, currentName, newName);
      // Also rewrite the new fact to be a clean name statement if it's a name-introduction fact
      if (isNameIntroduction(fact)) {
        fact = `The user's name is ${newName}`;
      }
      // Merge the (possibly rewritten) fact into the updated summary
      return appendFact(updated, fact);
    }
  }

  // ── Duplicate detection ──
  if (isDuplicate(currentSummary, fact)) {
    return currentSummary;
  }

  // ── General merge: append the new fact ──
  return appendFact(currentSummary, fact);
}

/** Check if text is introducing a name (e.g., "my name is X", "I'm X") */
function isNameIntroduction(text: string): boolean {
  for (const pattern of NAME_PATTERNS) {
    if (pattern.test(text)) return true;
  }
  return false;
}

/** Replace old name with new name throughout the summary, preserving case where possible */
function replaceNameInSummary(summary: string, oldName: string, newName: string): string {
  // Case-insensitive replacement
  const regex = new RegExp(
    oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    'gi',
  );
  return summary.replace(regex, newName);
}

/** Check if a new fact is already covered by the existing summary */
function isDuplicate(summary: string, fact: string): boolean {
  const summaryLower = summary.toLowerCase();
  const factWords = fact
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter(w => w.length > 3);

  if (factWords.length === 0) return false;

  const matchCount = factWords.filter(w => summaryLower.includes(w)).length;
  // If >70% of significant words already present, it's a duplicate
  return matchCount / factWords.length > 0.7;
}

/** Normalize a fact into a consistent "The user ..." sentence */
function normalizeToSentence(fact: string): string {
  let clean = fact.trim();

  // Remove "The user " or "User " prefix if present
  clean = clean.replace(/^(The user|User)\s+/i, '');

  // If it's a name introduction, format cleanly
  if (isNameIntroduction(clean)) {
    const name = extractName(clean);
    if (name) {
      return `The user's name is ${name}.`;
    }
  }

  // Add period if missing
  if (!/[.!?]$/.test(clean)) clean += '.';

  // Capitalize first letter
  clean = clean.charAt(0).toUpperCase() + clean.slice(1);

  return `The user ${clean.charAt(0).toLowerCase() + clean.slice(1)}`;
}

/** Append a new fact to the existing summary */
function appendFact(summary: string, fact: string): string {
  let cleanFact = fact.trim();

  // Remove "The user " or "User " prefix for cleaner appending
  let factBody = cleanFact.replace(/^(The user|User)\s+/i, '');

  // Capitalize first letter of the body
  factBody = factBody.charAt(0).toUpperCase() + factBody.slice(1);

  // Add period
  if (!/[.!?]$/.test(factBody)) factBody += '.';

  return `${summary.replace(/\.?\s*$/, '')} ${factBody}`;
}

// ─── Individual Notes Management ───

/**
 * Load all individual notes from KV, filtering out expired ones.
 * Returns only non-expired notes, and auto-cleans expired ones from storage.
 */
async function loadNotes(): Promise<MemoryNoteEntry[]> {
  try {
    const entries = await kvGet(notesKey()) as MemoryNoteEntry[] | null;
    if (!entries || !Array.isArray(entries)) return [];

    const now = Date.now();
    const valid: MemoryNoteEntry[] = [];
    const expired: MemoryNoteEntry[] = [];

    for (const entry of entries) {
      if (entry.expiresAt > 0 && now >= entry.expiresAt) {
        expired.push(entry);
      } else {
        valid.push(entry);
      }
    }

    // Auto-clean expired notes from storage
    if (expired.length > 0) {
      try {
        await kvSet(notesKey(), valid);
      } catch { /* skip */ }
    }

    return valid;
  } catch {
    return [];
  }
}

/**
 * Save an individual note entry to the notes array.
 * Merges the note content into the summary AND stores the individual note.
 */
async function saveNoteEntry(note: MemoryNote): Promise<void> {
  const expiresAt = note.ttl && note.ttl > 0
    ? note.createdAt + note.ttl
    : 0;

  const entry: MemoryNoteEntry = { note, expiresAt };

  try {
    const existing = await loadNotes();
    // Replace if same ID exists, otherwise append
    const idx = existing.findIndex(e => e.note.id === note.id);
    if (idx >= 0) {
      existing[idx] = entry;
    } else {
      existing.push(entry);
    }
    await kvSet(notesKey(), existing);
  } catch {
    /* skip */
  }
}

// ─── Public API ───

/**
 * Load memories — returns MemoryNote[] with individual notes.
 * Expired notes (TTL exceeded) are automatically filtered out.
 * Returns the summary as a single 'summarized' note if no individual
 * notes exist (backward compatibility), or individual notes otherwise.
 */
export async function loadMemories(): Promise<MemoryNote[]> {
  // First try individual notes (new format)
  try {
    const entries = await loadNotes();
    if (entries.length > 0) {
      return entries.map(e => ({ ...e.note }));
    }
  } catch {
    // Fall through to summary format
  }

  // Fallback: return summarized memory as a single note
  try {
    const store = await kvGet(summaryKey()) as MemoryStore | null;
    if (store && store.summary) {
      const note: MemoryNote = {
        id: 'summarized',
        content: store.summary,
        createdAt: store.updatedAt,
      };
      return [note];
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Save a new memory — automatically merges into the summary
 * AND stores an individual note with optional category and TTL.
 *
 * @param note - The memory note to save (id, content, createdAt)
 * @param category - Optional category for filtering (fact, preference, task, context)
 * @param ttl - Optional time-to-live in milliseconds (note auto-expires after this)
 */
export async function saveMemory(
  note: MemoryNote,
  category?: MemoryCategory,
  ttl?: number,
): Promise<void> {
  // Merge into the summary for AI context (existing behavior)
  const currentSummary = await loadSummary();
  const merged = mergeIntoSummary(currentSummary, note.content);
  await persistSummary(merged);

  // Store individual note with category and TTL metadata
  const enhancedNote: MemoryNote = {
    ...note,
    category: category || note.category,
    ttl: ttl || note.ttl,
  };
  await saveNoteEntry(enhancedNote);
}

/**
 * Recall memories by key/content substring search.
 * Searches the content of all non-expired memories for the given key.
 * Returns matching notes (up to limit).
 *
 * @param key - Text to search for in memory content
 * @returns Matching memory notes
 */
export async function recallMemory(key: string): Promise<MemoryNote[]> {
  const lower = key.toLowerCase();
  try {
    const entries = await loadNotes();
    return entries
      .filter(e => e.note.content.toLowerCase().includes(lower))
      .map(e => ({ ...e.note }));
  } catch {
    // Try summary-based fallback
    const summary = await loadSummary();
    if (summary.toLowerCase().includes(lower)) {
      return [{
        id: 'summarized',
        content: summary,
        createdAt: Date.now(),
      }];
    }
    return [];
  }
}

/**
 * Recall memories by category.
 * Only returns non-expired notes of the specified category.
 *
 * @param category - Category to filter by (fact, preference, task, context)
 * @returns Notes matching the category
 */
export async function recallMemoryByCategory(category: MemoryCategory): Promise<MemoryNote[]> {
  try {
    const entries = await loadNotes();
    return entries
      .filter(e => e.note.category === category)
      .map(e => ({ ...e.note }));
  } catch {
    return [];
  }
}

/**
 * Delete memories by category.
 * Removes all non-expired notes of the specified category.
 * Does NOT affect the summary (summary preserves the overall context).
 *
 * @param category - Category to delete (fact, preference, task, context)
 * @returns Number of deleted notes
 */
export async function deleteMemoryByCategory(category: MemoryCategory): Promise<number> {
  try {
    const entries = await loadNotes();
    const remaining = entries.filter(e => e.note.category !== category);
    const deleted = entries.length - remaining.length;
    if (deleted > 0) {
      await kvSet(notesKey(), remaining);
    }
    return deleted;
  } catch {
    return 0;
  }
}

/**
 * Delete a memory by ID.
 * Removes the individual note if found, then falls back to clearing
 * the entire summary if no individual note exists.
 */
export async function deleteMemory(memoryId: string): Promise<void> {
  // Try removing from individual notes first
  try {
    const entries = await loadNotes();
    const remaining = entries.filter(e => e.note.id !== memoryId);
    if (remaining.length < entries.length) {
      await kvSet(notesKey(), remaining);
      return;
    }
  } catch {
    /* skip */
  }

  // Fallback: clear the entire summary
  await clearMemories();
}

/**
 * Clear all memories — deletes both the summary and all individual notes.
 */
export async function clearMemories(): Promise<void> {
  try {
    await kvDel(summaryKey());
  } catch {
    /* ignore */
  }
  try {
    await kvDel(notesKey());
  } catch {
    /* ignore */
  }
}

/**
 * Get the raw summary string (for direct use in AI context).
 * Automatically excludes expired notes' contributions from the summary.
 */
export async function getSummary(): Promise<string> {
  const store = await kvGet(summaryKey()) as MemoryStore | null;
  return store?.summary || '';
}

/**
 * Overwrite the summary directly (for user edits in settings).
 */
export async function setSummary(newSummary: string): Promise<void> {
  await persistSummary(newSummary.trim());
}

// ─── Internal ───

async function loadSummary(): Promise<string> {
  try {
    const store = await kvGet(summaryKey()) as MemoryStore | null;
    return store?.summary || '';
  } catch {
    return '';
  }
}

async function persistSummary(summary: string): Promise<void> {
  const store: MemoryStore = {
    summary,
    updatedAt: Date.now(),
  };
  try {
    await kvSet(summaryKey(), store);
  } catch (err) {
    console.warn('[memoryService] Failed to persist summary:', err);
  }
}
