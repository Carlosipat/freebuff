/**
 * puterPerms.ts — Puter Permissions API
 *
 * Wraps puter.perms.* APIs for requesting access to user data and resources:
 *   - request(permString)  → Request a specific permission string
 *   - requestEmail()       → User's email address
 *   - requestReadDesktop() / requestWriteDesktop() → Desktop folder access
 *   - requestReadDocuments() / requestWriteDocuments() → Documents folder access
 *   - requestReadPictures() / requestWritePictures() → Pictures folder access
 *   - requestReadVideos() / requestWriteVideos() → Videos folder access
 *   - requestReadApps() / requestManageApps() → Apps management
 *   - requestReadSubdomains() / requestManageSubdomains() → Subdomains management
 *
 * All functions gracefully handle unavailability in non-Puter environments.
 *
 * @see https://docs.puter.com/puter-perms/
 */

import { getPuter, isPuterReady } from './puter';

// ─── Readiness ───

function isPermsAvailable(): boolean {
  try {
    return isPuterReady() && typeof getPuter().perms === 'object' && getPuter().perms !== null;
  } catch {
    return false;
  }
}

// ─── Types ───

export interface PermsResult<T = string> {
  granted: boolean;
  value: T | null;
  error?: string;
}

// ─── General Permission Request ───

/**
 * Request a specific permission string via puter.perms.request().
 * Returns the granted value or null if denied.
 */
export async function requestPermission(permString: string): Promise<PermsResult> {
  if (isPermsAvailable()) {
    try {
      const puter = getPuter();
      const result = await puter.perms.request(permString);
      if (result === null || result === undefined) {
        return { granted: false, value: null };
      }
      return { granted: true, value: String(result) };
    } catch (err: any) {
      return { granted: false, value: null, error: err?.message || String(err) };
    }
  }
  return { granted: false, value: null, error: 'puter.perms is not available in this environment.' };
}

// ─── Built-in Permission Helpers ───

type PermRequestFunction = () => Promise<PermsResult>;

function makePermHandler(permFn: (puter: any) => Promise<any>): PermRequestFunction {
  return async () => {
    if (isPermsAvailable()) {
      try {
        const puter = getPuter();
        const result = await permFn(puter);
        return { granted: result !== null && result !== undefined, value: result ?? null };
      } catch (err: any) {
        return { granted: false, value: null, error: err?.message || String(err) };
      }
    }
    return { granted: false, value: null, error: 'puter.perms is not available in this environment.' };
  };
}

/** Request access to the user's email address. */
export const requestEmail: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestEmail(),
);

// ─── Desktop Folder ───
export const requestReadDesktop: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestReadDesktop(),
);
export const requestWriteDesktop: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestWriteDesktop(),
);

// ─── Documents Folder ───
export const requestReadDocuments: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestReadDocuments(),
);
export const requestWriteDocuments: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestWriteDocuments(),
);

// ─── Pictures Folder ───
export const requestReadPictures: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestReadPictures(),
);
export const requestWritePictures: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestWritePictures(),
);

// ─── Videos Folder ───
export const requestReadVideos: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestReadVideos(),
);
export const requestWriteVideos: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestWriteVideos(),
);

// ─── Apps ───
export const requestReadApps: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestReadApps(),
);
export const requestManageApps: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestManageApps(),
);

// ─── Subdomains ───
export const requestReadSubdomains: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestReadSubdomains(),
);
export const requestManageSubdomains: PermRequestFunction = makePermHandler(
  (puter) => puter.perms.requestManageSubdomains(),
);
