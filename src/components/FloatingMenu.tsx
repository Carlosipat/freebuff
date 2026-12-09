/**
 * FloatingMenu.tsx — small context menu shown at a press point.
 *
 * Rendered in a portal so it is not clipped by scrolling panes.
 * Closes on backdrop tap, Escape, or an item click.
 */

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface FloatingMenuProps {
  x: number;
  y: number;
  onClose: () => void;
  children: ReactNode;
}

export function FloatingMenu({ x, y, onClose, children }: FloatingMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  // Ignore the synthetic click that follows a long-press so the menu
  // does not close the instant it opens on touch screens.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 800);
    return () => window.clearTimeout(t);
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    let left = x;
    let top = y;
    if (left + rect.width > window.innerWidth - pad) left = window.innerWidth - rect.width - pad;
    if (top + rect.height > window.innerHeight - pad) top = y - rect.height;
    setPos({ left: Math.max(pad, left), top: Math.max(pad, top) });
  }, [x, y]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[900]"
        onClick={() => { if (ready) onClose(); }}
        onContextMenu={(e) => { e.preventDefault(); onClose(); }}
      />
      <div
        ref={ref}
        style={{ position: 'fixed', left: pos.left, top: pos.top }}
        className="z-[901] min-w-[210px] rounded-[16px] border border-border bg-bg-2 p-1.5 shadow-[0_16px_48px_rgba(0,0,0,0.55)]"
        role="menu"
      >
        {children}
      </div>
    </>,
    document.body,
  );
}

interface FloatingMenuItemProps {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  danger?: boolean;
}

export function FloatingMenuItem({ label, icon, onClick, danger }: FloatingMenuItemProps) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-left text-[15px] transition-colors ${
        danger
          ? 'text-[#f87171] hover:bg-[rgba(239,68,68,0.12)]'
          : 'text-text hover:bg-bg-3'
      }`}
    >
      <span className="w-5 h-5 flex items-center justify-center flex-shrink-0 [&_svg]:w-[19px] [&_svg]:h-[19px]">
        {icon}
      </span>
      <span className="truncate">{label}</span>
    </button>
  );
}
