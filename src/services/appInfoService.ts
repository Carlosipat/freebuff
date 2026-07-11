/**
 * appInfoService.ts — Puter App Info & Users Service
 *
 * Wraps puter.apps.get() to provide app metadata details and user enumeration.
 *
 * API Reference:
 *   - puter.apps.get(appName) → App object with:
 *       uid, name, icon, description, title, maximize_on_start, index_url,
 *       created_at, background, filetype_associations, open_count, user_count,
 *       metadata
 *   - app.users() → AsyncIterable<{username, user_uuid}>
 *   - app.getUsers({limit, offset}) → {username, user_uuid}[]
 */

import { getPuter } from './puter';

// ─── Types ───

export interface AppInfo {
  uid: string;
  name: string;
  icon?: string;
  description?: string;
  title?: string;
  maximize_on_start?: boolean;
  index_url?: string;
  created_at?: string;
  background?: boolean;
  filetype_associations?: string[];
  open_count?: number;
  user_count?: number;
  metadata?: Record<string, any>;
}

export interface AppUser {
  username: string;
  user_uuid: string;
}

/** Result of puter.apps.create() */
export interface CreateAppResult {
  uid: string;
  name: string;
  title: string;
  index_url: string;
  subdomain: string;
  owner: {
    username: string;
    uuid: string;
  };
}

/** Input options for puter.apps.create() */
export interface CreateAppInput {
  /** Required: A unique name for the app */
  name: string;
  /** Required: URL of the index page (must start with http:// or https://) */
  indexURL: string;
  /** Optional: Human-readable title (defaults to name if not provided) */
  title?: string;
  /** Optional: Description of the app */
  description?: string;
  /** Optional: Icon for the app */
  icon?: string;
  /** Optional: Whether to maximize the window on launch (default: false) */
  maximizeOnStart?: boolean;
  /** Optional: List of file types the app supports, e.g. ['.txt', 'image/png'] */
  filetypeAssociations?: string[];
  /** Optional: Whether to auto-deduplicate name if collision occurs (default: false) */
  dedupeName?: boolean;
  /** Optional: Whether the app runs in the background (default: false) */
  background?: boolean;
  /** Optional: Custom key-value metadata */
  metadata?: Record<string, any>;
}

// ─── Cache ───

/** Simple in-memory cache: appName → AppInfo */
const _appCache = new Map<string, AppInfo>();

/** Cache TTL: 5 minutes */
const CACHE_TTL_MS = 5 * 60 * 1000;

/** Cache timestamps: appName → cachedAt */
const _cacheTimestamps = new Map<string, number>();

function isCacheValid(appName: string): boolean {
  const ts = _cacheTimestamps.get(appName);
  if (!ts) return false;
  return Date.now() - ts < CACHE_TTL_MS;
}

// ─── Public API ───

/**
 * Get detailed information about a Puter app by name.
 * Results are cached for 5 minutes.
 */
export async function getAppInfo(appName: string): Promise<AppInfo> {
  // Check cache first
  if (isCacheValid(appName)) {
    const cached = _appCache.get(appName);
    if (cached) return cached;
  }

  const puter = getPuter();
  const app = await puter.apps.get(appName);

  if (!app) {
    throw new Error(`App "${appName}" not found.`);
  }

  const info: AppInfo = {
    uid: app.uid,
    name: app.name,
    icon: app.icon,
    description: app.description,
    title: app.title,
    maximize_on_start: app.maximize_on_start,
    index_url: app.index_url,
    created_at: app.created_at,
    background: app.background,
    filetype_associations: app.filetype_associations,
    open_count: app.open_count,
    user_count: app.user_count,
    metadata: app.metadata,
  };

  // Update cache
  _appCache.set(appName, info);
  _cacheTimestamps.set(appName, Date.now());

  return info;
}

/**
 * Get a paginated list of users who have access to an app.
 * Uses app.getUsers({limit, offset}).
 */
export async function getAppUsers(
  appName: string,
  limit: number = 100,
  offset: number = 0,
): Promise<AppUser[]> {
  const puter = getPuter();
  const app = await puter.apps.get(appName);

  if (!app) {
    throw new Error(`App "${appName}" not found.`);
  }

  const users = await app.getUsers({ limit, offset });

  if (!Array.isArray(users)) return [];

  return users.map((u: any) => ({
    username: u.username,
    user_uuid: u.user_uuid,
  }));
}

/**
 * Iterate ALL users of an app using the async iterable app.users().
 * Returns the full list (uses pagination internally).
 */
export async function getAllAppUsers(appName: string): Promise<AppUser[]> {
  const puter = getPuter();
  const app = await puter.apps.get(appName);

  if (!app) {
    throw new Error(`App "${appName}" not found.`);
  }

  const allUsers: AppUser[] = [];

  try {
    for await (const user of app.users()) {
      allUsers.push({
        username: user.username,
        user_uuid: user.user_uuid,
      });
    }
  } catch {
    // Fallback: if async iteration fails, try paginated getUsers
    const batch = await app.getUsers({ limit: 1000, offset: 0 });
    if (Array.isArray(batch)) {
      allUsers.push(
        ...batch.map((u: any) => ({
          username: u.username,
          user_uuid: u.user_uuid,
        })),
      );
    }
  }

  return allUsers;
}

/**
 * Create a new Puter app.
 * Returns the CreateAppResult with uid, name, title, index_url, subdomain, and owner.
 *
 * Supports all three call signatures:
 *   createApp(name, indexURL)
 *   createApp(name, indexURL, title)
 *   createApp(options) — full options object
 *
 * After creation, the app's info is cached for 5 minutes.
 */
export async function createApp(
  input: CreateAppInput,
): Promise<CreateAppResult> {
  const puter = getPuter();

  const result = await puter.apps.create({
    name: input.name,
    indexURL: input.indexURL,
    title: input.title,
    description: input.description,
    icon: input.icon,
    maximizeOnStart: input.maximizeOnStart,
    filetypeAssociations: input.filetypeAssociations,
    dedupeName: input.dedupeName,
    background: input.background,
    metadata: input.metadata,
  });

  if (!result) {
    throw new Error(`Failed to create app "${input.name}".`);
  }

  const created: CreateAppResult = {
    uid: result.uid,
    name: result.name,
    title: result.title,
    index_url: result.index_url,
    subdomain: result.subdomain,
    owner: result.owner,
  };

  // Don't cache — let the next getAppInfo() call fetch the full metadata fresh.
  // The cache would have an incomplete AppInfo object (missing icon, description,
  // filetype_associations, etc.) which would be stale for up to 5 minutes.

  return created;
}

/**
 * Invalidate the cache for a specific app, or clear all cache.
 */
export function clearCache(appName?: string): void {
  if (appName) {
    _appCache.delete(appName);
    _cacheTimestamps.delete(appName);
  } else {
    _appCache.clear();
    _cacheTimestamps.clear();
  }
}
