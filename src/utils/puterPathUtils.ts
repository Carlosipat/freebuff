/**
 * puterPathUtils.ts — Puter FS Path Resolution
 *
 * Maps well-known logical directory names to Puter FS paths dynamically
 * based on the logged-in user's username. NEVER hardcode usernames
 * — this would cause all users to write to the same folder.
 *
 * Well-known directories:
 *   Home     → /users/{username}
 *   Documents → /{username}/Documents
 *   Public   → /{username}/Public
 *   Pictures → /{username}/Pictures
 *   Desktop  → /{username}/Desktop
 *   Videos   → /{username}/Videos
 *   Trash    → /{username}/Trash
 *
 * Usage:
 *   const dirs = getWellKnownDirs(username);
 *   const path = `${dirs.documents}/report.pdf`;
 *   // → '/alice/Documents/report.pdf'
 */

/** All well-known directory names for validation */
export const WELL_KNOWN_DIR_NAMES = [
  'home',
  'documents',
  'public',
  'pictures',
  'desktop',
  'videos',
  'trash',
] as const;

/** Well-known directory keys type */
export type WellKnownDirName = (typeof WELL_KNOWN_DIR_NAMES)[number];

/**
 * Generate well-known directory paths for a given username.
 * NEVER hardcode a username — always pass the current user's username
 * to ensure proper data isolation between users.
 *
 * @param username - The Puter username of the currently logged-in user
 * @returns A record mapping directory names to absolute Puter FS paths
 *
 * @example
 *   const dirs = getWellKnownDirs('alice');
 *   dirs.documents  → '/alice/Documents'
 *   dirs.pictures   → '/alice/Pictures'
 *   dirs.home       → '/users/alice'
 */
export function getWellKnownDirs(username: string): Record<WellKnownDirName, string> {
  const safeName = username.replace(/[^a-zA-Z0-9._-]/g, '_');
  return {
    home: `/users/${safeName}`,
    documents: `/${safeName}/Documents`,
    public: `/${safeName}/Public`,
    pictures: `/${safeName}/Pictures`,
    desktop: `/${safeName}/Desktop`,
    videos: `/${safeName}/Videos`,
    trash: `/${safeName}/Trash`,
  };
}
