/**
 * QuotaCountdown.tsx — Live countdown timer for Puter monthly resource reset.
 *
 * Displays in the InputBar footer. Shows a countdown to next monthly reset.
 * When quota is critical (credits exhausted), shows a prominent blocker
 * with the countdown to when the user can chat again.
 *
 * Refs:
 * - getNextResetUtc / formatCountdown / getMsUntilReset / getQuotaStatus
 *   from puterUsageService
 */

import { useState, useEffect, useRef } from 'react';

interface QuotaCountdownProps {
  /** Whether the user has real Puter API data (vs estimated) */
  hasApiData: boolean;
  /** Credits used in cents */
  creditsUsed: number;
  /** Credits total in cents */
  creditsTotal: number;
  /** Initial ms until next reset (passed from parent to avoid flicker) */
  initialMsUntilReset: number;
}

export function QuotaCountdown({
  hasApiData,
  creditsUsed,
  creditsTotal,
  initialMsUntilReset,
}: QuotaCountdownProps) {
  const [msRemaining, setMsRemaining] = useState(initialMsUntilReset);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Live countdown — tick every second
  useEffect(() => {
    setMsRemaining(initialMsUntilReset);
    intervalRef.current = setInterval(() => {
      setMsRemaining(prev => Math.max(0, prev - 1000));
    }, 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [initialMsUntilReset]);

  // Compute values
  const quotaExceeded = creditsTotal > 0 && creditsUsed >= creditsTotal;
  const pct = creditsTotal > 0 ? Math.min(100, Math.round((creditsUsed / creditsTotal) * 100)) : 0;

  // Format countdown text
  const countdownText = formatMsCountdown(msRemaining);

  // If no Puter API data and not over quota — don't show anything
  if (!hasApiData && !quotaExceeded) return null;

  // If quota is fine and has API data — show subtle countdown in footer style
  if (!quotaExceeded) {
    return (
      <span className="font-mono text-[10px] text-text3/60">
        Resets {countdownText}
      </span>
    );
  }

  // ── Quota Exceeded — show prominent blocker ──
  return (
    <div className="px-3 pb-2">
      <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] bg-danger/10 border border-danger/20">
        {/* Warning icon */}
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#ef4444"
          strokeWidth={2}
          className="shrink-0"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
          />
        </svg>
        <div className="flex-1 min-w-0">
          <div className="text-[12px] font-medium text-danger">
            Monthly quota exhausted ({pct}% used)
          </div>
          <div className="text-[11px] text-text3 mt-0.5">
            New messages will be available in{' '}
            <span className="font-mono font-semibold text-text2">{countdownText}</span>
          </div>
        </div>
        {/* Countdown ring */}
        {msRemaining > 0 && (
          <div className="relative w-[28px] h-[28px] shrink-0">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 28 28">
              <circle
                cx="14"
                cy="14"
                r="12"
                fill="none"
                stroke="rgba(239,68,68,0.15)"
                strokeWidth="2.5"
              />
              <circle
                cx="14"
                cy="14"
                r="12"
                fill="none"
                stroke="#ef4444"
                strokeWidth="2.5"
                strokeDasharray={`${2 * Math.PI * 12}`}
                strokeDashoffset={`${2 * Math.PI * 12 * (1 - Math.min(1, pct / 100))}`}
                strokeLinecap="round"
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-[8px] font-mono font-bold text-danger">
              {pct}%
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Lightweight countdown formatter (no dependency on puterUsageService to avoid circular imports) */
function formatMsCountdown(ms: number): string {
  if (ms <= 0) return 'now';
  const totalSeconds = Math.floor(ms / 1000);
  const totalMinutes = Math.floor(totalSeconds / 60);
  const totalHours = Math.floor(totalMinutes / 60);
  const totalDays = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const minutes = totalMinutes % 60;

  if (totalDays > 0) return `in ${totalDays}d ${hours}h`;
  if (totalHours > 0) return `in ${totalHours}h ${minutes}m`;
  if (totalMinutes > 0) return `in ${totalMinutes}m`;
  return 'in < 1m';
}
