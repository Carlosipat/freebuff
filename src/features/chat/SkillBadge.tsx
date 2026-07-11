import { useState } from 'react';
import type { Skill } from '@/types';

interface SkillBadgeProps {
  skill: Skill;
  onDismiss?: () => void;
}

const SKILL_ICONS: Record<string, string> = {
  docx: '📄',
  pptx: '📊',
  'image-gen': '🎨',
  'code-review': '🔍',
  'data-analysis': '📈',
  'web-search': '🌐',
};

export function SkillBadge({ skill, onDismiss }: SkillBadgeProps) {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  const icon = SKILL_ICONS[skill.id] || '⚡';

  const handleDismiss = () => {
    setDismissed(true);
    onDismiss?.();
  };

  return (
    <div className="animate-fadeIn inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-950 border border-indigo-800 text-indigo-300 text-xs shadow-sm transition-all hover:bg-indigo-900/80">
      <span className="text-[11px]" role="img" aria-label={skill.name}>
        {icon}
      </span>
      <span className="font-medium">
        Using skill: <span className="text-indigo-200">{skill.name}</span>
      </span>
      <button
        onClick={handleDismiss}
        className="ml-0.5 w-3.5 h-3.5 rounded-full inline-flex items-center justify-center text-indigo-400 hover:text-indigo-200 hover:bg-indigo-800/60 transition-colors"
        title="Dismiss"
      >
        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

/**
 * Group of skill badges shown above an assistant reply when multiple skills are active.
 */
export function SkillBadgeGroup({ skills, onDismiss }: { skills: Skill[]; onDismiss?: () => void }) {
  if (skills.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 mb-2">
      {skills.map((skill) => (
        <SkillBadge key={skill.id} skill={skill} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
