import { useState, useEffect, useCallback } from 'react';
import { useApp } from '@/context/AppContext';
import { useSyncExternalStore } from 'react';
import { subscribeUsage, getUsageState, refreshUsage, formatDollars } from '@/services/usageStore';

export function BillingView() {
  const { state, actions } = useApp();
  const usage = useSyncExternalStore(subscribeUsage, getUsageState, getUsageState);
  useEffect(() => { refreshUsage(); }, []);

  return (
    <div className="animate-slide-down">
      {/* Puter-powered info */}
      <div className="px-4 py-3 mb-4 bg-accent-bg/50 border-b border-border">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[12px] text-text3">Powered by</span>
            <div className="text-[18px] font-bold mt-0.5 flex items-center gap-2">
              Puter Cloud
              <span className="text-[11px] font-normal text-[#22c55e] bg-[#22c55e]/10 px-2 py-0.5 rounded-[4px]">
                Active
              </span>
            </div>
          </div>
        </div>
        <p className="text-[11px] text-text2 mt-2">
          All operations run through Puter's cloud infrastructure — AI chat, file storage,
          web search, and more. No separate backend or API keys needed.
        </p>
      </div>

      {/* Usage summary */}
      <div className="px-4 py-3 border-b border-border">
        <div className="text-[11px] font-bold text-text3 uppercase tracking-[0.07em] mb-2">This month's usage</div>
        <div className="text-[13px] font-medium tabular-nums">
          {formatDollars(usage.used)} used of {formatDollars(usage.allowance)} ({usage.allowance > 0 ? Math.round((usage.remaining / usage.allowance) * 100) : 0}% remaining)
        </div>
      </div>

      {/* Plan Cards */}
      <div className="px-4 py-3">
        <div className="text-[11px] font-bold text-text3 uppercase tracking-[0.07em] mb-3">Available Plans</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative rounded-[12px] border-2 border-accent bg-accent-bg/20 shadow-[0_0_16px_rgba(217,119,6,0.15)] p-4">
            <div className="text-[13px] font-semibold mb-1">Puter Free</div>
            <div className="text-[22px] font-bold tabular-nums mb-3">
              Free
              <span className="text-[11px] font-normal text-text3">/with Puter</span>
            </div>
            <ul className="space-y-1.5 mb-4">
              {['Unlimited AI messages', 'Cloud file storage', 'Web search', 'All AI models'].map((feat, i) => (
                <li key={i} className="flex items-start gap-2 text-[11px] text-text2">
                  <svg className="w-3 h-3 mt-0.5 shrink-0 text-[#22c55e]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                  </svg>
                  {feat}
                </li>
              ))}
            </ul>
            <div className="w-full py-2 rounded-[8px] text-[12px] font-semibold bg-bg-3 text-text3 cursor-default text-center">
              Current Plan
            </div>
          </div>

          <div className="relative rounded-[12px] border-2 border-border bg-bg-2 hover:border-border2 p-4">
            <div className="text-[13px] font-semibold mb-1">Puter Pro</div>
            <div className="text-[22px] font-bold tabular-nums mb-3">
              Via Puter
              <span className="text-[11px] font-normal text-text3">/check puter.com</span>
            </div>
            <ul className="space-y-1.5 mb-4">
              {['Everything in Free', 'Higher rate limits', 'Priority support', 'Advanced features'].map((feat, i) => (
                <li key={i} className="flex items-start gap-2 text-[11px] text-text2">
                  <svg className="w-3 h-3 mt-0.5 shrink-0 text-[#22c55e]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                  </svg>
                  {feat}
                </li>
              ))}
            </ul>
            <a
              href="https://puter.com/pricing"
              target="_blank"
              rel="noopener noreferrer"
              className="block w-full py-2 rounded-[8px] text-[12px] font-semibold bg-accent text-white hover:opacity-85 text-center transition-all"
            >
              View Puter Plans →
            </a>
          </div>
        </div>
      </div>

      {/* Puter Connection Status */}
      <div className="px-4 py-3 border-t border-border">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-text3">Infrastructure</span>
          <span className="flex items-center gap-1 text-[10px] text-[#22c55e]">
            <svg width="6" height="6" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="12" /></svg>
            Powered by Puter Cloud
          </span>
        </div>
      </div>
    </div>
  );
}
