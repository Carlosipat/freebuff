import { useState, useEffect, useRef, useCallback } from 'react';
import { getUid } from '@/services/authService';
import {
  fetchPuterUsage,
  formatBytes,
  formatCost,
  formatCountdown,
  getNextResetUtc,
  type PuterUsageData,
} from '@/services/puterUsageService';

// ─── Helpers ───

function getBarColor(pct: number): string {
  if (pct >= 90) return 'bg-[#ef4444]';
  if (pct >= 50) return 'bg-[#f97316]';
  return 'bg-[#22c55e]';
}

// ─── Component ───

export function PuterResourceBar() {
  const uid = getUid();
  const isGuest = !uid || uid === 'guest';

  const [data, setData] = useState<PuterUsageData | null>(null);
  const [collapsed, setCollapsed] = useState(true);
  const [msToReset, setMsToReset] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fetchDone = useRef(false);
  const syncingRef = useRef(false);

  // Fetch data once on mount
  useEffect(() => {
    if (isGuest || fetchDone.current) return;
    fetchDone.current = true;
    fetchPuterUsage(uid).then(setData);
  }, [uid]);

  // Live countdown ticker
  useEffect(() => {
    if (!data) return;
    setMsToReset(getNextResetUtc().getTime() - Date.now());
    intervalRef.current = setInterval(() => {
      setMsToReset(prev => Math.max(0, prev - 1000));
    }, 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [data]);

  // Auto-refresh every 30s
  useEffect(() => {
    if (isGuest) return;
    const timer = setInterval(() => {
      fetchPuterUsage(uid).then(setData);
    }, 30000);
    return () => clearInterval(timer);
  }, [uid]);

  // Refresh handler
  const handleRefresh = useCallback(() => {
    if (isGuest) return;
    fetchPuterUsage(uid, { forceRefresh: true }).then(setData);
  }, [uid]);

  // Sync with settings page resource updates
  useEffect(() => {
    if (isGuest) return;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.source === 'sidebar') return;
      if (syncingRef.current) return;
      syncingRef.current = true;
      fetchPuterUsage(uid).then((d) => {
        setData(d);
        syncingRef.current = false;
      }).catch(() => { syncingRef.current = false; });
    };
    window.addEventListener('retrai-puter-resources-updated', handler);
    return () => window.removeEventListener('retrai-puter-resources-updated', handler);
  }, [uid, isGuest]);

  if (isGuest || !data) return null;

  const storagePct = data.storageTotal > 0
    ? Math.min(100, Math.round((data.storageUsed / data.storageTotal) * 100))
    : 0;
  const creditPct = data.creditsTotal > 0
    ? Math.min(100, Math.round((data.creditsUsed / data.creditsTotal) * 100))
    : 0;

  const countdownText = data.hasApiData ? formatCountdown(msToReset) : '-';

  return (
    <div className="px-5 pb-1 max-sm:px-3 max-sm:pb-0.5">
      <div className="rounded-[10px] border border-border bg-bg-2/60 backdrop-blur-sm overflow-hidden transition-all duration-200">
        {/* Toggle header */}
        <button
          className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] text-text3 hover:text-text2 transition-colors group"
          onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? 'Show Puter resources' : 'Hide Puter resources'}
        >
          <div className="flex items-center gap-1.5">
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              className="text-accent/70"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
            </svg>
            <span className="font-medium">Puter Resources</span>
            <span className="text-[10px] text-text3/60 font-mono ml-1">
              {formatBytes(data.storageUsed)} · {formatCost(data.creditsUsed)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {/* Refresh button */}
            <span
              className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded hover:bg-bg-3 cursor-pointer"
              onClick={(e) => { e.stopPropagation(); handleRefresh(); }}
              title="Refresh"
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182" />
              </svg>
            </span>
            {/* Collapse icon */}
            <svg
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              className={`transition-transform duration-200 ${collapsed ? '' : 'rotate-180'}`}
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </div>
        </button>

        {/* Expanded content */}
        {!collapsed && (
          <div className="px-3 pb-3 pt-0.5 space-y-2.5 animate-slide-down">
            {/* Storage bar */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-medium text-text3 flex items-center gap-1">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                    <path d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
                  </svg>
                  Storage
                </span>
                <span className="text-[10px] text-text3/70 tabular-nums">
                  {formatBytes(data.storageUsed)} / {formatBytes(data.storageTotal)}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-bg-3 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-[1.2s] ease-out ${getBarColor(storagePct)}`}
                  style={{ width: `${storagePct}%` }}
                />
              </div>
            </div>

            {/* Credits bar */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-medium text-text3 flex items-center gap-1">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 0 0-2.25-2.25H15a3 3 0 1 1-6 0H5.25A2.25 2.25 0 0 0 3 12m18 0v6a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 18v-6m18 0V9M3 12V9m18 0a2.25 2.25 0 0 0-2.25-2.25H5.25A2.25 2.25 0 0 0 3 9m18 0V6a2.25 2.25 0 0 0-2.25-2.25H5.25A2.25 2.25 0 0 0 3 6v3" />
                  </svg>
                  Resources
                </span>
                <span className="text-[10px] text-text3/70 tabular-nums">
                  {formatCost(data.creditsUsed)} / {formatCost(data.creditsTotal)}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-bg-3 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-[1.2s] ease-out ${getBarColor(creditPct)}`}
                  style={{ width: `${creditPct}%` }}
                />
              </div>
            </div>

            {/* Footer: percentage + countdown + data source badge */}
            <div className="flex items-center justify-between pt-0.5 border-t border-border/30">
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-semibold tabular-nums ${getBarColor(storagePct).replace('bg-', 'text-')}`}>
                  {storagePct}% storage
                </span>
                <span className="text-text3/30">·</span>
                <span className={`text-[10px] font-semibold tabular-nums ${getBarColor(creditPct).replace('bg-', 'text-')}`}>
                  {creditPct}% credits
                </span>
              </div>
              <div className="flex items-center gap-2">
                {/* Countdown */}
                {data.hasApiData && (
                  <span className="text-[9px] font-mono text-text3/60">
                    resets {countdownText}
                  </span>
                )}
                {/* Source badge */}
                <span className={`text-[9px] px-1 py-0.5 rounded-[3px] font-medium ${
                  data.hasApiData
                    ? 'bg-[#22c55e]/10 text-[#22c55e]'
                    : 'bg-[#f97316]/10 text-[#f97316]'
                }`}>
                  {data.hasApiData ? 'Live' : 'Est.'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
