/**
 * hostingService.ts — Puter hosting helper
 *
 * Wraps common host creation/update calls and returns a stable preview URL.
 */

import { getPuter } from './puter';

function normalizeSiteName(siteName: string) {
  return siteName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function extractUrl(result: any): string | null {
  if (!result) return null;
  return result.url || result.siteUrl || result.previewUrl || result.publicUrl || result.deployUrl || null;
}

async function tryHostingCall(name: string, options: any): Promise<any> {
  const puter = getPuter();
  if (!puter.hosting) {
    throw new Error('No compatible Puter hosting method available.');
  }

  const hosting = puter.hosting;

  const candidates = [
    ['create', hosting.create],
    ['update', hosting.update],
    ['publish', hosting.publish],
    ['deploy', hosting.deploy],
  ] as const;

  for (const [_methodName, method] of candidates) {
    if (typeof method === 'function') {
      try {
        return await method.call(hosting, options);
      } catch (err: any) {
        const text = String(err?.message || err || '');
        if (!text.toLowerCase().includes('already exists') && !text.toLowerCase().includes('exists')) {
          continue;
        }
      }
    }
  }

  throw new Error('No compatible Puter hosting method available.');
}

export async function isHostingAvailable(): Promise<boolean> {
  try {
    const puter = getPuter();
    if (!puter.hosting) return false;
    const candidates = ['create', 'update', 'publish', 'deploy'];
    return candidates.some(m => typeof puter.hosting[m] === 'function');
  } catch {
    return false;
  }
}

export async function publishPreviewSite(siteName: string, rootPath: string): Promise<string> {
  // Quick check before attempting — avoids 400 errors from Puter API when hosting is unavailable
  if (!(await isHostingAvailable())) {
    throw new Error('No compatible Puter hosting method available.');
  }

  const normalizedName = normalizeSiteName(siteName);
  const options = {
    name: normalizedName,
    root: rootPath,
    source: rootPath,
    directory: rootPath,
    path: rootPath,
  };

  const result = await tryHostingCall(normalizedName, options);
  const url = extractUrl(result);
  if (!url) {
    throw new Error('Puter hosting returned no preview URL.');
  }
  return url;
}

// ─── Site Inventory ───

/**
 * List all published sites for the current user.
 */
export async function listSites(): Promise<any[]> {
  try {
    const puter = getPuter();
    if (puter.hosting && typeof puter.hosting.list === 'function') {
      const result = await puter.hosting.list();
      if (Array.isArray(result)) return result;
      if (result?.sites && Array.isArray(result.sites)) return result.sites;
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Get details for a single published site.
 */
export async function getSite(name: string): Promise<any | null> {
  try {
    const puter = getPuter();
    if (puter.hosting && typeof puter.hosting.get === 'function') {
      const result = await puter.hosting.get(name);
      return result || null;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Delete/unpublish a site.
 */
export async function deleteSite(name: string): Promise<boolean> {
  try {
    const puter = getPuter();
    if (puter.hosting && typeof puter.hosting.delete === 'function') {
      await puter.hosting.delete(name);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
