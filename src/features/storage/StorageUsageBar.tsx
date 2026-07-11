/**
 * StorageUsageBar.tsx — Puter FS Storage Usage Indicator
 *
 * Displays a compact progress bar showing used vs total cloud storage.
 * Fetches data via puter.fs.getUsage() on mount and polls periodically.
 */

import { useState, useEffect, useCallback } from 'react';
import { getPuter } from '@/services/puter';
import { getUid } from '@/services/authService';

interface StorageUsage {
  used: number;
  total: number;
  usedLabel: string;
  totalLabel: string;
  percent: number;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const val = bytes / Math.pow(1024, i);
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function StorageUsageBar() {
  const uid = getUid();
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const fetchUsage = useCallback(async () => {
    if (!uid) {
      setUsage(null);
      return;
    }
    setLoading(true);
    setError(false);
    try {
      const puter = getPuter();
      if (typeof puter.fs.getUsage !== 'function') {
        setUsage(null);
        setLoading(false);
        return;
      }
      const result = await puter.fs.getUsage();
      const used = result?.used ?? 0;
      const total = result?.total ?? 0;
      setUsage({
        used,
        total,
        usedLabel: formatBytes(used),
        totalLabel: formatBytes(total),
        percent: total > 0 ? Math.min(100, (used / total) * 100) : 0,
      });
    } catch {
      setError(true);
      setUsage(null);
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    fetchUsage();
    // Poll every 60 seconds
    const interval = setInterval(fetchUsage, 60_000);
    return () => clearInterval(interval);
  }, [fetchUsage]);

  // Listen for file operations that might change usage
  useEffect(() => {
    const handler = () => {
      // Debounce: wait 2s after the last file operation before refetching
      clearTimeout((window as any).__usageDebounce);
      (window as any).__usageDebounce = setTimeout(fetchUsage, 2000);
    };
    window.addEventListener('retrai-file-changed', handler);
    return () => window.removeEventListener('retrai-file-changed', handler);
  }, [fetchUsage]);

  if (!uid || (!loading && !usage)) return null;

  const barColor = usage
    ? usage.percent > 90
      ? 'bg-red-500'
      : usage.percent > 70
        ? 'bg-amber-500'
        : 'bg-emerald-500'
    : 'bg-accent/50';

  return (
    <div className="group relative">
      <button
        onClick={fetchUsage}
        className="flex items-center gap-2 px-2 py-1 rounded-[6px] text-[10px] text-text3 hover:bg-bg-3 hover:text-text transition-colors"
        title={usage ? `${usage.usedLabel} used of ${usage.totalLabel}` : 'Click to load storage usage'}
      >
        {/* Icon */}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
        </svg>

        {/* Progress bar */}
        <div className="w-16 h-2 rounded-full bg-bg-3 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ease-out ${barColor} ${loading ? 'animate-pulse' : ''}`}
            style={{ width: `${usage?.percent || 0}%` }}
          />
        </div>

        {/* Label */}
        {usage && (
          <span className="tabular-nums font-mono">
            {usage.usedLabel}
          </span>
        )}
      </button>

      {/* Tooltip */}
      {usage && (
        <div className="absolute top-full mt-1 right-0 w-48 px-3 py-2 rounded-[8px] bg-bg-3 border border-border2 text-[10px] text-text2 leading-relaxed shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
          <div className="font-semibold mb-1">Cloud Storage</div>
          <div className="flex items-center justify-between">
            <span>Used</span>
            <span className="font-mono">{usage.usedLabel}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Total</span>
            <span className="font-mono">{usage.totalLabel}</span>
          </div>
          <div className="mt-1.5 w-full h-1.5 rounded-full bg-bg-4 overflow-hidden">
            <div className={`h-full rounded-full ${barColor}`} style={{ width: `${usage.percent}%` }} />
          </div>
          <div className="flex items-center justify-between mt-1 text-[9px] text-text3">
            <span>{usage.percent.toFixed(0)}% used</span>
            <span>{formatBytes(usage.total - usage.used)} free</span>
          </div>
        </div>
      )}
    </div>
  );
}
