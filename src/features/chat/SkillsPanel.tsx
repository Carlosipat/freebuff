import { useState, useEffect, useCallback, useRef } from 'react';
import type { Skill } from '@/types';
import { getTodayStats } from '@/lib/model.stats';
import { INTENT_META } from '@/types/models';

interface SkillsPanelProps {
  /** IDs of skills that are currently active (auto-matched) */
  activeSkillIds?: string[];
  /** Called when the user clicks a skill to manually activate it */
  onActivateSkill?: (skill: Skill) => void;
}

export function SkillsPanel(_props: SkillsPanelProps) {
  const [modelStats, setModelStats] = useState<Array<{
    intent: import('@/types/models').Intent;
    totalCount: number;
    models: string[];
  }>>([]);

  // Load model stats from KV on mount, then refresh periodically
  const refreshStats = useCallback(async () => {
    try {
      const stats = await getTodayStats();
      setModelStats(stats);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    refreshStats();
  }, [refreshStats]);

  // Refresh model stats periodically (auto-update as user sends messages)
  useEffect(() => {
    const interval = setInterval(refreshStats, 5000);
    return () => clearInterval(interval);
  }, [refreshStats]);

  // Also refresh when the window regains focus
  useEffect(() => {
    const handleFocus = () => refreshStats();
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [refreshStats]);

  // Skills panel is simplified — skills are no longer loaded from disk
  return (
    <div className="border-t border-border">
      <div className="px-4 py-2.5 text-[12px] font-medium text-text2">
        <span>Skills</span>
        <span className="text-[10px] text-text3 ml-2">(no skills available)</span>
      </div>

      {/* Today's Models stats */}
      {modelStats.length > 0 && (
        <div className="px-4 py-2">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-[11px] font-medium text-text3">Models used today</span>
            <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-green-500/80 uppercase tracking-wide">
              <span className="relative w-1.5 h-1.5">
                <span className="absolute inset-0 rounded-full bg-green-500 animate-ping opacity-75" />
                <span className="absolute inset-0 rounded-full bg-green-500" />
              </span>
              Live
            </span>
          </div>
          <div className="space-y-1">
            {modelStats.map((stat) => {
              const meta = INTENT_META[stat.intent];
              const maxCount = modelStats[0]?.totalCount || 1;
              const barWidth = Math.max(15, Math.round((stat.totalCount / maxCount) * 100));
              return (
                <div key={stat.intent} className="flex items-center gap-2">
                  <span className="text-[11px]" role="img" aria-label={meta.label}>
                    {meta.icon}
                  </span>
                  <span className="text-[10px] text-text3 min-w-[28px] text-right font-mono">
                    {stat.totalCount}x
                  </span>
                  <div className="flex-1 h-2 rounded-full bg-bg-3 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-accent/60 transition-all duration-500"
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
