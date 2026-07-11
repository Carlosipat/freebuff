/**
 * ModelSelector.tsx — Grouped model selector dropdown.
 *
 * Displays models organized by category (Best, Fast, Vision, Coding, Reasoning, Translation)
 * with an "Auto (recommended)" default option at the top.
 * When a model is manually selected, shows a pinned pill with an X to reset to Auto.
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import type { ModelEntry } from '@/types/models';
import { PROVIDER_META } from '@/types/models';

interface ModelSelectorProps {
  /** Currently selected model ID (or 'auto' for automatic routing) */
  selectedModel: string;
  /** Called when a model is selected or 'auto' is chosen */
  onSelectModel: (modelId: string) => void;
  /** Grouped models for the dropdown */
  groups: Array<{
    label: string;
    icon: string;
    models: ModelEntry[];
  }>;
}

/** Map model IDs to emoji icons based on their category */
function getModelIcon(model: ModelEntry): string {
  switch (model.category) {
    case 'best': return '🌟';
    case 'fast': return '⚡';
    case 'coding': return '💻';
    case 'vision': return '👁';
    case 'reasoning': return '🧠';
    case 'translation': return '🌐';
    case 'long': return '📄';
    default: return '🤖';
  }
}

/** Truncate a model name for display if it's too long */
function truncateName(name: string, max = 22): string {
  if (name.length <= max) return name;
  return name.slice(0, max - 1) + '…';
}

/** Render a small colored provider badge for a model */
function ProviderBadge({ model, alpha }: { model: ModelEntry; alpha?: string }) {
  const meta = model.provider ? PROVIDER_META[model.provider] : null;
  if (!meta) return null;
  return (
    <span
      className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-[3px] text-[9px] font-semibold tracking-wide shrink-0"
      style={{
        backgroundColor: meta.color + (alpha || '18'),
        color: meta.color,
      }}
    >
      {meta.icon}
      {meta.label}
    </span>
  );
}

export function ModelSelector({ selectedModel, onSelectModel, groups }: ModelSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isOpen]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen]);

  const isAuto = selectedModel === 'auto';

  const handleSelect = useCallback((id: string) => {
    onSelectModel(id);
    setIsOpen(false);
  }, [onSelectModel]);

  const handleClear = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    onSelectModel('auto');
  }, [onSelectModel]);

  // Find the selected model entry (if not auto)
  const selectedEntry = !isAuto
    ? groups.flatMap(g => g.models).find(m => m.id === selectedModel)
    : null;

  return (
    <div className="relative">        {/* Pinned pill when a manual model is selected */}
      {!isAuto && selectedEntry ? (
        <div className="inline-flex items-stretch gap-1.5 px-2 py-1 rounded-[6px] text-[11px] font-mono font-medium bg-indigo-950/40 border border-indigo-800/40 text-indigo-300">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="shrink-0">{getModelIcon(selectedEntry)}</span>
            <div className="flex flex-col min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-semibold">{truncateName(selectedEntry.name)}</span>
                <ProviderBadge model={selectedEntry} alpha="20" />
              </div>
              {selectedEntry.pricing && (
                <span className="text-[10px] text-indigo-400/70 font-normal truncate">{selectedEntry.pricing}</span>
              )}
            </div>
          </div>
          <button
            onClick={handleClear}
            className="self-center w-3.5 h-3.5 rounded-[3px] flex items-center justify-center hover:bg-indigo-800/40 transition-colors shrink-0"
            title="Reset to Auto"
          >
            <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      ) : (
        <button
          ref={buttonRef}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-text2 text-[12px] font-medium border border-border bg-bg-3 hover:bg-bg-4 hover:text-text hover:border-border2 transition-all cursor-pointer"
          onClick={() => setIsOpen(!isOpen)}
          title="Select model"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.53 16.122a3 3 0 0 0-5.78 1.128 2.25 2.25 0 0 0 2.4 2.245 4.5 4.5 0 0 0 8.4-2.245c0-.399-.078-.78-.22-1.128m0 0a15.998 15.998 0 0 0 3.388-1.62m-5.043-.025a15.994 15.994 0 0 1 1.622-3.395m3.42 3.42a15.995 15.995 0 0 0 4.764-4.648l3.876-5.814a1.151 1.151 0 0 0-1.597-1.597L14.146 6.32a15.996 15.996 0 0 0-4.649 4.763m3.42 3.42a6.776 6.776 0 0 0-3.42-3.42" />
          </svg>
          <span>Auto</span>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
          </svg>
        </button>
      )}

      {/* Dropdown */}
      {isOpen && (
        <>
          {/* Backdrop for click-outside */}
          <div className="fixed inset-0 z-[99998]" onClick={() => setIsOpen(false)} />
          <div
            ref={dropdownRef}
            className="fixed z-[99999] bg-bg-2 border border-border2 rounded-[12px] p-1 min-w-[260px] max-h-[70vh] overflow-y-auto shadow-[0_8px_32px_rgba(0,0,0,0.4)]"
            style={(() => {
              const rect = buttonRef.current?.getBoundingClientRect();
              if (!rect) return { bottom: 0, left: 0 };
              return {
                bottom: window.innerHeight - rect.top + 4,
                left: Math.max(8, rect.left),
              };
            })()}
          >
            {/* Auto option */}
            <div
              className={`flex items-center gap-2 px-3 py-2.5 rounded-[7px] cursor-pointer hover:bg-bg-3 transition-colors ${
                isAuto ? 'bg-accent-bg' : ''
              }`}
              onClick={() => handleSelect('auto')}
            >
              <span className="text-[14px]">⚡</span>
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-medium">Auto (recommended)</div>
                <div className="text-[10px] text-text3">Automatically picks the best model</div>
              </div>
              {isAuto && (
                <svg className="text-accent ml-auto shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                </svg>
              )}
            </div>

            {/* Divider */}
            <div className="h-px bg-border my-1 mx-2" />

            {/* Grouped models */}
            {groups.map((group) => {
              if (group.models.length === 0) return null;
              const hasActive = group.models.some(m => m.id === selectedModel);
              return (
                <div key={group.label}>
                  {/* Group header */}
                  <div className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-text3">
                    <span>{group.icon}</span>
                    <span>{group.label}</span>
                  </div>

                  {group.models.map((model) => {
                    const isSelected = model.id === selectedModel;
                    return (
                      <div
                        key={model.id}
                        className={`flex items-center gap-2 px-3 py-2 rounded-[7px] cursor-pointer hover:bg-bg-3 transition-colors ${
                          isSelected ? 'bg-accent-bg' : ''
                        }`}
                        onClick={() => handleSelect(model.id)}
                      >
                        <span className="text-[13px] shrink-0">{getModelIcon(model)}</span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[13px] font-medium truncate">{model.name}</span>
                            <ProviderBadge model={model} />
                          </div>
                          <div className="text-[10px] text-text3 font-mono flex flex-wrap items-baseline gap-x-1.5">
                            {model.pricing ? (
                              <>
                                <span className="text-[10px] text-text3/70">{model.pricing}</span>
                                <span className="opacity-50">·</span>
                              </>
                            ) : null}
                            <span>{model.context.toLocaleString()} ctx</span>
                            {model.vision && (
                              <>
                                <span className="opacity-50">·</span>
                                <span>vision</span>
                              </>
                            )}
                          </div>
                        </div>
                        {isSelected && (
                          <svg className="text-accent ml-auto shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                          </svg>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
