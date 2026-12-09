import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useApp } from '@/context/AppContext';
import { getUid } from '@/services/authService';
import { useSyncExternalStore } from 'react';
import { subscribeUsage, getUsageState, refreshUsage, formatDollars } from '@/services/usageStore';
import { calculateUserStorageUsed, formatBytes } from '@/services/storageUsageService';

export function PuterResources() {
  const { state } = useApp();
  const uid = getUid();
  const isGuest = !uid || uid === 'guest';
  const usageState = useSyncExternalStore(subscribeUsage, getUsageState, getUsageState);

  const [storageUsed, setStorageUsed] = useState(0);
  const [storageTotal] = useState(25 * 1024 * 1024);
  const [isScanning, setIsScanning] = useState(false);
  const [lastScanAt, setLastScanAt] = useState(0);

  const runFullScan = useCallback(async () => {
    if (isGuest) return;
    setIsScanning(true);
    try {
      const realBytes = await calculateUserStorageUsed(uid);
      setStorageUsed(realBytes);
      setLastScanAt(Date.now());
    } finally {
      setIsScanning(false);
    }
  }, [uid, isGuest]);

  useEffect(() => {
    if (isGuest) return;
    runFullScan();
  }, [isGuest, runFullScan]);

  useEffect(() => {
    if (isGuest) return;
    refreshUsage();
  }, [isGuest]);

  const storagePct = storageTotal > 0 ? Math.min(100, Math.round((storageUsed / storageTotal) * 100)) : 0;
  const creditPct = usageState.allowance > 0 ? Math.min(100, Math.round((usageState.remaining / usageState.allowance) * 100)) : 0;

  if (isGuest) {
    return (
      <div className="animate-slide-down px-4 py-3 border-b border-border bg-accent-bg/30">
        <p className="text-[12px] text-text2">Sign in to see your real Puter storage usage and model costs.</p>
      </div>
    );
  }

  return (
    <div className="animate-slide-down">
      {/* Live Resources */}
      <div className="px-4 py-4 border-b border-border">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[13px] font-medium">Resources (live)</span>
          <span className="text-[12px] text-text3 tabular-nums">
            {formatDollars(usageState.remaining)} / {formatDollars(usageState.allowance)}
          </span>
        </div>
        <div className="w-full h-2 rounded-full bg-bg-3 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-[1.2s] ease-out ${creditPct < 5 ? 'bg-[#ef4444]' : creditPct < 20 ? 'bg-[#f97316]' : 'bg-[#22c55e]'}`}
            style={{ width: `${creditPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between mt-1.5">
          <span className={`text-[11px] font-medium tabular-nums ${creditPct < 5 ? 'text-[#ef4444]' : creditPct < 20 ? 'text-[#f97316]' : 'text-[#22c55e]'}`}>
            {creditPct}% remaining
          </span>
          <button className="text-[10px] px-2 py-1 rounded-[6px] bg-bg-3 text-text2 hover:bg-bg-4 transition-colors" onClick={() => refreshUsage(true)}>
            Refresh
          </button>
        </div>
        {usageState.lastUpdated && (
          <div className="text-[10px] text-text3 mt-1">Last updated: {new Date(usageState.lastUpdated).toLocaleTimeString()}</div>
        )}
        {usageState.status === 'error' && (
          <div className="text-[10px] text-[#ef4444] mt-1">Couldn't refresh · <button className="underline" onClick={() => refreshUsage(true)}>Retry</button></div>
        )}
        {usageState.perApi && Object.keys(usageState.perApi).length > 0 && (
          <div className="mt-3 space-y-1">
            <div className="text-[10px] font-medium text-text3/70 uppercase tracking-[0.05em]">Per-API (updated up to a minute ago)</div>
            {Object.entries(usageState.perApi)
              .sort(([, a], [, b]) => b.cost - a.cost)
              .slice(0, 10)
              .map(([api, d]) => (
                <div key={api} className="flex items-center justify-between px-2 py-1 rounded-[4px] bg-bg-3/30">
                  <span className="text-[10px] text-text3 font-mono truncate max-w-[150px]">{api}</span>
                  <span className="text-[10px] text-text2 tabular-nums">{formatDollars(d.cost)} · {d.count} calls</span>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Storage */}
      <div className="px-4 py-4 border-b border-border">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[13px] font-medium">Storage</span>
          <span className="text-[12px] text-text3 tabular-nums">{formatBytes(storageUsed)} / {formatBytes(storageTotal)}</span>
        </div>
        <div className="w-full h-2 rounded-full bg-bg-3 overflow-hidden">
          <div className={`h-full rounded-full transition-all duration-[1.2s] ease-out ${storagePct >= 90 ? 'bg-[#ef4444]' : storagePct >= 50 ? 'bg-[#f97316]' : 'bg-[#22c55e]'}`} style={{ width: `${storagePct}%` }} />
        </div>
        <div className="flex items-center justify-between mt-1.5">
          <span className={`text-[11px] font-medium tabular-nums ${storagePct >= 90 ? 'text-[#ef4444]' : storagePct >= 50 ? 'text-[#f97316]' : 'text-[#22c55e]'}`}>{storagePct}%</span>
          <button className={`text-[10px] flex items-center gap-1 transition-colors ${isScanning ? 'text-accent cursor-default' : 'text-text3 hover:text-text2'}`} onClick={runFullScan} disabled={isScanning} title="Scan all files">
            {isScanning ? 'Scanning…' : 'Scan files'}
          </button>
        </div>
      </div>
    </div>
  );
}
