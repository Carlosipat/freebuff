import { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { IconChat, IconProjects, IconArtifacts, IconNewChat, IconSettings } from './Icons';
import { PuterResourceBar } from '@/components/chat/PuterResourceBar';
import { QuotaCountdown } from '@/components/chat/QuotaCountdown';
import { FloatingMenu, FloatingMenuItem } from '@/components/FloatingMenu';
import { useLongPress } from '@/hooks/useLongPress';
import { useApp } from '@/context/AppContext';
import * as chatService from '@/services/chatService';


interface SidebarProps {
  open?: boolean;
  collapsed?: boolean;
  onToggle?: () => void;
  onToggleCollapse?: () => void;
  onNewChat?: () => void;
  onNavigate?: (view: string) => void;
  onSettings?: () => void;
  onSignOut?: () => void;
  currentView?: string;
  userName?: string;
  avatarUrl?: string;
}

export function Sidebar({
  open = false,
  collapsed = false,
  onToggle,
  onToggleCollapse,
  onNewChat,
  onNavigate,
  onSettings,
  onSignOut,
  currentView,
  userName,
  avatarUrl,
}: SidebarProps) {
  const { state, actions } = useApp();
  const { chats, settings } = state;
  const location = useLocation();
  const autoExpand = settings.sidebarAutoExpand !== false;
  const initials = (userName || 'G').slice(0, 2).toUpperCase();
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [hoveredSidebar, setHoveredSidebar] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const isDesktop = window.innerWidth >= 768;
  const [renameValue, setRenameValue] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [chatMenu, setChatMenu] = useState<{ chatId: string; x: number; y: number } | null>(null);
  const pressedChatRef = useRef<string | null>(null);
  const { handlers: pressHandlers, consume: consumePress, firedRef: longPressFiredRef } = useLongPress((point) => {
    const chatId = pressedChatRef.current;
    if (chatId) setChatMenu({ chatId, x: point.x, y: point.y });
  });

  useEffect(() => {
    if (renamingId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renamingId]);

  // Sync parent collapsed state on desktop hover enter/leave (only when autoExpand is enabled)
  // Include collapsed in deps so the effect always reads the latest collapsed state
  useEffect(() => {
    if (!isDesktop || !onToggleCollapse || !autoExpand) return;
    if (hoveredSidebar && collapsed) {
      onToggleCollapse();
    } else if (!hoveredSidebar && !collapsed) {
      onToggleCollapse();
    }
  }, [hoveredSidebar, autoExpand, collapsed, onToggleCollapse]);

  // Separate starred and unstarred chats, sort by updatedAt descending
  const pinned = chats.filter(c => c.starred).sort((a, b) => b.updatedAt - a.updatedAt);
  const recents = chats.filter(c => !c.starred).sort((a, b) => b.updatedAt - a.updatedAt);

  function handleSelectChat(sessionId: string) {
    // When incognito is active, block navigation to normal chat sessions
    if (state.settings.incognito) {
      actions.showToast('Disable incognito mode to access regular conversations', 'info');
      return;
    }
    // Navigate to the chat URL — the ChatViewWrapper will pick up the :id param and load the session
    window.history.pushState(null, '', `/chat/${sessionId}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.dispatchEvent(new CustomEvent('retrai-select-chat', { detail: { sessionId } }));
    if (window.innerWidth <= 1024) onToggle?.();
  }

  async function handleDeleteChat(e: React.MouseEvent | undefined, sessionId: string) {
    e?.stopPropagation();
    const chat = chats.find(c => c.id === sessionId);
    const title = chat?.title || 'this chat';
    if (!confirm(`Delete "${title}"?`)) return;
    try {
      await chatService.deleteSession(sessionId);
      await actions.loadChats();
      window.dispatchEvent(new CustomEvent('retrai-chat-deleted'));
      window.dispatchEvent(new CustomEvent('retrai-request-new-chat'));
      actions.showToast('Chat deleted', 'success');
    } catch {
      actions.showToast('Failed to delete chat', 'error');
    }
  }

  function handleStartRename(e: React.MouseEvent | undefined, sessionId: string, title: string) {
    e?.stopPropagation();
    setRenamingId(sessionId);
    setRenameValue(title);
  }

  async function handleFinishRename(sessionId: string) {
    const newTitle = renameValue.trim();
    if (!newTitle || !renamingId) {
      setRenamingId(null);
      return;
    }
    try {
      await chatService.renameSession(sessionId, newTitle);
      await actions.loadChats();
      setRenamingId(null);
      actions.showToast('Chat renamed', 'success');
    } catch {
      actions.showToast('Failed to rename chat', 'error');
      setRenamingId(null);
    }
  }

  async function handleToggleStar(e: React.MouseEvent | undefined, sessionId: string) {
    e?.stopPropagation();
    try {
      const nowStarred = await chatService.toggleFavorite(sessionId);
      await actions.loadChats();
      actions.showToast(nowStarred ? 'Chat favorited' : 'Chat unfavorited', 'success');
    } catch {
      actions.showToast('Failed to update favorite', 'error');
    }
  }

  /** Handle clicking an incognito session from the sidebar */
  function handleSelectIncognitoChat(sessionId: string) {
    // Save current session's messages to cache before switching
    const currentId = chatService.getCurrentSessionId();
    if (currentId && currentId !== sessionId) {
      chatService.saveIncognitoSession(currentId);
    }

    // Load the target incognito session's cached messages
    const cachedMessages = chatService.getIncognitoSession(sessionId);
    chatService.loadCachedMessages(sessionId, cachedMessages);

    actions.setActiveIncognitoTab(sessionId);
    chatService.setCurrentSessionId(sessionId);

    // Navigate and dispatch select event
    window.history.pushState(null, '', `/chat/${sessionId}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.dispatchEvent(new CustomEvent('retrai-select-chat', { detail: { sessionId } }));
    if (window.innerWidth <= 1024) onToggle?.();
  }

  const navItems: Array<{ view: string; label: string; icon: React.ReactNode }> = [
    { view: 'chat', label: 'Chats', icon: <IconChat className="w-[19px] h-[19px]" /> },
    { view: 'projects', label: 'Projects', icon: <IconProjects className="w-[19px] h-[19px]" /> },
    { view: 'artifacts', label: 'Artifacts', icon: <IconArtifacts className="w-[19px] h-[19px]" /> },
  ];

  const currentSessionId = chatService.getCurrentSessionId();

  function renderChatRow(chat: (typeof chats)[number]) {
    const isActive = chat.id === currentSessionId;
    const isRenaming = renamingId === chat.id;
    return (
      <div
        key={chat.id}
        className={`flex items-center gap-2.5 px-3 py-2.5 mx-2 rounded-[10px] cursor-pointer transition-colors group/chat ${
          isActive
            ? 'bg-bg-3 text-text'
            : 'text-text2 hover:bg-bg-3/60 hover:text-text'
        }`}
        onClick={() => {
          if (consumePress()) return;
          handleSelectChat(chat.id);
        }}
        {...pressHandlers}
        onPointerDown={(e) => {
          pressedChatRef.current = chat.id;
          pressHandlers.onPointerDown(e);
        }}
        onPointerUp={(e) => {
          pressHandlers.onPointerUp(e);
          if (longPressFiredRef.current) {
            e.preventDefault();
            e.stopPropagation();
          }
          pressedChatRef.current = null;
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          setChatMenu({ chatId: chat.id, x: e.clientX, y: e.clientY });
        }}
      >
        <IconChat className="w-[17px] h-[17px] shrink-0 text-text3" />

        {/* Title / Rename input */}
        <div className="flex-1 min-w-0">
          {isRenaming ? (
            <input
              ref={renameInputRef}
              className="w-full bg-bg-3 border border-border2 rounded-[6px] px-1.5 py-0.5 text-[13px] text-text outline-none"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={() => handleFinishRename(chat.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleFinishRename(chat.id);
                } else if (e.key === 'Escape') {
                  setRenamingId(null);
                }
              }}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <div className="text-[14px] font-medium overflow-hidden whitespace-nowrap text-ellipsis">
              {chat.title}
            </div>
          )}
        </div>

        {/* Actions (visible on hover) */}
        {!isRenaming && (
          <div
            className="hidden md:flex gap-0.5 opacity-0 group-hover/chat:opacity-100 transition-all duration-200 flex-shrink-0"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              className={`w-6 h-6 rounded-[5px] flex items-center justify-center transition-all duration-150 active:scale-90 ${
                chat.starred
                  ? 'text-accent'
                  : 'text-text3 hover:bg-bg-4 hover:text-text'
              }`}
              onClick={(e) => handleToggleStar(e, chat.id)}
              title={chat.starred ? 'Unpin' : 'Pin'}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
              </svg>
            </button>
            <button
              className="w-6 h-6 rounded-[5px] flex items-center justify-center text-text3 hover:bg-bg-4 hover:text-text transition-all duration-150 active:scale-90"
              onClick={(e) => handleStartRename(e, chat.id, chat.title)}
              title="Rename"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" />
              </svg>
            </button>
            <button
              className="w-6 h-6 rounded-[5px] flex items-center justify-center text-text3 hover:bg-[rgba(239,68,68,0.15)] hover:text-danger transition-all duration-150 active:scale-90"
              onClick={(e) => handleDeleteChat(e, chat.id)}
              title="Delete"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
              </svg>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="relative shrink-0"
      onMouseEnter={() => isDesktop && autoExpand && setHoveredSidebar(true)}
      onMouseLeave={() => isDesktop && autoExpand && setHoveredSidebar(false)}
    >
      {/* Backdrop for drawer overlay */}
      {open && (
        <div
          className="fixed inset-0 bg-black/50 z-[599] backdrop-blur-sm"
          onClick={onToggle}
        />
      )}

      <aside
        className={`fixed left-0 top-0 h-full z-[600] bg-bg-2 border-r border-border flex flex-col overflow-hidden transition-transform duration-[0.3s] ease-[cubic-bezier(.4,0,.2,1)] shadow-[4px_0_24px_rgba(0,0,0,0.4)]
          ${open ? 'translate-x-0' : 'translate-x-[-100%]'}`}
        style={{
          width: 'min(85vw, 320px)',
          minWidth: 'min(85vw, 320px)',
        } as React.CSSProperties}
      >
        {/* Header section — brand + nav */}
        <div className="px-2.5 pt-4 pb-1 flex-shrink-0">
          {/* Brand */}
          <div className="px-3 pb-1">
            <span className="text-[23px] font-semibold tracking-[-0.02em] text-text">
              Retrai
            </span>
          </div>

          {/* Nav items */}
          <nav className="mt-3 flex flex-col gap-0.5">
            <button
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-[15.5px] font-medium transition-colors duration-150 text-accent hover:bg-bg-3/60"
              onClick={() => {
                onNewChat?.();
                if (window.innerWidth < 768) onToggle?.();
              }}
              title="New Chat (⌘N)"
            >
              <span className="flex-shrink-0"><IconNewChat className="w-[19px] h-[19px]" /></span>
              <span>New Chat</span>
            </button>
            {navItems.map((item) => {
              const to = item.view === 'chat' ? '/conversations' : `/${item.view}`;
              const isActive = location.pathname === to ||
                (item.view === 'chat' && (location.pathname.startsWith('/chat') || location.pathname === '/'));
              return (
                <Link
                  key={item.view}
                  to={to}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-[15.5px] font-medium transition-colors duration-150 ${
                    isActive
                      ? 'bg-bg-3 text-text'
                      : 'text-text2 hover:bg-bg-3/60 hover:text-text'
                  }`}
                  onClick={() => {
                    if (window.innerWidth < 768) onToggle?.();
                  }}
                >
                  <span className="flex-shrink-0">{item.icon}</span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Chat list in sidebar */}
        <div className="flex flex-col flex-1 overflow-hidden">
          {/* Guest banner — sign in prompt */}
          {state.isGuest && (
            <div className="px-2.5 pt-3">
              <div className="rounded-[10px] bg-bg-3/70 px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="text-accent shrink-0">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
                  </svg>
                  <span className="text-[12px] text-text2 leading-relaxed">
                    Sign in to save your conversations
                  </span>
                </div>
                <button
                  className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-medium text-accent hover:text-accent2 transition-colors"
                  onClick={async () => {
                    await actions.signIn();
                    if (window.innerWidth < 768) onToggle?.();
                  }}
                >
                  Sign in
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                  </svg>
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto overflow-x-hidden mt-3">
            {chats.length === 0 && (
              <div className="px-5 py-8 text-center">
                <div className="text-[13px] text-text2 font-medium mb-1">No conversations yet</div>
                <div className="text-[11px] text-text3 leading-relaxed">
                  Start a new chat to begin
                </div>
              </div>
            )}

            {/* Pinned */}
            {pinned.length > 0 && (
              <>
                <button
                  className="w-full flex items-center justify-between px-4 pt-1 pb-1.5 text-[12px] font-medium text-text3 hover:text-text2 transition-colors"
                  onClick={() => setPinnedOpen(v => !v)}
                >
                  <span>Pinned</span>
                  <svg
                    className={`transition-transform duration-200 ${pinnedOpen ? '' : '-rotate-90'}`}
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="m18 15-6-6-6 6" />
                  </svg>
                </button>
                {pinnedOpen && pinned.map(renderChatRow)}
              </>
            )}

            {/* Recents */}
            {recents.length > 0 && (
              <div className="px-4 pt-4 pb-1.5 text-[12px] font-medium text-text3">
                Recents
              </div>
            )}
            {recents.map(renderChatRow)}

            {/* ── Incognito Sessions ── */}
            {state.incognitoSessions.length > 0 && (
              <>
                <div className="px-4 pt-4 pb-1.5 flex items-center gap-2 text-[12px] font-medium text-[#f97316]/80">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                  </svg>
                  <span>Incognito</span>
                </div>
                {state.incognitoSessions.map(({ sessionId, title }) => {
                  const isActive = sessionId === currentSessionId;
                  return (
                    <div
                      key={sessionId}
                      className={`flex items-center gap-2.5 px-3 py-2.5 mx-2 rounded-[10px] cursor-pointer transition-colors group/incognito ${
                        isActive
                          ? 'bg-[rgba(249,115,22,0.12)] text-text border border-[rgba(249,115,22,0.2)]'
                          : 'text-text3 hover:bg-[rgba(249,115,22,0.06)] hover:text-text2 border border-transparent'
                      }`}
                      onClick={() => handleSelectIncognitoChat(sessionId)}
                    >
                      {/* Incognito eye icon */}
                      <svg
                        width="17"
                        height="17"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.8}
                        className="shrink-0 text-[#f97316]"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                      </svg>

                      {/* Title */}
                      <div className="flex-1 min-w-0">
                        <div className="text-[14px] font-medium overflow-hidden whitespace-nowrap text-ellipsis">
                          {title}
                        </div>
                      </div>

                      {/* Incognito badge */}
                      <span className="text-[9px] px-1.5 py-0.5 rounded-[3px] bg-[rgba(249,115,22,0.1)] text-[#f97316]/70 font-medium shrink-0">
                        Private
                      </span>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>

        {/* Puter Resources (collapsed item) */}
        <div className="px-2 pb-2">
          <PuterResourceBar />
        </div>

        {/* Bottom — user profile, settings & new chat */}
        <div className="px-2.5 py-3 border-t border-border flex-shrink-0">
          <div className="flex items-center gap-2">
            {/* User info / Settings trigger */}
            <div
              className="w-8 h-8 rounded-full bg-accent flex items-center justify-center font-bold text-[11px] text-white cursor-pointer hover:opacity-85 transition-opacity flex-shrink-0 overflow-hidden"
              onClick={onSettings}
              title="Settings"
            >
              {avatarUrl ? (
                <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                initials
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-semibold text-text overflow-hidden whitespace-nowrap text-ellipsis">
                {userName || 'Guest'}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-text3">
                <span>Free Plan</span>
                {state.quotaCountdown && (
                  <>
                    <span className="text-text3/40">·</span>
                    <QuotaCountdown
                      hasApiData={state.quotaCountdown.hasApiData}
                      creditsUsed={state.quotaCountdown.creditsUsed}
                      creditsTotal={state.quotaCountdown.creditsTotal}
                      initialMsUntilReset={state.quotaCountdown.msUntilReset}
                    />
                  </>
                )}
              </div>
            </div>

            {/* Settings button */}
            <button
              className="w-8 h-8 rounded-full flex items-center justify-center text-text2 bg-bg-3 hover:bg-bg-4 hover:text-text transition-colors flex-shrink-0"
              onClick={onSettings}
              title="Settings"
            >
              <IconSettings className="w-[16px] h-[16px]" />
            </button>

          </div>
        </div>
      </aside>

      {/* Collapse toggle button — only on mobile/tablet */}
      {open && onToggleCollapse && !isDesktop && (
        <button
          onClick={onToggleCollapse}
          className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 z-10 w-6 h-6 rounded-full bg-bg-2 border border-border flex items-center justify-center text-text3 hover:text-text hover:border-border2 transition-all duration-150 shadow-sm active:scale-90 group"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <svg
            className={`w-3 h-3 transition-all duration-300 ${collapsed ? 'rotate-180' : ''} group-hover:scale-110`}
            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="m15.75 19.5-7.5-7.5 7.5-7.5" />
          </svg>
        </button>
      )}

      {/* Long-press / right-click menu for a chat row */}
      {chatMenu && (() => {
        const chat = chats.find((c) => c.id === chatMenu.chatId);
        if (!chat) return null;
        const close = () => setChatMenu(null);
        return (
          <FloatingMenu x={chatMenu.x} y={chatMenu.y} onClose={close}>
            <FloatingMenuItem
              label={chat.starred ? 'Unpin' : 'Pin'}
              onClick={() => { close(); handleToggleStar(undefined, chat.id); }}
              icon={
                <svg viewBox="0 0 24 24" fill={chat.starred ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
                </svg>
              }
            />
            <FloatingMenuItem
              label="Rename"
              onClick={() => { close(); handleStartRename(undefined, chat.id, chat.title); }}
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" />
                </svg>
              }
            />
            <div className="my-1 h-px bg-border mx-2" />
            <FloatingMenuItem
              label="Delete"
              danger
              onClick={() => { close(); handleDeleteChat(undefined, chat.id); }}
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                </svg>
              }
            />
          </FloatingMenu>
        );
      })()}
    </div>
  );
}
