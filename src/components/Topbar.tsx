import { IconMenu, IconSearch, IconShare, IconClose, IconBell, IconHistory, IconDocument } from './Icons';
import { useState, useRef, useEffect } from 'react';
import { StorageUsageBar } from '@/features/storage/StorageUsageBar';

interface TopbarProps {
  title?: string;
  onToggleSidebar?: () => void;
  onSearch?: () => void;
  onHistory?: () => void;
  onDocuments?: () => void;
  onShare?: () => void;
  onToggleNotifications?: () => void;
  sidebarExpanded?: boolean;
  hideToggle?: boolean;
  incognitoOn?: boolean;
  notificationsOn?: boolean;
  onToggleIncognito?: () => void;
  retraiProOn?: boolean;
}

export function Topbar({ title, onToggleSidebar, onSearch, onHistory, onDocuments, onShare, onToggleNotifications, sidebarExpanded, hideToggle, incognitoOn, notificationsOn, onToggleIncognito, retraiProOn }: TopbarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!moreOpen) return;
    const handler = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [moreOpen]);
  return (
    <div
      id="topbar"
      className="h-[52px] flex items-center px-3 gap-2.5 border-b border-border flex-shrink-0 bg-bg max-sm:h-[56px] max-sm:px-2.5 max-sm:gap-2"
    >
      {!hideToggle && (
        <button
          className="w-9 h-9 max-sm:w-[42px] max-sm:h-[42px] rounded-full flex items-center justify-center text-text bg-bg-3 hover:bg-bg-4 transition-all duration-150 flex-shrink-0 group active:scale-90"
          onClick={onToggleSidebar}
          title={sidebarExpanded ? 'Close sidebar' : 'Open sidebar'}
        >
          <span className="relative w-4 h-4 flex items-center justify-center">
            <IconMenu className={`absolute transition-all duration-300 ease-in-out ${
              sidebarExpanded ? 'opacity-0 rotate-90 scale-75' : 'opacity-100 rotate-0 scale-100'
            }`} />
            <IconClose className={`absolute transition-all duration-300 ease-in-out ${
              sidebarExpanded ? 'opacity-100 rotate-0 scale-100' : 'opacity-0 -rotate-90 scale-75'
            }`} />
          </span>
          <kbd className="absolute ml-[34px] text-[8px] px-1 py-[1px] rounded-[2px] bg-bg-3 text-text3 border border-border font-mono opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
            ⌘B
          </kbd>
        </button>
      )}

      <div className="flex-1 flex items-center gap-2 text-[15px] font-semibold overflow-hidden">
        {title && (
          <span className="overflow-hidden whitespace-nowrap text-ellipsis topbar-title-text">
            {title}
          </span>
        )}
      </div>

      <style>{`
        @keyframes incognito-pulse {
          0% { transform: scale(0.85); opacity: 0.5; }
          40% { transform: scale(1.18); opacity: 1; box-shadow: 0 0 14px 4px rgba(251, 146, 60, 0.35); }
          70% { transform: scale(0.96); opacity: 1; }
          100% { transform: scale(1); opacity: 1; box-shadow: 0 0 0 0 rgba(251, 146, 60, 0); }
        }
        @keyframes icon-ring {
          0% { transform: rotate(0deg); }
          20% { transform: rotate(15deg); }
          40% { transform: rotate(-12deg); }
          60% { transform: rotate(8deg); }
          80% { transform: rotate(-4deg); }
          100% { transform: rotate(0deg); }
        }
        .incognito-pulse {
          animation: incognito-pulse 0.9s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .animate-icon-ring {
          animation: icon-ring 0.6s ease-in-out;
        }
      `}</style>
      {/* Storage usage indicator */}
      <StorageUsageBar />

      <div className="flex items-center gap-1">
        {/* Incognito toggle — always visible */}
        <div className="relative group flex items-center gap-0.5">
          <button
            title={incognitoOn ? 'Disable incognito mode' : 'Enable incognito mode'}
            onClick={onToggleIncognito}
            className={`w-9 h-9 max-sm:w-[42px] max-sm:h-[42px] rounded-full flex items-center justify-center transition-all duration-150 active:scale-90 ${
              incognitoOn
                ? 'incognito-pulse text-[#f97316] bg-[rgba(251,146,60,0.15)] hover:bg-[rgba(251,146,60,0.25)]'
                : 'text-text2 bg-bg-3 hover:text-text hover:bg-bg-4'
            }`}
          >
            {incognitoOn ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
              </svg>
            )}
          </button>
          {/* Tooltip — updated to mention tab bar */}
          {incognitoOn && (
            <div className="absolute top-full mt-2 right-0 w-64 px-3 py-2 rounded-[8px] bg-bg-3 border border-border2 text-[11px] text-text2 leading-relaxed shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
              <div className="font-semibold text-[#f97316] mb-1">Incognito mode</div>
              <p>Messages won't be saved. Use the tab bar below to switch between sessions or create new tabs. Click the eye icon to disable incognito.</p>
            </div>
          )}
        </div>
        <button
          title="Search (Ctrl+K / ⌘K)"
          aria-label="Search"
          onClick={onSearch}
          className="w-9 h-9 max-sm:w-[42px] max-sm:h-[42px] rounded-full flex items-center justify-center text-text2 bg-bg-3 hover:bg-bg-4 hover:text-text transition-all duration-150 group relative active:scale-90"
        >
          <IconSearch className="transition-transform duration-200 group-hover:rotate-[8deg]" />
          <kbd className="absolute -bottom-3.5 text-[8px] px-1 py-[1px] rounded-[2px] bg-bg-3 text-text3 border border-border font-mono opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
            ⌘K
          </kbd>
        </button>
        {/* History & Documents — direct icons on larger screens */}
        <div className="hidden sm:flex items-center gap-1">
          <button
            title="History"
            aria-label="History"
            onClick={onHistory}
            className="w-8 h-8 rounded-[8px] flex items-center justify-center text-text2 hover:bg-bg-3 hover:text-text transition-all duration-150 active:scale-90"
          >
            <IconHistory />
          </button>
          <button
            title="Documents"
            aria-label="Documents"
            onClick={onDocuments}
            className="w-8 h-8 rounded-[8px] flex items-center justify-center text-text2 hover:bg-bg-3 hover:text-text transition-all duration-150 active:scale-90"
          >
            <IconDocument />
          </button>
        </div>
        {/* More menu on small screens */}
        <div className="sm:hidden relative" ref={moreRef}>
          <button
            title="More"
            aria-label="More"
            onClick={() => setMoreOpen(prev => !prev)}
            className="w-[42px] h-[42px] rounded-full flex items-center justify-center text-text2 bg-bg-3 hover:bg-bg-4 hover:text-text transition-all duration-150 active:scale-90"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="5" cy="12" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="19" cy="12" r="2" />
            </svg>
          </button>
          {moreOpen && (
            <div className="absolute right-0 top-full mt-2 bg-bg-2 border border-border2 rounded-[10px] p-1 min-w-[140px] shadow-[0_8px_32px_rgba(0,0,0,0.4)] z-[99999]">
              <button
                className="w-full flex items-center gap-2 px-3 py-2 rounded-[7px] text-[13px] text-text2 hover:bg-bg-3 hover:text-text transition-colors"
                onClick={() => { onHistory?.(); setMoreOpen(false); }}
              >
                <IconHistory />
                <span>History</span>
              </button>
              <button
                className="w-full flex items-center gap-2 px-3 py-2 rounded-[7px] text-[13px] text-text2 hover:bg-bg-3 hover:text-text transition-colors"
                onClick={() => { onDocuments?.(); setMoreOpen(false); }}
              >
                <IconDocument />
                <span>Documents</span>
              </button>
            </div>
          )}
        </div>
        {/* Share button — hidden on mobile, shown on tablet+ */}
        <button
          title="Share"
          onClick={onShare}
          className="w-8 h-8 max-sm:hidden rounded-[8px] flex items-center justify-center text-text2 hover:bg-bg-3 hover:text-text transition-all duration-150 group relative active:scale-90"
        >
          <IconShare className="transition-transform duration-200 group-hover:-rotate-[8deg]" />
        </button>
        {/* Notifications button — hidden on mobile, shown on tablet+ */}
        <button
          title={notificationsOn ? 'Notifications enabled' : 'Enable response notifications'}
          onClick={onToggleNotifications}
          className={`w-8 h-8 max-sm:hidden rounded-[8px] flex items-center justify-center transition-all duration-150 group ${notificationsOn ? 'text-accent bg-accent-bg border border-accent/30' : 'text-text2 hover:bg-bg-3 hover:text-text'} active:scale-90`}
        >
          <IconBell className={`transition-all duration-300 ${notificationsOn ? 'animate-icon-ring' : 'group-hover:rotate-[15deg]'}`} />
        </button>
      </div>
    </div>
  );
}
