/**
 * puterUtils.ts — Puter Utilities API
 *
 * Wraps puter utility functions and properties:
 *   - print(text, options?)  → Print text to Puter console/output
 *   - randName()             → Generate random names
 *   - appID                  → Get current application ID
 *   - env                    → Access environment variables
 *
 * @see https://docs.puter.com/puter-utils/
 */

import { getPuter, isPuterReady } from './puter';

// ─── Readiness ───

function isPuterAvailable(): boolean {
  try {
    return isPuterReady() && typeof getPuter() === 'object';
  } catch {
    return false;
  }
}

// ─── puter.print() — Print Text ───

export interface PrintOptions {
  code?: boolean;
}

/**
 * Print text to the Puter console/output using puter.print().
 * Falls back to console.log if Puter is unavailable.
 */
export async function printText(text: string, options?: PrintOptions): Promise<void> {
  if (isPuterAvailable()) {
    try {
      const puter = getPuter();
      await puter.print(text, options || {});
      return;
    } catch {
      // Fall through
    }
  }
  // Fallback: console.log
  console.log(text);
}

// ─── puter.randName() — Random Name Generator ───

/**
 * Generate a random name using puter.randName().
 * Returns a randomly generated name string, or a fallback name if Puter is unavailable.
 */
export async function randName(): Promise<string> {
  if (isPuterAvailable()) {
    try {
      const puter = getPuter();
      const name = await puter.randName();
      if (name && typeof name === 'string') return name;
    } catch {
      // Fall through
    }
  }
  // Fallback: generate a simple random name
  const adjectives = ['Swift', 'Brave', 'Calm', 'Bold', 'Quiet', 'Bright', 'Cosmic', 'Noble', 'Prime', 'Humble'];
  const nouns = ['Phoenix', 'Tiger', 'Falcon', 'Dragon', 'Wolf', 'Lynx', 'Oracle', 'Apex', 'Nexus', 'Vortex'];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const num = Math.floor(Math.random() * 100);
  return `${adj}${noun}${num}`;
}

// ─── puter.appID — Application ID ───

/**
 * Get the current Puter application ID from puter.appID.
 * Returns the app ID string, or null if Puter is unavailable.
 */
export async function getAppID(): Promise<string | null> {
  if (isPuterAvailable()) {
    try {
      const puter = getPuter();
      const id = puter.appID;
      if (id && typeof id === 'string') return id;
    } catch {
      // Ignore
    }
  }
  return null;
}

// ─── puter.env — Environment Variables ───

/**
 * Get environment variables from puter.env.
 * Returns an object of env vars, or null if Puter is unavailable.
 * Optionally retrieve a specific env var by key.
 */
export async function getEnv(key?: string): Promise<Record<string, string> | string | null> {
  if (isPuterAvailable()) {
    try {
      const puter = getPuter();
      const env = puter.env;
      if (!env || typeof env !== 'object') return null;

      if (key) {
        const value = env[key];
        return typeof value === 'string' ? value : null;
      }

      // Return all env vars as a plain object
      const result: Record<string, string> = {};
      for (const k of Object.keys(env)) {
        const v = env[k];
        if (typeof v === 'string') {
          result[k] = v;
        }
      }
      return result;
    } catch {
      // Ignore
    }
  }
  return null;
}
