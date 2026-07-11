import { useCallback } from 'react';
import { IconChat, IconProjects, IconArtifacts, IconSettings, IconPlus } from './Icons';

interface MobileBottomNavProps {
  currentView: string;
  onNavigate: (view: string) => void;
  onNewChat: () => void;
  /** Number of chats for badge display */
  chatCount?: number;
}

type NavTab = {
  id: string;
  label: string;
  icon: React.ReactNode;
  activeIcon?: React.ReactNode;
};

const tabs: NavTab[] = [
  {
    id: 'chat',
    label: 'Chat',
    icon: <IconChat />,
  },

  {
    id: 'conversations',
    label: 'History',
    icon: (
      <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
      </svg>
    ),
  },
  {
    id: 'projects',
    label: 'Projects',
    icon: <IconProjects />,
  },
  {
    id: 'artifacts',
    label: 'Artifacts',
    icon: <IconArtifacts />,
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: <IconSettings />,
  },
];

export function MobileBottomNav({ currentView, onNavigate, onNewChat, chatCount }: MobileBottomNavProps) {
  const handleNewChat = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onNewChat();
  }, [onNewChat]);

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 bg-bg-2/95 backdrop-blur-lg border-t border-border
        pb-[env(safe-area-inset-bottom,0px)] safe-bottom
        md:hidden"
    >
      <div className="flex items-center justify-around h-[56px] px-1 max-w-lg mx-auto">
        {tabs.map((tab) => {
          const isActive = currentView === tab.id ||
            (tab.id === 'chat' && (currentView === 'chat' || currentView === ''));

          return (
            <button
              key={tab.id}
              onClick={() => onNavigate(tab.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5
                min-w-[48px] min-h-[44px] px-2 py-1 rounded-[10px]
                transition-all duration-150 active:scale-90
                ${isActive
                  ? 'text-accent'
                  : 'text-text3 hover:text-text2 active:text-text'
                }`}
              title={tab.label}
            >
              {/* Active indicator dot */}
              {isActive && (
                <span className="absolute -top-0.5 left-1/2 -translate-x-1/2 w-5 h-0.5 rounded-full bg-accent" />
              )}
              <span className={`transition-transform duration-150 ${isActive ? 'scale-110' : ''}`}>
                {tab.icon}
              </span>
              <span className="text-[10px] font-medium leading-tight">{tab.label}</span>
              {tab.id === 'conversations' && chatCount !== undefined && chatCount > 0 && (
                <span className="absolute -top-0.5 right-1 min-w-[14px] h-[14px] rounded-full bg-accent text-white
                  text-[8px] font-bold flex items-center justify-center px-[3px]">
                  {chatCount > 99 ? '99+' : chatCount}
                </span>
              )}
            </button>
          );
        })}

        {/* New Chat FAB */}
        <button
          onClick={handleNewChat}
          className="flex flex-col items-center justify-center gap-0.5
            min-w-[48px] min-h-[44px] px-2 py-1 rounded-[10px]
            transition-all duration-150 active:scale-90
            text-accent hover:text-accent2"
          title="New Chat"
        >
          <span className="w-7 h-7 rounded-full bg-accent flex items-center justify-center text-white shadow-[0_2px_8px_rgba(217,119,6,0.35)]">
            <IconPlus className="w-3.5 h-3.5" />
          </span>
        </button>
      </div>
    </nav>
  );
}
