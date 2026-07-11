import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Skill } from '@/types';

// ─── Skill group categories ───
const SKILL_GROUPS: Record<string, { label: string; icon: string; ids: string[] }> = {
  'security': { label: 'Security Operations', icon: '🛡️', ids: ['hacking', 'malware', 'phishing', 'social-engineering', 'guardrail-bypass', 'tracking', 'kali-linux'] },
  'tools': { label: 'Built-in Tools', icon: '🔧', ids: ['tools-filesystem', 'tools-execution', 'tools-web-ai', 'tools-document', 'tools-management', 'tools-version-control', 'tools-advanced'] },
  'productivity': { label: 'Productivity', icon: '📄', ids: ['docx', 'pptx', 'image-gen', 'code-review', 'data-analysis', 'web-search', 'quota', 'sms-gateway'] },
};

function groupSkills(skills: Skill[]): { groupId: string; label: string; icon: string; items: Skill[] }[] {
  const grouped: { groupId: string; label: string; icon: string; items: Skill[] }[] = [];
  const assigned = new Set<string>();

  for (const [groupId, group] of Object.entries(SKILL_GROUPS)) {
    const items = skills.filter(s => group.ids.includes(s.id));
    if (items.length > 0) {
      grouped.push({ groupId, label: group.label, icon: group.icon, items });
      items.forEach(s => assigned.add(s.id));
    }
  }

  // Any unassigned skills go into "Other"
  const unassigned = skills.filter(s => !assigned.has(s.id));
  if (unassigned.length > 0) {
    grouped.push({ groupId: 'other', label: 'Other', icon: '📦', items: unassigned });
  }

  return grouped;
}

// ─── Utility to get a deterministic color from a skill id ───
function skillColor(id: string): string {
  const colors = [
    '#6366f1', '#8b5cf6', '#a855f7', '#d946ef',
    '#ec4899', '#f43f5e', '#ef4444', '#f97316',
    '#eab308', '#22c55e', '#14b8a6', '#06b6d4',
    '#3b82f6', '#2563eb', '#7c3aed', '#9333ea',
  ];
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = ((hash << 5) - hash) + id.charCodeAt(i);
    hash |= 0;
  }
  return colors[Math.abs(hash) % colors.length];
}

// ─── Markdown components for rendering ───
// Use a cast to avoid strict children-required issues with react-markdown's Component type
// where children is optional in the type definition.
type MdChildProps = { children?: React.ReactNode };

const MD_COMPONENTS = {
  h1: ({ children }: MdChildProps) => (
    <h1 className="text-2xl font-bold mb-4 pb-2 border-b border-border text-text">{children}</h1>
  ),
  h2: ({ children }: MdChildProps) => (
    <h2 className="text-xl font-semibold mb-3 mt-6 text-text">{children}</h2>
  ),
  h3: ({ children }: MdChildProps) => (
    <h3 className="text-lg font-semibold mb-2 mt-4 text-text">{children}</h3>
  ),
  p: ({ children }: MdChildProps) => (
    <p className="mb-4 leading-relaxed text-text2">{children}</p>
  ),
  ul: ({ children }: MdChildProps) => (
    <ul className="list-disc pl-6 mb-4 space-y-1 text-text2">{children}</ul>
  ),
  ol: ({ children }: MdChildProps) => (
    <ol className="list-decimal pl-6 mb-4 space-y-1 text-text2">{children}</ol>
  ),
  li: ({ children }: MdChildProps) => <li className="leading-relaxed">{children}</li>,
  blockquote: ({ children }: MdChildProps) => (
    <blockquote className="border-l-4 border-accent/40 pl-4 py-1 mb-4 italic text-text3 bg-bg-3/50 rounded-r-lg">
      {children}
    </blockquote>
  ),
  code: ({ className, children, ...props }: { className?: string } & MdChildProps) => {
    const isInline = !className;
    if (isInline) {
      return (
        <code className="px-1.5 py-0.5 rounded bg-bg-3 text-[13px] font-mono text-accent" {...props}>
          {children}
        </code>
      );
    }
    return (
      <pre className="mb-4 p-4 rounded-lg bg-bg-3 overflow-x-auto border border-border">
        <code className={`text-[13px] font-mono leading-relaxed ${className || ''}`} {...props}>
          {children}
        </code>
      </pre>
    );
  },
  table: ({ children }: MdChildProps) => (
    <div className="overflow-x-auto mb-4">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }: MdChildProps) => (
    <th className="border border-border px-3 py-2 bg-bg-3 font-semibold text-left text-text2">
      {children}
    </th>
  ),
  td: ({ children }: MdChildProps) => (
    <td className="border border-border px-3 py-2 text-text2">{children}</td>
  ),
  a: ({ href, children }: { href?: string } & MdChildProps) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
      {children}
    </a>
  ),
  hr: () => <hr className="my-6 border-border" />,
};

