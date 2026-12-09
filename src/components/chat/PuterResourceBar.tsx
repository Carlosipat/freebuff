import { useState, useEffect, useCallback } from 'react';
import { useSyncExternalStore } from 'react';
import { getUid } from '@/services/authService';
import { subscribeUsage, getUsageState, refreshUsage, formatDollars } from '@/services/usageStore';

function getBarColor(pct: number): string {
  // remaining percent: normal, orange under 20%, red under 5%
  if (pct < 5) return 'bg-[#ef4444]';
  if (pct < 20) return 'bg-[#f97316]';
  return 'bg-[#22c55e]';
}

export function PuterResourceBar() {
  const uid = getUid();
  const isGuest = !uid || uid === 'guest';
  const state = useSyncExternalStore(subscribeUsage, getUsageState, getUsageState);
  const [collapsed, setCollapsed] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Refresh on mount
  useEffect(() => {
    if (isGuest) return;
    refreshUsage();
  }, [isGuest]);

  const handleRefresh = useCallback(async () => {
    if (isGuest) return;
    setRefreshing(true);
    await refreshUsage(true);
    setRefreshing(false);
  }, [isGuest]);

  if (isGuest) {
    return (
      <div className="px-5 pb-1 max-sm:px-3 max-sm:pb-0.5">
        <div className="rounded-[10px] border border-border bg-bg-2/60 px-3 py-2 text-[11px] text-text3">
          Sign in to see usage.
        </div>
      </div>
    );
  }

  const allowance = state.allowance;
  const remaining = state.remaining;
  const pct = allowance > 0 ? Math.min(100, Math.round((remaining / allowance) * 100)) : 0;
  const isError = state.status === 'error';

  return (
    <div className="px-5 pb-1 max-sm:px-3 max-sm:pb-0.5">
      <div className="rounded-[10px] border border-border bg-bg-2/60 backdrop-blur-sm overflow-hidden transition-all duration-200">
        <button
          className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] text-text3 hover:text-text2 transition-colors group"
          onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? 'Show Puter resources' : 'Hide Puter resources'}
        >
          <div className="flex items-center gap-1.5">
            <span className="font-medium">Puter Resources</span>
            <span className="text-[10px] text-text3/60 font-mono ml-1">
              {formatDollars(remaining)} / {formatDollars(allowance)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded hover:bg-bg-3 cursor-pointer"
              onClick={(e) => { e.stopPropagation(); handleRefresh(); }}
              title="Refresh"
            >
              {refreshing || state.status === 'loading' ? (
                <svg className="animate-spin" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
                </svg>
              ) : (
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182" />
                </svg>
              )}
            </span>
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

        {/* Compact bar always visible */}
        <div className="px-3 pb-2">
          <div className="w-full h-1.5 rounded-full bg-bg-3 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-[1.2s] ease-out ${getBarColor(pct)}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between mt-1">
            <span className={`text-[10px] font-semibold tabular-nums ${getBarColor(pct).replace('bg-', 'text-')}`}>
              {pct}% remaining
            </span>
            {isError && (
              <span className="text-[9px] text-[#ef4444]">Couldn't refresh · <button className="underline" onClick={handleRefresh}>Retry</button></span>
            )}
          </div>
        </div>

        {!collapsed && (
          <div className="px-3 pb-3 pt-0.5 space-y-2 animate-slide-down">
            {state.lastUpdated && (
              <div className="text-[10px] text-text3">
                Last updated: {new Date(state.lastUpdated).toLocaleTimeString()}
              </div>
            )}
            {state.perApi && Object.keys(state.perApi).length > 0 && (
              <div className="space-y-1">
                {Object.entries(state.perApi)
                  .sort(([, a], [, b]) => b.cost - a.cost)
                  .slice(0, 8)
                  .map(([api, d]) => (
                    <div key={api} className="flex items-center justify-between px-2 py-1 rounded-[4px] bg-bg-3/30">
                      <span className="text-[10px] text-text3 font-mono truncate max-w-[150px]">{api}</span>
                      <span className="text-[10px] text-text2 tabular-nums">
                        {formatDollars(d.cost)} · {d.count} calls
                      </span>
                    </div>
                  ))}
                <div className="text-[9px] text-text3/50 text-center pt-1">updated up to a minute ago</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
