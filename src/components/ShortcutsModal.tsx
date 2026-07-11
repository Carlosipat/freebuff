import { useEffect, useRef } from 'react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  {
    category: 'General',
    items: [
      { keys: 'Ctrl+K / ⌘K', desc: 'Open search' },
      { keys: '⌘/', desc: 'Show keyboard shortcuts' },
      { keys: 'Escape', desc: 'Close modals / dialogs' },
    ],
  },
  {
    category: 'Chat',
    items: [
      { keys: 'Enter', desc: 'Send message' },
      { keys: 'Ctrl+Enter / ⌘Enter', desc: 'Send message' },
      { keys: 'Shift+Enter', desc: 'New line' },
    ],
  },
  {
    category: 'Search',
    items: [
      { keys: '↑ / ↓', desc: 'Navigate results' },
      { keys: 'Enter', desc: 'Open selected result' },
      { keys: 'Escape', desc: 'Close search' },
    ],
  },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
      // Ctrl+/ or Cmd+/ to toggle
      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        onClose();
      }
    };

    // Small delay so this listener doesn't catch the key that opened it
    const id = setTimeout(() => {
      window.addEventListener('keydown', handleKeyDown);
    }, 50);

    return () => {
      clearTimeout(id);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (open && panelRef.current) {
      panelRef.current.focus();
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />

      {/* Panel */}
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative bg-bg-2 border border-border2 rounded-[16px] shadow-[0_16px_48px_rgba(0,0,0,0.5)] w-full max-w-[480px] max-h-[70vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="text-[15px] font-semibold text-text">Keyboard Shortcuts</h2>
          <button
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-text3 hover:bg-bg-3 hover:text-text transition-colors"
            onClick={onClose}
            title="Close"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Shortcuts list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {SHORTCUTS.map((group) => (
            <div key={group.category}>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-text3 mb-2 px-1">
                {group.category}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <div
                    key={item.keys + item.desc}
                    className="flex items-center justify-between px-2.5 py-2 rounded-[7px] hover:bg-bg-3 transition-colors"
                  >
                    <span className="text-[13px] text-text2">{item.desc}</span>
                    <kbd className="text-[11px] font-mono px-2 py-0.5 rounded-[4px] bg-bg-3 text-text3 border border-border leading-relaxed whitespace-nowrap ml-3">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-border text-center text-[11px] text-text3">
          Press <kbd className="px-1.5 py-0.5 rounded-[3px] bg-bg-3 border border-border font-mono text-[10px]">⌘/</kbd> to close
        </div>
      </div>
    </div>
  );
}
