import { useRef, useState, useEffect, useCallback } from 'react';
import { useApp } from '@/context/AppContext';
import * as chatService from '@/services/chatService';
import { saveHackingSession } from '@/services/hackSessionService';
import { getUid } from '@/services/authService';


export function IncognitoTabBar() {
  const { state, actions } = useApp();
  const { incognitoSessions, activeIncognitoTab } = state;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [dragOverSessionId, setDragOverSessionId] = useState<string | null>(null);
  const dragSessionRef = useRef<string | null>(null);


  // Listen for auto-rename events from chatService (first message updates the tab title)
  useEffect(() => {
    const handler = (e: CustomEvent) => {
      const { sessionId, title } = e.detail;
      if (sessionId && title) {
        actions.renameIncognitoTab(sessionId, title);
      }
    };
    window.addEventListener('retrai-incognito-rename', handler as unknown as EventListener);
    return () => window.removeEventListener('retrai-incognito-rename', handler as unknown as EventListener);
  }, [actions]);

  const handleSelectTab = (sessionId: string) => {
    // Save current session's messages before switching
    const currentId = chatService.getCurrentSessionId();
    if (currentId && currentId !== sessionId) {
      chatService.saveIncognitoSession(currentId);
    }

    // Load the target session's messages (will be empty if new tab)
    const cachedMessages = chatService.getIncognitoSession(sessionId);
    chatService.loadCachedMessages(sessionId, cachedMessages);

    actions.setActiveIncognitoTab(sessionId);
    chatService.setCurrentSessionId(sessionId);
    window.dispatchEvent(new CustomEvent('retrai-select-chat', { detail: { sessionId } }));
  };

  const handleCloseTab = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();

    // Save current session messages to cache before modifying anything
    const currentId = chatService.getCurrentSessionId();
    if (currentId) {
      chatService.saveIncognitoSession(currentId);
    }

    const remaining = incognitoSessions.filter(s => s.sessionId !== sessionId);

    if (remaining.length === 0) {
      // Last tab — AUTO-SAVE all incognito sessions to KV BEFORE deleting from cache.
      // This ensures conversations are preserved under Settings → Privacy → Incognito Chats.
      // The save must happen BEFORE deleteIncognitoSession because that removes from cache.
      const uid = getUid();
      if (uid && uid !== 'guest') {
        for (const { sessionId: sid, title } of incognitoSessions) {
          // For the current session, messages are freshly saved in _currentMessages;
          // for other sessions, they're in the incognito session cache (still intact here).
          const messages = chatService.getIncognitoSession(sid);
          if (messages.length > 0) {
            try {
              await saveHackingSession(sid, title || 'Incognito session', messages, Date.now());
            } catch { /* ignore */ }
          }
        }
      }

      // Now safe to delete from cache and disable incognito
      chatService.deleteIncognitoSession(sessionId);
      chatService.clearAllIncognitoSessions();
      await actions.saveSetting('incognito', false);
      chatService.setIncognito(false);
      actions.clearIncognitoSessions();
      actions.showToast('Incognito sessions saved to Privacy settings', 'info');
    } else {
      // Non-last tab: delete from cache only — sessions remain in cache for later recall
      chatService.deleteIncognitoSession(sessionId);
      actions.removeIncognitoSession(sessionId);

      // If closing the active tab, switch to nearest neighbor
      if (sessionId === activeIncognitoTab) {
        const closedIdx = incognitoSessions.findIndex(s => s.sessionId === sessionId);
        const nextIdx = Math.min(closedIdx, remaining.length - 1);
        const nextSession = remaining[nextIdx];
        // Load the cached messages for the next session
        const cachedMessages = chatService.getIncognitoSession(nextSession.sessionId);
        chatService.loadCachedMessages(nextSession.sessionId, cachedMessages);
        actions.setActiveIncognitoTab(nextSession.sessionId);
        chatService.setCurrentSessionId(nextSession.sessionId);
        window.dispatchEvent(new CustomEvent('retrai-select-chat', { detail: { sessionId: nextSession.sessionId } }));
      }
    }
  };

  const handleNewTab = async () => {
    // Save current session's messages before creating a new one
    const currentId = chatService.getCurrentSessionId();
    if (currentId) {
      chatService.saveIncognitoSession(currentId);
    }

    chatService.setIncognito(true);
    const session = await chatService.createSession();
    // Restore any cached messages for this session (important when switching back)
    const cached = chatService.getIncognitoSession(session.id);
    if (cached.length > 0) {
      chatService.loadCachedMessages(session.id, cached);
    }
    actions.addIncognitoSession({ sessionId: session.id, title: session.title || 'New Chat' });
    actions.setActiveIncognitoTab(session.id);
    window.dispatchEvent(new CustomEvent('retrai-new-chat', { detail: { sessionId: session.id } }));

    // Scroll the tab list to the end so the new tab is visible
    setTimeout(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollLeft = scrollContainerRef.current.scrollWidth;
      }
    }, 0);
  };



  // Auto-save is handled automatically on tab switch and incognito disable —
  // no manual save button needed.

  return (
    <div className="flex items-center h-[36px] bg-bg-2 border-b border-border pl-2 overflow-hidden flex-shrink-0 select-none">
      <div
        ref={scrollContainerRef}
        className="flex items-center gap-px overflow-x-auto overflow-y-hidden scrollbar-none h-full"
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        {incognitoSessions.map(({ sessionId, title }) => (
          <div
            key={sessionId}
            draggable={incognitoSessions.length > 1}
            onDragStart={(e) => {
              dragSessionRef.current = sessionId;
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', sessionId);
              // Slight delay so the drag ghost shows the current style
              requestAnimationFrame(() => {
                (e.target as HTMLElement).classList.add('opacity-40');
              });
            }}
            onDragEnd={(e) => {
              dragSessionRef.current = null;
              setDragOverSessionId(null);
              (e.target as HTMLElement).classList.remove('opacity-40');
            }}
            onDragEnter={(e) => {
              e.preventDefault();
              // Update indicator on enter (fires once, unlike onDragOver which fires continuously)
              if (dragSessionRef.current !== sessionId) {
                setDragOverSessionId(sessionId);
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
            }}
            onDragLeave={(e) => {
              // Clear indicator when leaving this tab element
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDragOverSessionId(null);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              const draggedId = dragSessionRef.current;
              setDragOverSessionId(null);

              if (!draggedId || draggedId === sessionId) return;

              // Reorder the sessions array
              const sessions = [...incognitoSessions];
              const fromIdx = sessions.findIndex(s => s.sessionId === draggedId);
              const toIdx = sessions.findIndex(s => s.sessionId === sessionId);
              if (fromIdx === -1 || toIdx === -1) return;

              const [moved] = sessions.splice(fromIdx, 1);
              sessions.splice(toIdx, 0, moved);
              actions.reorderIncognitoSessions(sessions);
            }}
            className={`group/tab relative flex items-center gap-1.5 px-2.5 h-full text-[12px] cursor-pointer transition-all whitespace-nowrap shrink-0 min-w-0 max-w-[160px] border-b-[2px] select-none ${
              sessionId === activeIncognitoTab
                ? 'bg-bg text-text border-[#f97316]'
                : 'bg-transparent text-text3 hover:text-text2 border-transparent hover:border-text3/20'
            } ${
              dragOverSessionId === sessionId && dragSessionRef.current !== sessionId
                ? 'border-l-[3px] border-l-accent pl-[7px]'
                : ''
            }`}
            onClick={() => handleSelectTab(sessionId)}
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="shrink-0 text-[#f97316]">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
            </svg>
            <span className="truncate">{title}</span>
            <button
              className="ml-0.5 w-4 h-4 rounded-[3px] flex items-center justify-center opacity-0 group-hover/tab:opacity-100 hover:bg-bg-4 hover:text-text transition-all shrink-0"
              onClick={(e) => handleCloseTab(sessionId, e)}
              title="Close tab"
            >
              <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        ))}
        {/* + button sticks to the right of the last tab */}
        <button
          className="w-[26px] h-[26px] rounded-[6px] flex items-center justify-center text-[#f97316] hover:bg-[rgba(251,146,60,0.15)] transition-all shrink-0 ml-0.5 active:scale-90"
          onClick={handleNewTab}
          title="New incognito tab"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
        </button>
      </div>
    </div>
  );
}
