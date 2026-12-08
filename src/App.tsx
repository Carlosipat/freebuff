import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import { useApp } from '@/context/AppContext';
import { Sidebar } from '@/components/Sidebar';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Topbar } from '@/components/Topbar';
const LoginView = lazy(() => import('@/features/auth/LoginView').then(m => ({ default: m.LoginView })));
const ChatView = lazy(() => import('@/features/chat/ChatView').then(m => ({ default: m.ChatView })));
const ConversationsView = lazy(() => import('@/features/conversations/ConversationsView').then(m => ({ default: m.ConversationsView })));
const SettingsView = lazy(() => import('@/features/settings/SettingsView').then(m => ({ default: m.SettingsView })));
const ToolsReference = lazy(() => import('@/features/tools/ToolsReference').then(m => ({ default: m.ToolsReference })));
const DocumentsView = lazy(() => import('@/features/documents/DocumentsView').then(m => ({ default: m.DocumentsView })));
const ArtifactsView = lazy(() => import('@/features/artifacts/ArtifactsView').then(m => ({ default: m.ArtifactsView })));
const ArtifactPanel = lazy(() => import('@/features/artifacts/ArtifactPanel').then(m => ({ default: m.ArtifactPanel })));
import * as artifactService from '@/services/artifactService';
import { getUid } from '@/services/authService';
const ProjectsView = lazy(() => import('@/features/projects/ProjectsView').then(m => ({ default: m.ProjectsView })));
const LivePreviewView = lazy(() => import('@/features/live-preview/LivePreviewView').then(m => ({ default: m.LivePreviewView })));
const OnboardingModal = lazy(() => import('@/features/onboarding/OnboardingModal').then(m => ({ default: m.OnboardingModal })));
import { SearchModal } from '@/components/SearchModal';
import { ShareModal } from '@/components/ShareModal';
import { ShortcutsModal } from '@/components/ShortcutsModal';
import { ToastContainer } from '@/components/ToastContainer';
import { IncognitoTabBar } from '@/components/IncognitoTabBar';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { initPuter } from '@/services/puter';
const FileManager = lazy(() => import('@/features/storage/FileManager').then(m => ({ default: m.FileManager })));

const ImageStudio = lazy(() => import('@/features/imagestudio/ImageStudio').then(m => ({ default: m.ImageStudio })));
const ZipModifier = lazy(() => import('@/features/zipmodifier/ZipModifier').then(m => ({ default: m.ZipModifier })));
import * as authService from '@/services/authService';
import * as chatService from '@/services/chatService';
import { saveHackingSession } from '@/services/hackSessionService';
import { isHackingMode, setHackingMode } from '@/services/hackProxyService';
import type { ViewType } from '@/types';
import { applyTheme, applyAccentColor } from '@/utils/helpers';

function LoadingScreen() {
  return (
    <div className="fixed inset-0 bg-bg flex items-center justify-center z-[9999]">
      <div className="text-center">
        <div className="w-[54px] h-[54px] bg-accent rounded-[14px] flex items-center justify-center font-extrabold text-[24px] text-white mx-auto mb-4 overflow-hidden">
          <img src="/icon-192.png" className="w-full h-full object-cover rounded-[12px]" alt="Retrai" />
        </div>
        <div className="flex items-center justify-center gap-1">
          <span className="w-2 h-2 rounded-full bg-accent animate-blink" />
          <span className="w-2 h-2 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.2s' }} />
          <span className="w-2 h-2 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.4s' }} />
        </div>
      </div>
    </div>
  );
}

function PageLoader() {
  return (
    <div className="flex-1 flex items-center justify-center bg-bg min-h-[200px]">
      <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

/** Wraps ChatView to read :id from the URL and load that session */
function ChatViewWrapper() {
  const { id } = useParams();
  const { state, actions } = useApp();
  const prevIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (id && id !== prevIdRef.current) {
      // When incognito is active, block navigation to normal chat sessions via URL
      if (state.settings.incognito) {
        prevIdRef.current = id;
        actions.showToast('Disable incognito mode to access regular conversations', 'info');
        // Navigate back to /chat without a session ID
        window.history.pushState(null, '', '/chat');
        return;
      }
      prevIdRef.current = id;
      // Navigate to the chat via event
      chatService.setCurrentSessionId(id);
      window.dispatchEvent(new CustomEvent('retrai-select-chat', { detail: { sessionId: id } }));
    } else if (!id) {
      prevIdRef.current = undefined;
    }
  }, [id, state.settings.incognito, actions]);

  return <ChatView />;
}

