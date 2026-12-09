import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useApp } from '@/context/AppContext';
import { QuotaCountdown } from '@/components/chat/QuotaCountdown';
import { getUid } from '@/services/authService';
import {
  fetchPuterUsage,
  trackUsageCost,
  calculateUserStorageUsed,
  saveUsageToKv,
  getBaseUsageData,
  formatBytes,
  formatCost,
  microcentsToCents,
  type PuterUsageData,
  type ConversationCost,
} from '@/services/puterUsageService';

// ─── Types ───

type SortKey = 'resource' | 'units' | 'cost';
type SortDir = 'asc' | 'desc';

// ─── Helpers ───

function formatTime(ts: Date): string {
  return ts.toLocaleTimeString('en-US', {
    hour12: true,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getBarColor(pct: number): string {
  if (pct >= 90) return 'bg-[#ef4444]'; // red
  if (pct >= 50) return 'bg-[#f97316]'; // orange
  return 'bg-[#22c55e]'; // green
}

function getBarTrackColor(pct: number): string {
  if (pct >= 90) return 'bg-[rgba(239,68,68,0.12)]';
  if (pct >= 50) return 'bg-[rgba(249,115,22,0.12)]';
  return 'bg-[rgba(34,197,94,0.12)]';
}

function sortDetails(details: { resource: string; units: number; cost: number }[], key: SortKey, dir: SortDir) {
  return [...details].sort((a, b) => {
    let cmp: number;
    if (key === 'resource') {
      cmp = a.resource.localeCompare(b.resource);
    } else if (key === 'units') {
      cmp = a.units - b.units;
    } else {
      cmp = a.cost - b.cost;
    }
    return dir === 'asc' ? cmp : -cmp;
  });
}

// ─── Component ───

export function PuterResources() {
  const { state } = useApp();
  const uid = getUid();
  const isGuest = !uid || uid === 'guest';

  const [usageData, setUsageData] = useState<PuterUsageData | null>(
    isGuest ? getBaseUsageData(uid) : null
  );
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isInitialScanning, setIsInitialScanning] = useState(!isGuest);
  const [barAnimated, setBarAnimated] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('cost');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const syncingRef = useRef(false);

  // ─── Memoized sorted details (must be before any early return for hooks ordering) ───

  const details = useMemo(
    () => sortDetails(usageData?.details ?? [], sortKey, sortDir),
    [usageData?.details, sortKey, sortDir]
  );

  const [expandedModel, setExpandedModel] = useState<string | null>(null);
  const initialLoadDone = useRef(false);

  // ─── Fetch data ───

  const fetchUsage = useCallback(async () => {
    if (isGuest) return;
    setIsRefreshing(true);
    // Signal the initial scanning state before the first fetch
    if (!initialLoadDone.current) {
      setIsInitialScanning(true);
    }
    try {
      // Force a real FS scan on the very first load so data is live from the start
      const data = await fetchPuterUsage(uid, {
        forceRefresh: !initialLoadDone.current,
      });
      initialLoadDone.current = true;
      setUsageData(data);
      setLastUpdated(new Date());
      window.dispatchEvent(new CustomEvent('retrai-puter-resources-updated', { detail: { source: 'settings' } }));
    } finally {
      setIsInitialScanning(false);
      setIsRefreshing(false);
    }
  }, [uid]);

  // ─── Full storage scan (takes longer but gives accurate data) ───

  const runFullScan = useCallback(async () => {
    if (isGuest) return;
    setIsScanning(true);
    try {
      const realBytes = await calculateUserStorageUsed(uid);
      setUsageData(prev => {
        if (!prev) return prev;
        return { ...prev, storageUsed: realBytes, lastScanAt: Date.now() };
      });
      setLastUpdated(new Date());
      // Persist the scanned result to KV so it's saved across sessions
      if (usageData) {
        saveUsageToKv(uid, { ...usageData, storageUsed: realBytes, lastScanAt: Date.now() });
      }
      window.dispatchEvent(new CustomEvent('retrai-puter-resources-updated', { detail: { source: 'settings' } }));
    } finally {
      setIsScanning(false);
    }
  }, [uid, isGuest, usageData]);

  // ─── Auto-refresh every 30s ───

  useEffect(() => {
    fetchUsage();

    refreshTimerRef.current = setInterval(fetchUsage, 30000);
    return () => clearInterval(refreshTimerRef.current);
  }, [fetchUsage]);

  // ─── Sync with sidebar indicator updates ───
  useEffect(() => {
    if (isGuest) return;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.source === 'settings') return;
      if (syncingRef.current) return;
      syncingRef.current = true;
      fetchUsage().finally(() => { syncingRef.current = false; });
    };
    window.addEventListener('retrai-puter-resources-updated', handler);
    return () => window.removeEventListener('retrai-puter-resources-updated', handler);
  }, [fetchUsage, isGuest]);

  // ─── Animate bars when component mounts ───

  useEffect(() => {
    const timer = setTimeout(() => setBarAnimated(true), 200);
    return () => clearTimeout(timer);
  }, []);

  // ─── Sort toggle ───

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const SortIcon = ({ column }: { column: SortKey }) => {
    if (sortKey !== column) return <span className="text-text3/30 ml-1">↕</span>;
    return <span className="text-accent ml-1">{sortDir === 'asc' ? '↑' : '↓'}</span>;
  };

  // ─── Loading / Scanning state (early return — hooks before this are always called) ───

  if (!usageData) {
    return (
      <div className="animate-slide-down px-4 py-6 text-center text-[12px] text-text3">
        {isInitialScanning ? (
          <>
            {/* Scanning animation: spinning storage icon */}
            <div className="flex items-center justify-center gap-2.5 mb-3">
              <svg
                className="animate-spin text-accent"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125"
                />
              </svg>
              <span className="text-[13px] font-medium text-text2">Scanning storage…</span>
            </div>
            {/* Indeterminate progress bar */}
            <div className="w-48 h-1.5 mx-auto rounded-full bg-bg-3 overflow-hidden">
              <div className="h-full rounded-full bg-accent animate-pulse" style={{ width: '55%' }} />
            </div>
            <p className="mt-2.5 text-[11px] text-text3/70">
              Calculating storage used by your Puter account
            </p>
          </>
        ) : (
          <>
            <div className="flex items-center justify-center gap-1.5 mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" />
              <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.2s' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.4s' }} />
            </div>
            Loading usage data…
          </>
        )}
      </div>
    );
  }

  const storagePct = usageData.storageTotal > 0
    ? Math.min(100, Math.round((usageData.storageUsed / usageData.storageTotal) * 100))
    : 0;
  const creditPct = usageData.creditsTotal > 0
    ? Math.min(100, Math.round((usageData.creditsUsed / usageData.creditsTotal) * 100))
    : 0;
  const sortedTotalCost = details.reduce((sum, d) => sum + d.cost, 0);

  return (
    <div className="animate-slide-down">
      {/* ── Account Identity Banner ── */}
      {usageData.puterAccountName && usageData.identityVerified && (
        <div className="px-4 py-2.5 border-b border-border bg-bg-3/20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="text-[#22c55e]">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
            </svg>
            <span className="text-[11px] text-text2">
              <span className="text-text3/60">Account: </span>
              {usageData.puterAccountName}
            </span>
          </div>
          {usageData.identityVerified && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#22c55e]/10 text-[10px] text-[#22c55e] font-medium">
              <svg width="8" height="8" viewBox="0 0 24 24" fill="currentColor">
                <path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
              </svg>
              Verified
            </span>
          )}
        </div>
      )}
      {/* Identity mismatch warning banner */}
      {usageData.hasApiData && !usageData.identityVerified && (
        <div className="px-4 py-2.5 border-b border-border bg-[#f97316]/10 flex items-center gap-2">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="text-[#f97316]">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
          </svg>
          <span className="text-[11px] text-text2">
            Resource data may belong to a different account. <span className="text-text3/70">Sign out and sign in again to refresh.</span>
          </span>
        </div>
      )}
      {/* ── Guest Notice ── */}
      {isGuest && (
        <div className="px-4 py-3 border-b border-border bg-accent-bg/30">
          <p className="text-[12px] text-text2">
            Sign in to see your real Puter storage usage and model costs.
          </p>
        </div>
      )}

      {/* ── Storage Bar ── */}
      <div className="px-4 py-4 border-b border-border">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[13px] font-medium flex items-center gap-1.5">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
            </svg>
            Storage
            {usageData.lastScanAt > 0 && (
              <span className="text-[10px] text-text3/60 font-normal font-mono ml-1">· scanned</span>
            )}
          </span>
          <span className="text-[12px] text-text3 tabular-nums">
            {formatBytes(usageData.storageUsed)} used of {formatBytes(usageData.storageTotal)}
          </span>
        </div>
        <div className={`w-full h-2 rounded-full ${getBarTrackColor(storagePct)} overflow-hidden`}>
          <div
            className={`h-full rounded-full transition-all duration-[1.2s] ease-out ${getBarColor(storagePct)}`}
            style={{ width: barAnimated ? `${storagePct}%` : '0%' }}
          />
        </div>
        <div className="flex items-center justify-between mt-1.5">
          <span className={`text-[11px] font-medium tabular-nums ${
            storagePct >= 90 ? 'text-[#ef4444]' : storagePct >= 50 ? 'text-[#f97316]' : 'text-[#22c55e]'
          }`}>
            {storagePct}%
          </span>
          <button
            className={`text-[10px] flex items-center gap-1 transition-colors ${
              isScanning ? 'text-accent cursor-default' : 'text-text3 hover:text-text2'
            }`}
            onClick={runFullScan}
            disabled={isScanning || isGuest}
            title="Scan all files for accurate storage count"
          >
            {isScanning ? (
              <>
                <svg className="animate-spin" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
                </svg>
                Scanning…
              </>
            ) : (
              <>
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                </svg>
                Scan files
              </>
            )}
          </button>
        </div>
      </div>

      {/* ── Resources / Credits Bar ── */}
      <div className="px-4 py-4 border-b border-border">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[13px] font-medium flex items-center gap-1.5">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 0 0-2.25-2.25H15a3 3 0 1 1-6 0H5.25A2.25 2.25 0 0 0 3 12m18 0v6a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 18v-6m18 0V9M3 12V9m18 0a2.25 2.25 0 0 0-2.25-2.25H5.25A2.25 2.25 0 0 0 3 9m18 0V6a2.25 2.25 0 0 0-2.25-2.25H5.25A2.25 2.25 0 0 0 3 6v3" />
            </svg>
            Resources
            {/* Sync badge */}
            {usageData.identityVerified ? (
              <span className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#22c55e]/10 text-[10px] text-[#22c55e] font-medium">
                <svg width="8" height="8" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                </svg>
                Verified
              </span>
            ) : usageData.hasApiData ? (
              <span className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#f97316]/10 text-[10px] text-[#f97316] font-medium">
                <svg width="8" height="8" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                </svg>
                Cached
              </span>
            ) : (
              <span className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#f97316]/10 text-[10px] text-[#f97316] font-medium">
                <svg width="8" height="8" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                </svg>
                Estimated
              </span>
            )}
          </span>
          <span className="text-[12px] text-text3 tabular-nums">
            {formatCost(usageData.creditsUsed)} used of {formatCost(usageData.creditsTotal)}
          </span>
        </div>
        {/* Credit usage bar */}
        <div className={`w-full h-2 rounded-full ${getBarTrackColor(creditPct)} overflow-hidden`}>
          <div
            className={`h-full rounded-full transition-all duration-[1.2s] ease-out ${getBarColor(creditPct)}`}
            style={{ width: barAnimated ? `${creditPct}%` : '0%' }}
          />
        </div>
        <div className="flex items-center justify-between mt-1.5">
          <span className={`text-[11px] font-medium tabular-nums ${
            creditPct >= 90 ? 'text-[#ef4444]' : creditPct >= 50 ? 'text-[#f97316]' : 'text-[#22c55e]'
          }`}>
            {creditPct}%
          </span>
          <div className="flex items-center gap-3">
            {usageData.hasApiData ? (
              <span className="text-[10px] text-text3/70">Puter API allowance</span>
            ) : (
              <span className="text-[10px] text-text3">Free tier (estimated)</span>
            )}
          </div>
        </div>

        {/* Shared quota countdown (from AppContext — same data as input bar) */}
        {state.quotaCountdown?.hasApiData && (
          <div className="mt-2.5 pt-2.5 border-t border-border/30">
            <div className="px-2">
              <QuotaCountdown
                hasApiData={state.quotaCountdown.hasApiData}
                creditsUsed={state.quotaCountdown.creditsUsed}
                creditsTotal={state.quotaCountdown.creditsTotal}
                initialMsUntilReset={state.quotaCountdown.msUntilReset}
              />
            </div>
          </div>
        )}

        {/* Puter API resource breakdown (shown when available) */}
        {usageData.apiUsageBreakdown && Object.keys(usageData.apiUsageBreakdown).length > 0 && (
          <div className="mt-3 pt-3 border-t border-border/30">
            <div className="text-[10px] font-medium text-text3/70 uppercase tracking-[0.05em] mb-1.5">Puter API Resource Usage</div>
            <div className="grid grid-cols-1 gap-1">
              {Object.entries(usageData.apiUsageBreakdown!).sort(([,a], [,b]) => b.cost - a.cost).slice(0, 8).map(([api, data]) => (
                <div key={api} className="flex items-center justify-between px-2 py-1 rounded-[4px] bg-bg-3/30">
                  <span className="text-[10px] text-text3 font-mono truncate max-w-[150px]">{api}</span>
                  <span className="text-[10px] text-text2 tabular-nums">
                    {microcentsToCents(data.cost) > 0 ? '$' + microcentsToCents(data.cost).toFixed(4) : `${data.count.toLocaleString()} calls`}
                  </span>
                </div>
              ))}
              {Object.keys(usageData.apiUsageBreakdown!).length > 8 && (
                <div className="text-[9px] text-text3/50 text-center pt-1">
                  +{Object.keys(usageData.apiUsageBreakdown!).length - 8} more APIs
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Usage Details Table ── */}
      <div className="px-4 py-3">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[12px] font-bold text-text3 uppercase tracking-[0.07em]">Usage Details</span>
          <div className="flex items-center gap-2">
            {/* Refresh button */}
            <button
              className={`p-1.5 rounded-[6px] text-text3 hover:text-text2 hover:bg-bg-3 transition-all ${isRefreshing ? 'animate-spin' : ''}`}
              onClick={fetchUsage}
              title="Refresh usage data"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182" />
              </svg>
            </button>
            {/* Last updated */}
            <span className="text-[10px] text-text3">
              Last updated: {formatTime(lastUpdated)}
            </span>
          </div>
        </div>

        {details.length === 0 ? (
          <div className="text-center py-8 text-[12px] text-text3">
            <p className="mb-1">No usage data yet.</p>
            <p className="text-[11px] text-text3/70">
              Usage will appear here as you chat with models.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="border-b border-border">
                  <th className="w-6" />{/* */}
                  <th
                    className="text-left py-2 pr-3 text-text3 font-medium cursor-pointer hover:text-text select-none transition-colors"
                    onClick={() => handleSort('resource')}
                  >
                    Resource <SortIcon column="resource" />
                  </th>{/* */}
                  <th
                    className="text-right py-2 px-3 text-text3 font-medium cursor-pointer hover:text-text select-none transition-colors tabular-nums"
                    onClick={() => handleSort('units')}
                  >
                    Units <SortIcon column="units" />
                  </th>{/* */}
                  <th
                    className="text-right py-2 pl-3 text-text3 font-medium cursor-pointer hover:text-text select-none transition-colors tabular-nums"
                    onClick={() => handleSort('cost')}
                  >
                    Cost <SortIcon column="cost" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {details.map((row, i) => {
                  const isExpanded = expandedModel === row.resource;
                  // Find conversations using this model
                  const convs = (usageData.conversationCosts ?? [])
                    .filter(c => c.model === row.resource)
                    .reduce<Map<string, { title: string; units: number; cost: number; count: number }>>((acc, c) => {
                      const existing = acc.get(c.sessionId);
                      if (existing) {
                        existing.units += c.units;
                        existing.cost += c.cost;
                        existing.count += 1;
                      } else {
                        acc.set(c.sessionId, { title: c.title, units: c.units, cost: c.cost, count: 1 });
                      }
                      return acc;
                    }, new Map());
                  const convList = Array.from(convs.entries()).sort((a, b) => b[1].cost - a[1].cost);

                  return (
                    <React.Fragment key={row.resource}>
                      <tr
                        className={`border-b border-border/50 hover:bg-bg-3/30 transition-colors cursor-pointer ${
                          isExpanded ? 'bg-bg-3/20' : ''
                        }`}
                        style={{ animationDelay: `${i * 30}ms` }}
                        onClick={() => setExpandedModel(isExpanded ? null : row.resource)}
                      >{/* */}
                        <td className="py-2 pr-1 text-text3">
                          <svg
                            width="10"
                            height="10"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2}
                            className={`transition-transform duration-200 ${
                              isExpanded ? 'rotate-90' : ''
                            }`}
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                          </svg>
                        </td>{/* */}
                        <td className="py-2 pr-3 text-text font-mono text-[11px] truncate max-w-[260px]">
                          {row.resource}
                          {convList.length > 0 && (
                            <span className="ml-1.5 text-[10px] text-text3/50">({convList.length})</span>
                          )}
                        </td>{/* */}
                        <td className="py-2 px-3 text-right text-text2 tabular-nums">
                          {row.units.toLocaleString()}
                        </td>{/* */}
                        <td className="py-2 pl-3 text-right text-text2 tabular-nums">
                          {formatCost(row.cost)}
                        </td>
                      </tr>
                      {/* Expanded per-conversation breakdown */}
                      {isExpanded && convList.length > 0 && (
                        <tr>{/* */}
                          <td colSpan={4} className="p-0">
                            <div className="bg-bg-3/20 border-b border-border/50 animate-slide-down">
                              <table className="w-full text-[11px]">
                                <thead>
                                  <tr className="border-b border-border/30">
                                    <th className="text-left py-1.5 pl-8 pr-2 text-text3/60 font-medium">Conversation</th>{/* */}
                                    <th className="text-right py-1.5 px-2 text-text3/60 font-medium tabular-nums">Messages</th>{/* */}
                                    <th className="text-right py-1.5 pr-4 pl-2 text-text3/60 font-medium tabular-nums">Cost</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {convList.map(([sessionId, conv]) => (
                                    <tr
                                      key={sessionId}
                                      className="border-b border-border/20 hover:bg-bg-3/20 transition-colors"
                                    >
                                      <td className="py-1.5 pl-8 pr-2 text-text2 truncate max-w-[200px]">
                                        <span className="text-[11px]">{conv.title}</span>
                                      </td>{/* */}
                                      <td className="py-1.5 px-2 text-right text-text3 tabular-nums">
                                        {conv.count}
                                      </td>{/* */}
                                      <td className="py-1.5 pr-4 pl-2 text-right text-text3 tabular-nums">
                                        {formatCost(conv.cost)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                      {isExpanded && convList.length === 0 && (
                        <tr>{/* */}
                          <td colSpan={4} className="p-0">
                            <div className="bg-bg-3/20 border-b border-border/50 py-3 text-center text-[11px] text-text3/50 animate-slide-down">
                              No conversation data tracked yet for this model.
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border">
                  <td className="py-2.5 pr-3 text-text font-semibold">Total</td>{/* */}
                  <td className="py-2.5 px-3 text-right text-text font-semibold tabular-nums">
                    {details.reduce((sum, d) => sum + d.units, 0).toLocaleString()}
                  </td>{/* */}
                  <td className="py-2.5 pl-3 text-right text-text font-semibold tabular-nums">
                    {formatCost(sortedTotalCost)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