// ─── Skill card component ───
function SkillCard({
  skill,
  active,
  onClick,
}: {
  skill: Skill;
  active: boolean;
  onClick: () => void;
}) {
  const color = skillColor(skill.id);
  return (
    <button
      className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-[8px] text-left transition-all border ${
        active
          ? 'border-accent/40 bg-accent-bg/40'
          : 'border-transparent hover:bg-bg-3 hover:border-border'
      }`}
      onClick={onClick}
    >
      <div
        className="w-8 h-8 rounded-[7px] flex items-center justify-center text-white text-[11px] font-bold shrink-0"
        style={{ backgroundColor: color }}
      >
        {skill.name.charAt(0).toUpperCase()}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-[12px] font-semibold text-text truncate">{skill.name}</div>
        <div className="text-[10px] text-text3 leading-relaxed mt-0.5 line-clamp-2">
          {skill.description}
        </div>
      </div>
    </button>
  );
}

// ─── Tools Panel ───
const SKILLS_INDEX_URL = '/skills/SKILLS_INDEX.json';

export function ToolsReference() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [docContent, setDocContent] = useState<string>('');
  const [docLoading, setDocLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const docRef = useRef<HTMLDivElement>(null);

  // Load skill index
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(SKILLS_INDEX_URL)
      .then(res => res.json())
      .then((data: Skill[]) => {
        if (!cancelled) {
          setSkills(data);
          setLoading(false);
        }
      })
      .catch(err => {
        if (!cancelled) {
          console.error('Failed to load skill index:', err);
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, []);

  // Load selected skill content
  const loadSkillContent = useCallback(async (skill: Skill) => {
    setSelectedId(skill.id);
    setDocLoading(true);
    try {
      const res = await fetch(skill.file);
      const text = await res.text();
      setDocContent(text);
      // Scroll to top of doc
      docRef.current?.scrollTo(0, 0);
    } catch (err) {
      console.error('Failed to load skill content:', err);
      setDocContent('*Failed to load this skill file.*');
    } finally {
      setDocLoading(false);
    }
  }, []);

  // Auto-select first skill on load
  useEffect(() => {
    if (skills.length > 0 && !selectedId) {
      loadSkillContent(skills[0]);
    }
  }, [skills, selectedId, loadSkillContent]);

  // Filter skills by search
  const filteredSkills = useMemo(() => {
    if (!searchQuery.trim()) return skills;
    const q = searchQuery.toLowerCase();
    return skills.filter(
      s =>
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.triggers.some(t => t.toLowerCase().includes(q))
    );
  }, [skills, searchQuery]);

  // Group filtered skills
  const groupedSkills = useMemo(() => groupSkills(filteredSkills), [filteredSkills]);

  const selectedSkill = skills.find(s => s.id === selectedId);

  function toggleGroup(groupId: string) {
    setCollapsedGroups(prev => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }

  return (
    <div className="view active flex-1 flex overflow-hidden" id="tools-reference-view">
      {/* Left sidebar — skill list */}
      <div className="w-[280px] flex-shrink-0 border-r border-border flex flex-col overflow-hidden bg-bg-2">
        {/* Header */}
        <div className="px-4 py-3 border-b border-border">
          <div className="text-[14px] font-bold text-text">Tool Reference</div>
          <div className="text-[11px] text-text3 mt-0.5">
            {skills.length} skill files available
          </div>
        </div>

        {/* Search */}
        <div className="px-3 py-2 border-b border-border">
          <div className="relative">
            <svg
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text3 pointer-events-none"
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
            </svg>
            <input
              type="text"
              placeholder="Search skills…"
              className="w-full bg-bg-3 border border-border rounded-[7px] pl-8 pr-3 py-1.5 text-[12px] text-text placeholder:text-text3/50 outline-none transition-colors focus:border-accent/40"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-[3px] flex items-center justify-center text-text3 hover:text-text hover:bg-bg-4 transition-colors"
                onClick={() => setSearchQuery('')}
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Skill list */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" />
                <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.2s' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.4s' }} />
              </div>
            </div>
          ) : groupedSkills.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <div className="text-[24px] mb-2">🔍</div>
              <div className="text-[12px] text-text3">No skills match your search</div>
              {searchQuery && (
                <button
                  className="mt-2 text-[11px] text-accent hover:underline"
                  onClick={() => setSearchQuery('')}
                >
                  Clear search
                </button>
              )}
            </div>
          ) : (
            <div className="px-2 py-2 space-y-1">
              {groupedSkills.map((group) => (
                <div key={group.groupId}>
                  {/* Group header */}
                  <button
                    className="w-full flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-semibold text-text3 uppercase tracking-[0.06em] hover:text-text2 transition-colors"
                    onClick={() => toggleGroup(group.groupId)}
                  >
                    <svg
                      className={`w-2.5 h-2.5 transition-transform duration-200 ${
                        collapsedGroups.has(group.groupId) ? '' : 'rotate-90'
                      }`}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.5}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                    </svg>
                    <span className="mr-1">{group.icon}</span>
                    {group.label}
                    <span className="ml-auto text-text3/50 font-normal">
                      {group.items.length}
                    </span>
                  </button>

                  {/* Group items */}
                  {!collapsedGroups.has(group.groupId) && (
                    <div className="space-y-0.5">
                      {group.items.map((skill) => (
                        <SkillCard
                          key={skill.id}
                          skill={skill}
                          active={selectedId === skill.id}
                          onClick={() => loadSkillContent(skill)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-border text-[9px] text-text3/50">
          Skills are loaded from <code className="font-mono text-text3/70">/skills/SKILLS_INDEX.json</code>
        </div>
      </div>

      {/* Right side — rendered documentation */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Doc header */}
        {selectedSkill && (
          <div className="px-6 py-3 border-b border-border flex items-center gap-3 bg-bg-2/50">
            <div
              className="w-8 h-8 rounded-[7px] flex items-center justify-center text-white text-[13px] font-bold shrink-0"
              style={{ backgroundColor: skillColor(selectedSkill.id) }}
            >
              {selectedSkill.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[14px] font-semibold text-text">{selectedSkill.name}</div>
              <div className="text-[11px] text-text3 truncate">{selectedSkill.description}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {/* Copy button */}
              <button
                className="px-2.5 py-1.5 rounded-[6px] text-[11px] text-text3 hover:text-text hover:bg-bg-3 transition-colors border border-border"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(docContent);
                    // Brief visual feedback via temporary text change
                    const btn = document.getElementById('copy-doc-btn');
                    if (btn) {
                      btn.textContent = '✓ Copied';
                      setTimeout(() => { btn.textContent = 'Copy'; }, 1200);
                    }
                  } catch { /* ignore */ }
                }}
                id="copy-doc-btn"
              >
                Copy
              </button>
            </div>
          </div>
        )}

        {/* Doc content */}
        <div
          ref={docRef}
          className="flex-1 overflow-y-auto px-6 py-5"
        >
          {docLoading ? (
            <div className="flex items-center justify-center py-16">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" />
                <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.2s' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.4s' }} />
                <span className="ml-2 text-[12px] text-text3">Loading documentation…</span>
              </div>
            </div>
          ) : docContent ? (
            <div className="max-w-[800px] mx-auto prose prose-sm dark:prose-invert">
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={MD_COMPONENTS}>
                {docContent}
              </ReactMarkdown>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-text3">
              <svg
                className="w-12 h-12 mb-4 text-text3/30"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
              </svg>
              <div className="text-[14px] font-medium text-text2 mb-1">
                {loading ? 'Loading skill index…' : 'Select a skill'}
              </div>
              <div className="text-[12px]">
                Choose a skill from the left panel to view its documentation.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
