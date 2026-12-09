import * as storageService from './storageService';
import { APP_STORAGE_ROOT } from './puter';

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return (bytes / Math.pow(k, i)).toFixed(2) + ' ' + sizes[i];
}

export async function calculateUserStorageUsed(uid: string): Promise<number> {
  if (!uid || uid === 'guest') return 0;
  let totalBytes = 0;
  const scanned = new Set<string>();
  async function walk(dirPath: string): Promise<void> {
    if (scanned.has(dirPath)) return;
    scanned.add(dirPath);
    try {
      const entries = await storageService.fsReaddir(dirPath);
      if (!Array.isArray(entries)) return;
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;
        const isDir = entry.isDirectory === true || entry.isDir === true;
        const isFile = entry.isFile === true || (!isDir && entry.size !== undefined);
        if (isDir && entry.name) {
          const subPath = dirPath.endsWith('/') ? dirPath + entry.name : dirPath + '/' + entry.name;
          await walk(subPath);
        } else if (isFile && typeof entry.size === 'number') {
          totalBytes += entry.size;
        }
      }
    } catch { /* skip */ }
  }
  await walk(`users/${uid}`);
  await walk(APP_STORAGE_ROOT);
  return totalBytes;
}