function MainLayout() {
  const { state, actions } = useApp();
  const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth >= 768);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(window.innerWidth <= 1280);
  const [searchOpen, setSearchOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);


  const newChatPendingRef = useRef(false);
  const previousViewRef = useRef<ViewType>('chat');
  const [displayedView, setDisplayedView] = useState<ViewType>(state.currentView);
  const [animState, setAnimState] = useState<'idle' | 'exiting' | 'entering'>('idle');
  const pendingViewRef = useRef<ViewType>(state.currentView);
  const navigateTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const animEffectMountedRef = useRef(false);
  const [incognitoVisible, setIncognitoVisible] = useState(false);
  const prevIncognitoRef = useRef(false);
  const incognitoOn = state.settings.incognito ?? false;
  // Hide incognito bar when viewing settings
  const showIncognitoBar = incognitoOn && state.currentView !== 'settings';

  useEffect(() => {
    const wasOn = prevIncognitoRef.current;
    prevIncognitoRef.current = incognitoOn;

    if (incognitoOn && !wasOn) {
      setIncognitoVisible(true);
    } else if (!incognitoOn && wasOn) {
      const timer = setTimeout(() => setIncognitoVisible(false), 180);
      return () => clearTimeout(timer);
    }
  }, [incognitoOn]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => clearTimeout(navigateTimerRef.current);
  }, []);

  // Handle external view changes (browser back/forward) — animate entrance
  useEffect(() => {
    if (!animEffectMountedRef.current) {
      animEffectMountedRef.current = true;
      return;
    }
    if (animState !== 'idle') return;
    if (state.currentView === displayedView) return;

    setDisplayedView(state.currentView);
    setAnimState('entering');
    const timer = setTimeout(() => setAnimState('idle'), 350);
    return () => clearTimeout(timer);
  }, [state.currentView]);

  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const panelResizingRef = useRef(false);
  const [panelWidth, setPanelWidth] = useState(state.artifactPanelWidth);

  // Sync panel width with context
  useEffect(() => {
    setPanelWidth(state.artifactPanelWidth);
  }, [state.artifactPanelWidth]);

  // Listen for artifact panel open events from ChatView (mid-stream artifact detection)
  useEffect(() => {
    const handler = (e: CustomEvent) => {
      const { artifact } = e.detail;
      if (artifact) {
        actions.openArtifactPanel(artifact);
      }
    };
    window.addEventListener('retrai-show-artifact-panel', handler as unknown as EventListener);
    return () => window.removeEventListener('retrai-show-artifact-panel', handler as unknown as EventListener);
  }, [actions]);



  // Listen for navigation to live preview from artifact panel
  useEffect(() => {
    const handler = (e: CustomEvent) => {
      // Pass artifact data via global so LivePreviewView can hydrate on mount
      if (e.detail) {
        (window as any).__retraiLivePreviewPayload = e.detail;
      }
      actions.navigate('preview');
    };
    window.addEventListener('retrai-navigate-preview', handler as unknown as EventListener);
    return () => window.removeEventListener('retrai-navigate-preview', handler as unknown as EventListener);
  }, [actions]);



  // Resize logic for the artifact panel drag handle
  const handlePanelResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    panelResizingRef.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!panelResizingRef.current) return;
      const appRect = document.getElementById('app')?.getBoundingClientRect();
      if (!appRect) return;
      // Panel right edge = total width - mouse X from left of #app
      const rightEdge = appRect.width;
      const panelRight = rightEdge - (e.clientX - appRect.left);
      const minWidth = 320;
      const maxWidth = rightEdge * 0.6;
      const newWidth = Math.min(Math.max(panelRight, minWidth), maxWidth);
      setPanelWidth(newWidth);
    };
    const handleMouseUp = () => {
      if (panelResizingRef.current) {
        panelResizingRef.current = false;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        // Commit the width to context
        const el = document.getElementById('artifact-panel-container');
        if (el) {
          actions.setArtifactPanelWidth(el.offsetWidth);
        }
      }
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [actions]);

  const handleClosePanel = useCallback(() => {
    actions.closeArtifactPanel();
  }, [actions]);

  const handleDeleteArtifact = useCallback(async (id: string) => {
    const uid = getUid();
    try {
      const entry = state.artifacts.find(a => a.id === id);
      if (entry) {
        await artifactService.deleteArtifact(uid, entry.id, entry.filename);
        actions.loadArtifacts();
      }
    } catch (e) {
      console.error('Failed to delete artifact:', e);
    }
    handleClosePanel();
    actions.showToast('Artifact deleted', 'success');
  }, [state.artifacts, actions, handleClosePanel]);

  // Responsive sidebar toggle + mobile detection
  useEffect(() => {
    const handleResize = () => {
      setSidebarOpen(window.innerWidth >= 768);
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Swipe gesture for sidebar close on mobile (50px threshold)
  // Listens on the sidebar <aside> element for left-to-right swipe
  useEffect(() => {
    if (!isMobile) return;
    const sidebar = document.querySelector('aside');
    if (!sidebar) return;
    let touchStartX = 0;
    let touchStartY = 0;
    const onTouchStart = (e: Event) => {
      const te = e as TouchEvent;
      touchStartX = te.touches[0].clientX;
      touchStartY = te.touches[0].clientY;
    };
    const onTouchEnd = (e: Event) => {
      const te = e as TouchEvent;
      const dx = te.changedTouches[0].clientX - touchStartX;
      const dy = te.changedTouches[0].clientY - touchStartY;
      // Only treat as swipe if horizontal movement > 50px and significantly more than vertical
      if (dx > 50 && Math.abs(dx) > Math.abs(dy) * 2) {
        setSidebarOpen(false);
      }
    };
    sidebar.addEventListener('touchstart', onTouchStart, { passive: true });
    sidebar.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      sidebar.removeEventListener('touchstart', onTouchStart);
      sidebar.removeEventListener('touchend', onTouchEnd);
    };
  }, [isMobile]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+N / Cmd+N to create new chat
      if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('retrai-request-new-chat'));
        return;
      }

      // Ctrl+K / Cmd+K to open search
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      // Ctrl+B / Cmd+B to toggle sidebar collapse
      if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
        e.preventDefault();
        if (window.innerWidth < 768) {
          setSidebarOpen(prev => !prev);
        } else {
          setSidebarCollapsed(prev => !prev);
        }
        return;
      }
      // Ctrl+/ or Cmd+/ to open shortcuts overlay
      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const titleMap: Record<string, string> = {
    conversations: 'Conversations',
    projects: 'Projects',
    tools: 'Tool Reference',
    artifacts: 'Artifacts',
    preview: 'Live Preview',
    settings: 'Settings',
    files: 'Puter Files',
    imagestudio: 'Image Studio',
    zipmodifier: 'ZIP Modifier',
  };

  const topbarTitle = state.currentView === 'chat'
    ? state.chats.find(c => c.id === chatService.getCurrentSessionId())?.title || ''
    : titleMap[state.currentView] || '';

  const handleNavigate = useCallback((view: string) => {
    const viewTyped = view as ViewType;
    if (viewTyped === displayedView) return;

    clearTimeout(navigateTimerRef.current);

    // Close sidebar immediately on mobile (no delay)
    if (window.innerWidth < 768) setSidebarOpen(false);

    // Start exit animation on current view
    pendingViewRef.current = viewTyped;
    setAnimState('exiting');

    // After exit, navigate to the new view and start enter animation
    navigateTimerRef.current = setTimeout(() => {
      actions.navigate(viewTyped);
      setDisplayedView(viewTyped);
      setAnimState('entering');

      // After enter, return to idle
      navigateTimerRef.current = setTimeout(() => {
        setAnimState('idle');
      }, 250);
    }, 150);
  }, [actions, displayedView]);

  // ─── PWA Install Prompt ───
  const [installPrompt, setInstallPrompt] = useState<Event | null>(null);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const installPromptShownRef = useRef(false);

  // Listen for PWA install prompt (deferred — user must trigger via a UI element)
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Listen for online/offline events
  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      actions.showToast('Connection restored', 'success');
    };
    const handleOffline = () => {
      setIsOffline(true);
      actions.showToast('You are offline — cached content still available', 'info');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [actions]);

  // Handle PWA install dismissed
  useEffect(() => {
    // Clean up dismissed install prompt after 1 hour
    if (!installPrompt) return;
    const timer = setTimeout(() => setInstallPrompt(null), 3600000);
    return () => clearTimeout(timer);
  }, [installPrompt]);

  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = useCallback(async () => {
    setSigningOut(true);
    try {
      // Minimum 1.2s delay so the overlay is visible
      // actions.signOut() calls authService.signOut() internally
      await Promise.all([
        new Promise(resolve => setTimeout(resolve, 1200)),
        actions.signOut(),
      ]);
    } catch (err) {
      console.error('Sign out failed:', err);
      actions.showToast('Sign out failed', 'error');
    } finally {
      setSigningOut(false);
    }
  }, [actions]);

  // Clear newChatPending flag when user sends a message, selects an existing chat, or navigates away from the empty new chat
  useEffect(() => {
    const clearPending = () => {
      newChatPendingRef.current = false;
    };
    window.addEventListener('retrai-chat-used', clearPending);
    window.addEventListener('retrai-select-chat', clearPending);
    window.addEventListener('retrai-chat-deleted', clearPending);
    // Share the new-chat handler with ChatView's browser panel via event
    const handleBrowserNewChat = async () => {
      if (newChatPendingRef.current) {
        const existingId = chatService.getCurrentSessionId();
        if (existingId) {
          actions.navigate('chat');
          window.dispatchEvent(new CustomEvent('retrai-new-chat', { detail: { sessionId: existingId } }));
        }
        return;
      }
      newChatPendingRef.current = true;
      try {
        const session = await chatService.createSession();
        actions.navigate('chat');
        window.dispatchEvent(new CustomEvent('retrai-new-chat', { detail: { sessionId: session.id } }));
      } catch {
        newChatPendingRef.current = false;
        actions.showToast('Failed to create new chat', 'error');
      }
    };
    window.addEventListener('retrai-request-new-chat', handleBrowserNewChat);

    return () => {
      window.removeEventListener('retrai-chat-used', clearPending);
      window.removeEventListener('retrai-select-chat', clearPending);
      window.removeEventListener('retrai-chat-deleted', clearPending);
      window.removeEventListener('retrai-request-new-chat', handleBrowserNewChat);
    };
  }, [actions]);

  // Listen for sign-out requests from child components (e.g. SettingsView)
  useEffect(() => {
    const handler = () => handleSignOut();
    window.addEventListener('retrai-sign-out', handler);
    return () => window.removeEventListener('retrai-sign-out', handler);
  }, [handleSignOut]);

  return (
    <div id="app" className="flex h-screen overflow-hidden">
      {/* Mobile padding to account for bottom nav */}
      {isMobile && <div className="h-[56px] pb-[env(safe-area-inset-bottom,0px)] flex-shrink-0 md:hidden" />}
      <Sidebar
        open={sidebarOpen}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarOpen(!sidebarOpen)}
        onToggleCollapse={() => setSidebarCollapsed(prev => !prev)}
        onNewChat={async () => {
          // If there's already a pending empty chat, just navigate to it instead of creating another
          if (newChatPendingRef.current) {
            const existingId = chatService.getCurrentSessionId();
            if (existingId) {
              actions.navigate('chat');
              window.dispatchEvent(new CustomEvent('retrai-new-chat', { detail: { sessionId: existingId } }));
              if (window.innerWidth <= 1024) setSidebarOpen(false);
            }
            return;
          }
          newChatPendingRef.current = true;
          try {
            // Create a session but don't list it in sidebar until user sends a message
            // Sync incognito flag so createSession() skips index when incognito is on
            chatService.setIncognito(state.settings.incognito ?? false);
            const session = await chatService.createSession();
            actions.navigate('chat');
            window.dispatchEvent(new CustomEvent('retrai-new-chat', { detail: { sessionId: session.id } }));
            if (window.innerWidth <= 1024) setSidebarOpen(false);
          } catch {
            newChatPendingRef.current = false;
            actions.showToast('Failed to create new chat', 'error');
          }
        }}
        onNavigate={handleNavigate}
        onSettings={() => {
          const isAlreadyOnSettings = state.currentView === 'settings';
          if (isAlreadyOnSettings) {
            // Toggle back to the last visited panel (use handleNavigate for animation)
            handleNavigate(previousViewRef.current);
          } else {
            // Save current view and navigate to settings
            previousViewRef.current = state.currentView || 'chat';
            // Signal SettingsView to open the Account section when coming from profile
            sessionStorage.setItem('retrai-settings-section', 'account');
            handleNavigate('settings');
            if (window.innerWidth > 1024) setSidebarCollapsed(false);
          }
        }}
        onSignOut={handleSignOut}
        currentView={state.currentView}
        userName={state.settings.displayName || authService.getDisplayName()}
        avatarUrl={state.profilePicUrl || state.settings.avatarUrl}
      />
      <div id="main" className="flex-1 flex overflow-hidden">
        {/* Chat / Main content area */}
        <div className="flex-1 flex flex-col overflow-hidden relative min-w-0">
          <Topbar
            title={topbarTitle}
            sidebarExpanded={window.innerWidth < 768 ? sidebarOpen : !sidebarCollapsed}
            hideToggle={window.innerWidth > 1024 && state.settings.sidebarAutoExpand !== false}
            onToggleSidebar={() => {
              if (window.innerWidth < 768) {
                setSidebarOpen(prev => !prev);
              } else {
                setSidebarCollapsed(prev => !prev);
              }
            }}
            onSearch={() => setSearchOpen(true)}
            onShare={() => setShareOpen(true)}
            notificationsOn={state.settings.notificationsComplete ?? false}
            onToggleNotifications={() => {
              const next = !state.settings.notificationsComplete;
              actions.saveSetting('notificationsComplete', next);
              actions.showToast(next ? 'Notifications enabled' : 'Notifications disabled', 'success');
            }}
          incognitoOn={state.settings.incognito ?? false}
          retraiProOn={(state.settings.incognito ?? false) || isHackingMode()}
          onToggleIncognito={async () => {
            const currentlyOn = state.settings.incognito ?? false;
            const newValue = !currentlyOn;

            if (!newValue) {
              // Auto-save ALL incognito sessions before clearing (instead of deleting them)
              const hackSessions = chatService.getHackingSessionsForSave();
              for (const hs of hackSessions) {
                try {
                  await saveHackingSession(hs.sessionId, hs.title, hs.messages, hs.createdAt);
                } catch { /* ignore */ }
              }
              // Flush the current session's messages to the cache before iterating
              const currentId = chatService.getCurrentSessionId();
              if (currentId) {
                chatService.saveIncognitoSession(currentId);
              }

              // Also save any incognito sessions that aren't hacking-mode sessions
              const uid = getUid();
              if (uid && uid !== 'guest') {
                for (const { sessionId, title } of state.incognitoSessions) {
                  // Check if this was already saved as a hacking session
                  if (hackSessions.some(hs => hs.sessionId === sessionId)) continue;
                  const messages = chatService.getIncognitoSession(sessionId);
                  if (messages.length > 0) {
                    try {
                      await saveHackingSession(sessionId, title || 'Incognito session', messages, Date.now());
                    } catch { /* ignore */ }
                  }
                }
              }
              chatService.clearHackingSessionTracking();

              // Clear in-memory sessions but DON'T delete from KV — they're auto-saved above
              chatService.clearAllIncognitoSessions();
              actions.clearIncognitoSessions();
              await actions.loadChats();
              await actions.saveSetting('incognito', false);
              chatService.setIncognito(false);
              setHackingMode(false);
              const totalSaved = hackSessions.length + (state.incognitoSessions.length - hackSessions.length);
              if (totalSaved > 0) {
                actions.showToast(`🔒 ${totalSaved} incognito session(s) saved to Privacy settings`, 'info');
              } else {
                actions.showToast('Incognito mode disabled', 'info');
              }
            } else {
              // Turning incognito on: create first tab session
              chatService.setIncognito(true);
              try {
                const session = await chatService.createSession();
                actions.addIncognitoSession({ sessionId: session.id, title: session.title || 'New Chat' });
                actions.setActiveIncognitoTab(session.id);
                await actions.saveSetting('incognito', true);
                actions.navigate('chat');
                window.dispatchEvent(new CustomEvent('retrai-new-chat', { detail: { sessionId: session.id } }));
              } catch {
                actions.showToast('Failed to create incognito session', 'error');
              }
            }
          }}
          />
          {/* Incognito tab bar — animated height transition (hidden on settings) */}
          <div
            className={`${
              showIncognitoBar
                ? 'max-h-[40px] opacity-100 transition-all duration-[350ms] ease-out'
                : 'max-h-0 opacity-0 transition-all duration-[180ms] ease-in'
            } overflow-hidden min-h-0`}
          >          {incognitoVisible && state.currentView !== 'settings' && <IncognitoTabBar />}
        </div>


        <div key={displayedView} className={`flex-1 flex flex-col overflow-hidden ${
              animState === 'exiting' ? 'animate-pageExit' :
              animState === 'entering' ? 'animate-pageEnter' : ''
            }`}>
            <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Navigate to="/chat" replace />} />
              <Route path="/chat" element={<ErrorBoundary name="ChatView"><ChatViewWrapper /></ErrorBoundary>} />
              <Route path="/chat/:id" element={<ErrorBoundary name="ChatView"><ChatViewWrapper /></ErrorBoundary>} />
              <Route path="/conversations" element={<ErrorBoundary name="ConversationsView"><ConversationsView /></ErrorBoundary>} />
              <Route path="/settings" element={<ErrorBoundary name="SettingsView"><SettingsView /></ErrorBoundary>} />
              <Route path="/projects" element={<ErrorBoundary name="ProjectsView"><ProjectsView /></ErrorBoundary>} />
              <Route path="/projects/:id" element={<ErrorBoundary name="ProjectsView"><ProjectsView /></ErrorBoundary>} />
              <Route path="/tools" element={<ErrorBoundary name="ToolsReference"><ToolsReference /></ErrorBoundary>} />
                             <Route path="/artifacts" element={<ErrorBoundary name="ArtifactsView"><ArtifactsView /></ErrorBoundary>} />
               <Route path="/documents" element={<ErrorBoundary name="DocumentsView"><DocumentsView /></ErrorBoundary>} />

              <Route path="/preview" element={<ErrorBoundary name="LivePreviewView"><LivePreviewView /></ErrorBoundary>} />
              <Route path="/files" element={<ErrorBoundary name="FileManager"><FileManager /></ErrorBoundary>} />
              <Route path="/imagestudio" element={<ErrorBoundary name="ImageStudio"><ImageStudio /></ErrorBoundary>} />
              <Route path="/zipmodifier" element={<ErrorBoundary name="ZipModifier"><ZipModifier /></ErrorBoundary>} />
            </Routes>
            </Suspense>
          </div>
        </div>

        {/* Artifact Panel (right side, shares horizontal space with chat) */}
        {state.artifactPanelOpen && state.activeArtifact && (
          <>
            {/* Mobile overlay backdrop */}
            {isMobile && (
              <div className="fixed inset-0 bg-black/50 z-40" onClick={handleClosePanel} />
            )}
            <div
              id="artifact-panel-container"
              className={`flex flex-col border-l border-border overflow-hidden ${
                isMobile
                  ? 'fixed bottom-0 left-0 right-0 z-50 h-[90vh] rounded-t-2xl shadow-[-8px_0_32px_rgba(0,0,0,0.3)] animate-slide-in-right'
                  : 'flex-shrink-0 animate-slide-in-right'
              } transition-[width] duration-[0.28s] ease-[cubic-bezier(.4,0,.2,1)]`}
              style={{
                width: isMobile ? '100%' : panelWidth,
              }}
            >
              {/* Resize handle (desktop only) */}
              {!isMobile && (
                <div
                  className="absolute left-0 top-0 bottom-0 w-[4px] cursor-col-resize hover:bg-accent/30 active:bg-accent/50 transition-colors z-10"
                  onMouseDown={handlePanelResizeStart}
                />
              )}
              <Suspense fallback={<PageLoader />}>
              <ArtifactPanel
                artifact={state.activeArtifact}
                onClose={handleClosePanel}
                onDelete={handleDeleteArtifact}
              />
              </Suspense>
            </div>
          </>
        )}
      </div>
      {/* Mobile bottom navigation (hidden on desktop) */}
      {isMobile && (
        <MobileBottomNav
          currentView={state.currentView}
          onNavigate={(view) => {
            previousViewRef.current = state.currentView || 'chat';
            handleNavigate(view);
          }}
          onNewChat={async () => {
            if (newChatPendingRef.current) {
              const existingId = chatService.getCurrentSessionId();
              if (existingId) {
                actions.navigate('chat');
                window.dispatchEvent(new CustomEvent('retrai-new-chat', { detail: { sessionId: existingId } }));
              }
              return;
            }
            newChatPendingRef.current = true;
            try {
              chatService.setIncognito(state.settings.incognito ?? false);
              const session = await chatService.createSession();
              actions.navigate('chat');
              window.dispatchEvent(new CustomEvent('retrai-new-chat', { detail: { sessionId: session.id } }));
            } catch {
              newChatPendingRef.current = false;
              actions.showToast('Failed to create new chat', 'error');
            }
          }}
          chatCount={state.chats.length}
        />
      )}
      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      {state.showOnboarding && <Suspense fallback={<PageLoader />}><OnboardingModal /></Suspense>}      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        sessionId={chatService.getCurrentSessionId()}
        chatTitle={(() => {
          const sid = chatService.getCurrentSessionId();
          if (!sid) return undefined;
          const chat = state.chats.find(c => c.id === sid);
          return chat?.title;
        })()}
      />
      <ToastContainer />

      {/* Signing out overlay */}
      {signingOut && (
        <div className="fixed inset-0 z-[9999] bg-bg/90 backdrop-blur-sm flex items-center justify-center">
          <div className="text-center">
            <div className="w-[54px] h-[54px] bg-accent rounded-[14px] flex items-center justify-center font-extrabold text-[24px] text-white mx-auto mb-4 overflow-hidden">
              <img src="/icon-192.png" className="w-full h-full object-cover rounded-[12px]" alt="Retrai" />
            </div>
            <div className="text-[15px] font-semibold mb-2" style={{ color: 'var(--text)' }}>Signing out…</div>
            <div className="flex items-center justify-center gap-1">
              <span className="w-2 h-2 rounded-full bg-accent animate-blink" />
              <span className="w-2 h-2 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.2s' }} />
              <span className="w-2 h-2 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.4s' }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const { state, actions } = useApp();
  const [loading, setLoading] = useState(true);

  // ─── Unregister any stale service worker to avoid cached builds ───
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then(registrations => {
        for (const registration of registrations) {
          registration.unregister();
        }
      }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        // 1. Initialize Puter SDK
        await initPuter();

        // 2. Restore auth session
        const user = await authService.getUser();
        if (cancelled) return;

        actions.setUser(user);

        // 3. Load saved settings + initial data from PUTER KV (if user exists)
        if (user) {
          try {
            const loaded = await actions.loadSettings();
            // Apply theme from loaded settings directly (avoid stale closure)
            applyTheme((loaded?.theme as 'dark' | 'light' | 'system') || 'dark');
            if (loaded?.accentColor) applyAccentColor(loaded.accentColor);
            // Check if onboarding is completed
            if (!loaded?.onboardingCompleted) {
              actions.setShowOnboarding(true);
            }
            // Always disable incognito on app refresh — it must be manually re-enabled each session
            await actions.saveSetting('incognito', false);
            chatService.setIncognito(false);
            // Load user data so profile and artifacts are available on boot
            await Promise.all([
              actions.loadChats(),
              actions.loadArtifacts(),
              actions.loadProjects(),
              actions.loadUserProfileInfo(),
              actions.loadUserProfilePicture(),
            ]);
          } catch (e) {
            console.warn('Failed to load settings:', e);
            applyTheme('dark');
          }
        } else {
          // 4. Apply default dark theme for guest/unauthenticated
          applyTheme('dark');
        }

        // 5. Signal booted
        dispatchEvent(new CustomEvent('retrai-booted', { detail: { user } }));
      } catch (err) {
        console.error('App boot failed:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    boot();
    return () => { cancelled = true; };
  }, []);

  // Show loading screen while booting
  if (loading) {
    return (
      <div id="app-root">
        <LoadingScreen />
      </div>
    );
  }

  // Show login screen if not authenticated
  if (!state.isAuthenticated) {
    return (
      <div id="app-root">
        <Suspense fallback={<PageLoader />}><LoginView /></Suspense>
      </div>
    );
  }

  // Show main app
  return <MainLayout />;
}
