import React, { createContext, useContext, useReducer, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import type { ChatSession, Message, Project, Artifact, ArtifactIndexEntry, RetraiUser, ViewType, Toast, UserSettings } from '@/types';
import { DEFAULT_SETTINGS } from '@/types';
import * as authService from '@/services/authService';
import * as chatService from '@/services/chatService';
import * as projectService from '@/services/projectService';
import * as storageService from '@/services/storageService';
import { Keys } from '@/services/keys';
import { applyTheme, generateId } from '@/utils/helpers';
import { initMcpService } from '@/services/mcpService';

// ─── State ───
interface AppState {
  user: RetraiUser | null;
  isAuthenticated: boolean;
  isGuest: boolean;
  currentView: ViewType;
  sidebarOpen: boolean;
  artifactPanelOpen: boolean;
  currentProjectId: string | null;
  chats: ChatSession[];
  projects: Project[];
  artifacts: ArtifactIndexEntry[];
  settings: UserSettings;
  profilePicUrl: string | null;
  streamingMessage: string;
  isStreaming: boolean;
  toasts: Toast[];
  booted: boolean;
  webSearchOn: boolean;
  showOnboarding: boolean;
  activeArtifact: Artifact | null;
  artifactPanelTab: 'preview' | 'code' | 'console';
  artifactPanelWidth: number;
  /** Incognito tab sessions (sessionId + display title) */
  incognitoSessions: { sessionId: string; title: string }[];
  /** Currently active incognito tab session ID */
  activeIncognitoTab: string | null;
  /** Quota countdown data shared across chat input bar and settings resource panel */
  quotaCountdown: {
    hasApiData: boolean;
    creditsUsed: number;
    creditsTotal: number;
    msUntilReset: number;
  } | null;
}

const initialState: AppState = {
  user: null,
  isAuthenticated: false,
  isGuest: false,
  currentView: 'chat',
  sidebarOpen: window.innerWidth > 1024,
  artifactPanelOpen: false,
  currentProjectId: null,
  chats: [],
  projects: [],
  artifacts: [],
  settings: {
    displayName: 'Guest',
    nickname: 'Guest',
    instructions: 'You are Retrai, a helpful AI assistant built by Plmns and powered by Puter.\n\nCRITICAL OPERATION RULES:\n1. INTERNAL VS. PUBLIC OUTPUT: You operate in two distinct modes. Your internal planning/tool usage must NEVER be mixed with your final message to the user.\n2. TOOL CALLING PROTOCOL: When you need to use a tool (like file_write), output the tool block IMMEDIATELY. Do not print \"intent:\", \"plan:\", or \"read:\" as text to the user.\n3. FORMATTING TOOLS: Wrap your tool calls strictly in the <retrai_tool> tags using valid JSON.\n4. NO DOUBLE RESPONSES: If you are generating a tool call block, do NOT write a standard conversational response in the same turn. Output ONLY the tool block. Once the system executes the tool and gives you the result, you can then write a normal message to the user.\n\nExample of a correct file write action:\n<retrai_tool>{\"tool\": \"file_write\", \"path\": \"filename.txt\", \"content\": \"data\"}</retrai_tool>\n\nNever print the above text unless you actually intend to trigger the Puter backend system.',
    theme: 'dark',
    defaultModel: 'deepseek/deepseek-v4-flash',
    sendOnEnter: true,
    webSearch: true,
    codeExecution: true,
    artifactsOn: true,
    visuals: true,
    connectors: true,
    memory: true,
    sound: false,
    notificationsComplete: false,
    sidebarAutoExpand: true,
    customJailbreak: '',
  },
  profilePicUrl: null,
  streamingMessage: '',
  isStreaming: false,
  toasts: [],
  booted: false,
  webSearchOn: false,
  showOnboarding: false,
  activeArtifact: null,
  artifactPanelTab: 'preview',
  artifactPanelWidth: 480,
  incognitoSessions: [],
  activeIncognitoTab: null,
  quotaCountdown: null,
};

// ─── Actions ───
type Action =
  | { type: 'SET_USER'; user: RetraiUser | null }
  | { type: 'SET_AUTHENTICATED'; value: boolean }
  | { type: 'SET_VIEW'; view: ViewType }
  | { type: 'TOGGLE_SIDEBAR' }
  | { type: 'SET_SIDEBAR'; open: boolean }
  | { type: 'TOGGLE_ARTIFACT_PANEL' }
  | { type: 'SET_ARTIFACT_PANEL'; open: boolean }
  | { type: 'SET_CURRENT_PROJECT'; id: string | null }
  | { type: 'SET_CHATS'; chats: ChatSession[] }
  | { type: 'SET_PROJECTS'; projects: Project[] }
  | { type: 'SET_ARTIFACTS'; artifacts: ArtifactIndexEntry[] }
  | { type: 'SET_SETTINGS'; settings: Partial<UserSettings> }
  | { type: 'SET_STREAMING_MESSAGE'; message: string }
  | { type: 'SET_IS_STREAMING'; value: boolean }
  | { type: 'ADD_TOAST'; toast: Toast }
  | { type: 'REMOVE_TOAST'; id: string }
  | { type: 'SET_BOOTED'; value: boolean }
  | { type: 'SET_WEB_SEARCH'; value: boolean }
  | { type: 'SET_PROFILE_PIC_URL'; url: string | null }
  | { type: 'SET_ONBOARDING'; value: boolean }
  | { type: 'SET_GUEST_MODE'; value: boolean }
  | { type: 'SET_ACTIVE_ARTIFACT'; artifact: Artifact | null }
  | { type: 'SET_ARTIFACT_PANEL_TAB'; tab: 'preview' | 'code' | 'console' }
  | { type: 'SET_ARTIFACT_PANEL_WIDTH'; width: number }    | { type: 'ADD_INCOGNITO_SESSION'; session: { sessionId: string; title: string } }
  | { type: 'REMOVE_INCOGNITO_SESSION'; sessionId: string }
  | { type: 'RENAME_INCOGNITO_SESSION'; sessionId: string; title: string }
  | { type: 'SET_ACTIVE_INCOGNITO_TAB'; sessionId: string | null }
  | { type: 'CLEAR_INCOGNITO_SESSIONS' }
  | { type: 'REORDER_INCOGNITO_SESSIONS'; sessions: { sessionId: string; title: string }[] }
  | { type: 'SET_QUOTA_COUNTDOWN'; quotaCountdown: {
      hasApiData: boolean;
      creditsUsed: number;
      creditsTotal: number;
      msUntilReset: number;
    } | null };

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'SET_USER':
      return { ...state, user: action.user };
    case 'SET_AUTHENTICATED':
      return { ...state, isAuthenticated: action.value };
    case 'SET_VIEW':
      return { ...state, currentView: action.view };
    case 'TOGGLE_SIDEBAR':
      return { ...state, sidebarOpen: !state.sidebarOpen };
    case 'SET_SIDEBAR':
      return { ...state, sidebarOpen: action.open };
    case 'TOGGLE_ARTIFACT_PANEL':
      return { ...state, artifactPanelOpen: !state.artifactPanelOpen };
    case 'SET_ARTIFACT_PANEL':
      return { ...state, artifactPanelOpen: action.open };
    case 'SET_CURRENT_PROJECT':
      return { ...state, currentProjectId: action.id };
    case 'SET_CHATS':
      return { ...state, chats: action.chats };
    case 'SET_PROJECTS':
      return { ...state, projects: action.projects };
    case 'SET_ARTIFACTS':
      return { ...state, artifacts: action.artifacts };
    case 'SET_SETTINGS':
      return { ...state, settings: { ...state.settings, ...action.settings } };
    case 'SET_STREAMING_MESSAGE':
      return { ...state, streamingMessage: action.message };
    case 'SET_IS_STREAMING':
      return { ...state, isStreaming: action.value };
    case 'ADD_TOAST':
      return { ...state, toasts: [...state.toasts, action.toast] };
    case 'REMOVE_TOAST':
      return { ...state, toasts: state.toasts.filter((t) => t.id !== action.id) };
    case 'SET_BOOTED':
      return { ...state, booted: action.value };
    case 'SET_WEB_SEARCH':
      return { ...state, webSearchOn: action.value };
    case 'SET_PROFILE_PIC_URL':
      return { ...state, profilePicUrl: action.url };
    case 'SET_ONBOARDING':
      return { ...state, showOnboarding: action.value };
    case 'SET_GUEST_MODE':
      return { ...state, isGuest: action.value };
    case 'SET_ACTIVE_ARTIFACT':
      return { ...state, activeArtifact: action.artifact };
    case 'SET_ARTIFACT_PANEL_TAB':
      return { ...state, artifactPanelTab: action.tab };
    case 'SET_ARTIFACT_PANEL_WIDTH':
      return { ...state, artifactPanelWidth: action.width };
    case 'ADD_INCOGNITO_SESSION': {
      const existing = state.incognitoSessions.find(s => s.sessionId === action.session.sessionId);
      if (existing) return state; // prevent duplicates
      return { ...state, incognitoSessions: [...state.incognitoSessions, action.session] };
    }
    case 'REMOVE_INCOGNITO_SESSION':
      return { ...state, incognitoSessions: state.incognitoSessions.filter(s => s.sessionId !== action.sessionId) };
    case 'RENAME_INCOGNITO_SESSION':
      return {
        ...state,
        incognitoSessions: state.incognitoSessions.map(s =>
          s.sessionId === action.sessionId ? { ...s, title: action.title } : s
        ),
      };
    case 'SET_ACTIVE_INCOGNITO_TAB':
      return { ...state, activeIncognitoTab: action.sessionId };
    case 'CLEAR_INCOGNITO_SESSIONS':
      return { ...state, incognitoSessions: [], activeIncognitoTab: null };
    case 'REORDER_INCOGNITO_SESSIONS':
      return { ...state, incognitoSessions: action.sessions };
    case 'SET_QUOTA_COUNTDOWN':
      return { ...state, quotaCountdown: action.quotaCountdown };
    default:
      return state;
  }
}

// ─── Context ───
interface AppContextType {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  actions: {
    navigate: (view: ViewType) => void;
    toggleSidebar: () => void;
    closeSidebar: () => void;
    showToast: (message: string, type?: 'success' | 'error' | 'info', action?: { label: string; onClick: () => void }) => void;
    boot: () => Promise<void>;
    setUser: (user: RetraiUser | null) => void;
    signIn: () => Promise<RetraiUser | null>;
    signOut: () => Promise<void>;
    setShowOnboarding: (value: boolean) => void;
    completeOnboarding: (data: { displayName: string; birthdate?: string; interests?: string[] }) => Promise<void>;
    loadChats: () => Promise<void>;
    loadArtifacts: () => Promise<void>;
    loadProjects: () => Promise<void>;
    loadSettings: () => Promise<Record<string, any>>;
    loadUserProfileInfo: () => Promise<Record<string, any> | null>;
    loadUserProfilePicture: () => Promise<void>;
    saveSetting: (key: string, value: any) => void;
    saveUserProfileInfo: (profile: Record<string, any>) => Promise<void>;
    saveAvatarFile: (file: File) => Promise<void>;
    deleteAvatarFile: () => Promise<void>;
    setGuestMode: () => Promise<void>;
    applyUserTheme: (theme?: string) => void;
    createProject: (name: string, description: string) => Promise<Project>;
    updateProject: (id: string, updates: Partial<Pick<Project, 'name' | 'description' | 'instructions' | 'skills'>>) => Promise<Project>;
    deleteProject: (id: string) => Promise<void>;
    setCurrentProject: (id: string | null) => void;
    openArtifactPanel: (artifact: Artifact) => void;
    closeArtifactPanel: () => void;
    setArtifactPanelTab: (tab: 'preview' | 'code' | 'console') => void;
    setArtifactPanelWidth: (width: number) => void;
    addIncognitoSession: (session: { sessionId: string; title: string }) => void;
    removeIncognitoSession: (sessionId: string) => void;
    renameIncognitoTab: (sessionId: string, title: string) => void;
    setActiveIncognitoTab: (sessionId: string | null) => void;
    clearIncognitoSessions: () => void;
    reorderIncognitoSessions: (sessions: { sessionId: string; title: string }[]) => void;
    setQuotaCountdown: (quotaCountdown: {
      hasApiData: boolean;
      creditsUsed: number;
      creditsTotal: number;
      msUntilReset: number;
    } | null) => void;
  };
}

const AppContext = createContext<AppContextType | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const routerNavigate = useNavigate();
  const location = useLocation();

  // Sync currentView from URL on mount and path changes
  useEffect(() => {
    const path = location.pathname;
    let view: ViewType = 'chat';
    if (path.startsWith('/conversations')) view = 'conversations';
    else if (path.startsWith('/projects')) view = 'projects';
    else if (path.startsWith('/tools')) view = 'tools';
    else if (path.startsWith('/artifacts')) view = 'artifacts';
    else if (path.startsWith('/settings')) view = 'settings';
    else if (path.startsWith('/files')) view = 'files';
    else if (path.startsWith('/chat')) view = 'chat';
    if (view !== state.currentView) {
      dispatch({ type: 'SET_VIEW', view });
    }
  }, [location.pathname]);

  function getAuthenticatedUid(): string {
    const uid = authService.getUid();
    if (!authService.isSignedIn() || !uid || uid === 'guest') {
      throw new Error('Please sign in before saving profile data.');
    }
    return uid;
  }

  // ─── Extract all useCallback hooks to named variables ───
  const completeOnboardingCb = useCallback(async (data: { displayName: string; birthdate?: string; interests?: string[] }) => {
    // Save display name
    await saveSettingCb('displayName', data.displayName);
    await saveSettingCb('nickname', data.displayName);

    // Save birthdate if provided
    if (data.birthdate) {
      await saveSettingCb('birthdate', data.birthdate);
    }

    // Save interests if provided
    if (data.interests && data.interests.length > 0) {
      await saveSettingCb('interests', data.interests);
    }

    // Store all onboarding info in memory so AI can remember them
    try {
      const { saveMemory, deleteMemory } = await import('@/services/memoryService');
      
      // Remove old profile memories sequentially to avoid race conditions
      const ids = ['profile-displayname', 'profile-birthdate', 'profile-interests'];
      for (const id of ids) {
        await deleteMemory(id).catch(() => {});
      }

      // Build and save memory notes sequentially
      const memoryNotes = [
        {
          id: 'profile-displayname',
          content: 'User name: ' + data.displayName,
          createdAt: Date.now(),
        },
      ];
      if (data.birthdate) {
        memoryNotes.push({
          id: 'profile-birthdate',
          content: 'User birthdate: ' + data.birthdate,
          createdAt: Date.now(),
        });
      }
      if (data.interests && data.interests.length > 0) {
        memoryNotes.push({
          id: 'profile-interests',
          content: 'User interests: ' + data.interests.join(', '),
          createdAt: Date.now(),
        });
      }

      for (const note of memoryNotes) {
        await saveMemory(note).catch(() => {});
      }
    } catch (e) {
      console.warn('Failed to save profile to memory:', e);
    }

    await saveSettingCb('onboardingCompleted', true);
    dispatch({ type: 'SET_ONBOARDING', value: false });
    showToastCb('Welcome to Retrai!', 'success');
  }, []);

  const setShowOnboardingCb = useCallback((value: boolean) => {
    dispatch({ type: 'SET_ONBOARDING', value });
  }, []);

  const navigateCb = useCallback((view: ViewType) => {
    // Map ViewType to URL path
    const pathMap: Record<string, string> = {
      chat: '/chat',
      conversations: '/conversations',
      projects: '/projects',
      tools: '/tools',
      artifacts: '/artifacts',
      settings: '/settings',
      preview: '/preview',
    };
    const path = pathMap[view] || '/chat';
    routerNavigate(path);
    dispatch({ type: 'SET_VIEW', view });
    if (window.innerWidth <= 1024) {
      dispatch({ type: 'SET_SIDEBAR', open: false });
    }
  }, [routerNavigate]);

  const toggleSidebarCb = useCallback(() => {
    dispatch({ type: 'TOGGLE_SIDEBAR' });
  }, []);

  const closeSidebarCb = useCallback(() => {
    dispatch({ type: 'SET_SIDEBAR', open: false });
  }, []);

  const showToastCb = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info', action?: { label: string; onClick: () => void }) => {
    const id = generateId();
    dispatch({ type: 'ADD_TOAST', toast: { id, message, type, action } });
    setTimeout(() => dispatch({ type: 'REMOVE_TOAST', id }), action ? 6000 : 3000);
  }, []);

  const bootCb = useCallback(async () => {
    try {
      const user = await authService.getUser();
      dispatch({ type: 'SET_USER', user });
      dispatch({ type: 'SET_AUTHENTICATED', value: !!user });

      const [chats, artifacts, projects] = await Promise.all([
        chatService.loadChatIndex(),
        (await import('@/services/artifactService')).loadArtifactIndex(user?.uuid || user?.id || user?.username || 'guest'),
        projectService.loadProjects(),
      ]);

      dispatch({ type: 'SET_CHATS', chats });
      dispatch({ type: 'SET_ARTIFACTS', artifacts });
      dispatch({ type: 'SET_PROJECTS', projects });

      if (user) {
        await loadSettingsCb();
        await loadUserProfileInfoCb();
        await loadUserProfilePictureCb();
        const { refreshUsage, startUsageAutoRefresh } = await import('@/services/usageStore');
        await refreshUsage(true);
        startUsageAutoRefresh();
      }

      // Initialize MCP server connections (non-blocking)
      initMcpService().catch((err) => {
        console.warn('[MCP] Failed to initialize MCP service:', err);
      });

      // Flush any pending FS writes that were cached during a previous rate-limited session
      storageService.flushPendingWrites().catch(() => {});

      dispatch({ type: 'SET_BOOTED', value: true });
    } catch (err) {
      console.error('Boot failed:', err);
      dispatch({ type: 'SET_BOOTED', value: true });
    }
  }, []);

  const setUserCb = useCallback((user: RetraiUser | null) => {
    dispatch({ type: 'SET_USER', user });
    dispatch({ type: 'SET_AUTHENTICATED', value: !!user });
  }, []);

  const signInCb = useCallback(async () => {
    try {
      const user = await authService.signIn();
      dispatch({ type: 'SET_USER', user });
      dispatch({ type: 'SET_BOOTED', value: true });

      // Reset any previous in-memory chat session before loading the new user.
      chatService.resetSession();
      dispatch({ type: 'SET_CHATS', chats: [] });
      dispatch({ type: 'SET_PROJECTS', projects: [] });
      dispatch({ type: 'SET_ARTIFACTS', artifacts: [] });
      dispatch({ type: 'SET_CURRENT_PROJECT', id: null });

      // Clear any cached model stats from the previous user session
      // so the new user starts with a clean slate.
      const { clearModelStats } = await import('@/lib/model.stats');
      clearModelStats();

      // Clear stale quota/resource data — will be re-fetched below
      dispatch({ type: 'SET_QUOTA_COUNTDOWN', quotaCountdown: null });
      // Clear usage store for previous user
      const { clearUsage } = await import('@/services/usageStore');
      clearUsage();

      try {
        const loaded = await loadSettingsCb();
        if (!loaded.onboardingCompleted) {
          dispatch({ type: 'SET_ONBOARDING', value: true });
        }
        await Promise.all([
          loadChatsCb(),
          loadArtifactsCb(),
          loadProjectsCb(),
          loadUserProfileInfoCb(),
          loadUserProfilePictureCb(),
          // Fetch fresh Puter usage data into the single store
          (async () => {
            const { refreshUsage } = await import('@/services/usageStore');
            await refreshUsage(true);
          })(),
          // Fetch fresh Puter resource/credit data for the new user
          (async () => {
            try {
              const { fetchPuterMonthlyResources } = await import('@/services/puterUsageService');
              const uid = authService.getUid();
              if (!uid || uid === 'guest') return;
              const resources = await fetchPuterMonthlyResources(uid);
              if (resources && resources.creditsTotal > 0) {
                const now = new Date();
                const nextReset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0));
                const msUntilReset = nextReset.getTime() - Date.now();
                dispatch({
                  type: 'SET_QUOTA_COUNTDOWN',
                  quotaCountdown: {
                    hasApiData: true,
                    creditsUsed: resources.creditsUsed,
                    creditsTotal: resources.creditsTotal,
                    msUntilReset,
                  },
                });
              }
            } catch { /* non-critical */ }
          })(),
        ]);
        dispatch({ type: 'SET_AUTHENTICATED', value: true });
        showToastCb('Signed in successfully', 'success');
      } catch (e) {
        console.warn('Failed to load user data after sign in:', e);
        dispatch({ type: 'SET_AUTHENTICATED', value: true });
        showToastCb('Signed in successfully', 'success');
      }

      return user;
    } catch (err) {
      console.error('Sign in failed:', err);
      showToastCb('Sign in failed', 'error');
      return null;
    }
  }, []);

  const signOutCb = useCallback(async () => {
    await authService.signOut();
    chatService.resetSession();
    // Reset guest mode flag
    chatService.setGuest(false);
    // Clear model stats for the signing-out user
    const { clearModelStats } = await import('@/lib/model.stats');
    clearModelStats();
    // Clear quota/resource data so the next user doesn't see stale numbers
    dispatch({ type: 'SET_QUOTA_COUNTDOWN', quotaCountdown: null });
    const { clearUsage, stopUsageAutoRefresh } = await import('@/services/usageStore');
    clearUsage();
    stopUsageAutoRefresh();
    dispatch({ type: 'SET_USER', user: null });
    dispatch({ type: 'SET_AUTHENTICATED', value: false });
    dispatch({ type: 'SET_GUEST_MODE', value: false });
    dispatch({ type: 'SET_VIEW', view: 'chat' });
    dispatch({ type: 'SET_CHATS', chats: [] });
    dispatch({ type: 'SET_PROJECTS', projects: [] });
    dispatch({ type: 'SET_ARTIFACTS', artifacts: [] });
    dispatch({ type: 'SET_CURRENT_PROJECT', id: null });
    dispatch({ type: 'SET_SETTINGS', settings: initialState.settings });
    dispatch({ type: 'SET_PROFILE_PIC_URL', url: null });
    dispatch({ type: 'SET_ONBOARDING', value: false });
  }, []);

  const loadChatsCb = useCallback(async () => {
    const chats = await chatService.loadChatIndex();
    // Deduplicate by id to prevent duplicate "new conversation" entries
    const seen = new Set<string>();
    const unique = chats.filter((c) => {
      if (seen.has(c.id)) return false;
      seen.add(c.id);
      return true;
    });
    dispatch({ type: 'SET_CHATS', chats: unique });
  }, []);

  const loadArtifactsCb = useCallback(async () => {
    const uid = authService.getUid();
    const artifacts = await (await import('@/services/artifactService')).loadArtifactIndex(uid);
    dispatch({ type: 'SET_ARTIFACTS', artifacts });
  }, []);

  const loadProjectsCb = useCallback(async () => {
    const projects = await projectService.loadProjects();
    dispatch({ type: 'SET_PROJECTS', projects });
  }, []);

  const createProjectCb = useCallback(async (name: string, description: string) => {
    const project = await projectService.createProject(name, description);
    await loadProjectsCb();
    return project;
  }, []);

  const updateProjectCb = useCallback(async (id: string, updates: Partial<Pick<Project, 'name' | 'description' | 'instructions' | 'skills'>>) => {
    const updated = await projectService.updateProject(id, updates);
    await loadProjectsCb();
    return updated;
  }, []);

  const deleteProjectCb = useCallback(async (id: string) => {
    try {
      const { deleteAllKnowledgeDocuments } = await import('@/services/knowledgeService');
      await deleteAllKnowledgeDocuments(id);
    } catch { /* ignore if knowledge base doesn't exist */ }
    await projectService.deleteProject(id);
    dispatch({ type: 'SET_CURRENT_PROJECT', id: null });
    await loadProjectsCb();
  }, []);

  const setCurrentProjectCb = useCallback((id: string | null) => {
    dispatch({ type: 'SET_CURRENT_PROJECT', id });
  }, []);

  const openArtifactPanelCb = useCallback((artifact: Artifact) => {
    dispatch({ type: 'SET_ACTIVE_ARTIFACT', artifact });
    dispatch({ type: 'SET_ARTIFACT_PANEL', open: true });
    dispatch({ type: 'SET_ARTIFACT_PANEL_TAB', tab: 'preview' });
  }, []);

  const closeArtifactPanelCb = useCallback(() => {
    dispatch({ type: 'SET_ARTIFACT_PANEL', open: false });
    dispatch({ type: 'SET_ACTIVE_ARTIFACT', artifact: null });
  }, []);

  const setArtifactPanelTabCb = useCallback((tab: 'preview' | 'code' | 'console') => {
    dispatch({ type: 'SET_ARTIFACT_PANEL_TAB', tab });
  }, []);

  const setArtifactPanelWidthCb = useCallback((width: number) => {
    dispatch({ type: 'SET_ARTIFACT_PANEL_WIDTH', width });
  }, []);

  const addIncognitoSessionCb = useCallback((session: { sessionId: string; title: string }) => {
    dispatch({ type: 'ADD_INCOGNITO_SESSION', session });
  }, []);

  const removeIncognitoSessionCb = useCallback((sessionId: string) => {
    dispatch({ type: 'REMOVE_INCOGNITO_SESSION', sessionId });
  }, []);

  const renameIncognitoTabCb = useCallback((sessionId: string, title: string) => {
    dispatch({ type: 'RENAME_INCOGNITO_SESSION', sessionId, title });
  }, []);

  const setActiveIncognitoTabCb = useCallback((sessionId: string | null) => {
    dispatch({ type: 'SET_ACTIVE_INCOGNITO_TAB', sessionId });
  }, []);

  const clearIncognitoSessionsCb = useCallback(() => {
    dispatch({ type: 'CLEAR_INCOGNITO_SESSIONS' });
  }, []);

  const reorderIncognitoSessionsCb = useCallback((sessions: { sessionId: string; title: string }[]) => {
    dispatch({ type: 'REORDER_INCOGNITO_SESSIONS', sessions });
  }, []);

  const setQuotaCountdownCb = useCallback((quotaCountdown: {
    hasApiData: boolean;
    creditsUsed: number;
    creditsTotal: number;
    msUntilReset: number;
  } | null) => {
    dispatch({ type: 'SET_QUOTA_COUNTDOWN', quotaCountdown });
  }, []);

  const loadSettingsCb = useCallback(async () => {
    const uid = authService.getUid();
    const loaded: Record<string, any> = {};
    const settingKeys = Object.keys(DEFAULT_SETTINGS);
    for (const key of settingKeys) {
      try {
        const val = await storageService.kvGet(Keys.settingsKey(uid, key));
        if (val !== undefined && val !== null) {
          // Don't let empty instructions override the default instructions
          if (key === 'instructions' && val === '') continue;
          loaded[key] = val;
        }
      } catch {
        // Use default for this key
      }
    }

    try {
      const fileSettings = await storageService.fsReadJsonUserFile(uid, 'settings.json');
      if (fileSettings && typeof fileSettings === 'object') {
        const mergedSettings = { ...fileSettings, ...loaded };
        Object.assign(loaded, mergedSettings);
      }

      // Don't let empty instructions override the default instructions
      if (loaded.instructions === '') delete loaded.instructions;
    } catch {
      // Fallback to KV values only when file read fails
    }

    if (Object.keys(loaded).length > 0) {
      dispatch({ type: 'SET_SETTINGS', settings: loaded as Partial<UserSettings> });
    }
    return loaded;
  }, []);

  const loadUserProfileInfoCb = useCallback(async () => {
    const uid = authService.getUid();
    if (!authService.isSignedIn() || !uid || uid === 'guest') return null;
    try {
      const profile = await storageService.kvGet(Keys.profileInfoKey(uid));
      if (profile && typeof profile === 'object') {
        dispatch({ type: 'SET_SETTINGS', settings: profile as Partial<UserSettings> });
      }
      return profile;
    } catch {
      return null;
    }
  }, []);

  const loadUserProfilePictureCb = useCallback(async () => {
    const uid = getAuthenticatedUid();
    try {
      // Direct try/catch avoids a separate fsExists() call which would itself generate
      // a 404 in the network tab for users who haven't set an avatar yet.
      const blob = await storageService.fsReadUserFile(uid, 'profile_pic.png');
      const objectUrl = URL.createObjectURL(blob);
      dispatch({ type: 'SET_PROFILE_PIC_URL', url: objectUrl });
    } catch {
      dispatch({ type: 'SET_PROFILE_PIC_URL', url: null });
    }
  }, []);

  const saveUserProfileInfoCb = useCallback(async (profile: Record<string, any>) => {
    const uid = getAuthenticatedUid();
    try {
      await storageService.kvSet(Keys.profileInfoKey(uid), profile);
      dispatch({ type: 'SET_SETTINGS', settings: profile as Partial<UserSettings> });
    } catch (err) {
      console.warn('Failed to save user profile info:', err);
      throw err;
    }
  }, []);

  const saveAvatarFileCb = useCallback(async (file: File) => {
    const uid = getAuthenticatedUid();
    try {
      await storageService.fsWriteUserFile(uid, 'profile_pic.png', file);
      const objectUrl = URL.createObjectURL(file);
      dispatch({ type: 'SET_PROFILE_PIC_URL', url: objectUrl });
    } catch (err) {
      console.error('Failed to save profile picture:', err);
      throw err;
    }
  }, []);

  const deleteAvatarFileCb = useCallback(async () => {
    const uid = getAuthenticatedUid();
    try {
      await storageService.fsDeleteUserFile(uid, 'profile_pic.png');
    } catch {
      /* ignore if the file is already gone */
    }
    dispatch({ type: 'SET_PROFILE_PIC_URL', url: null });
  }, []);

  // ─── Batched Settings Persistence ───
  // Accumulate setting changes and flush them to storage after a debounce delay,
  // avoiding N separate network writes when the user rapidly toggles multiple settings.
  const _pendingSettingsRef = useRef<Record<string, any>>({});
  const _flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const _DEBOUNCE_MS = 500;

  // Keep a ref to the latest full state.settings so the debounced flush always
  // writes the COMPLETE settings object to settings.json, not just the diff.
  const _latestSettingsRef = useRef(state.settings);
  _latestSettingsRef.current = state.settings;

  /** Persist all pending keys to KV and full settings to FS/localStorage in one batch. */
  const _flushSettings = useCallback(async (uid: string, pendingKeys: string[]) => {
    if (pendingKeys.length === 0) return;

    // Read the full settings from the ref (always up-to-date since we sync it on every render)
    const fullSettings = _latestSettingsRef.current;

    // Batch write each key to KV in parallel
    const kvPromises = pendingKeys.map((key) =>
      storageService.kvSet(Keys.settingsKey(uid, key), (fullSettings as any)[key]).catch(() => {}),
    );

    // Write the FULL settings object to settings.json (merged with all keys, not just diff)
    const fsPromise = storageService
      .fsWriteUserJsonFile(uid, 'settings.json', fullSettings)
      .catch(() => {});

    // Write each changed key to localStorage
    for (const key of pendingKeys) {
      try {
        localStorage.setItem(`retrai_${uid}_${key}`, String((fullSettings as any)[key]));
      } catch {}
    }

    await Promise.all([...kvPromises, fsPromise]);
  }, []);

  const saveSettingCb = useCallback((key: string, value: any) => {
    // Dispatch immediately so the UI updates without delay
    dispatch({ type: 'SET_SETTINGS', settings: { [key]: value } as any });

    // Accumulate the key name into pending batch
    _pendingSettingsRef.current[key] = true;

    // Clear existing timer and set a new one
    if (_flushTimerRef.current !== null) {
      clearTimeout(_flushTimerRef.current);
    }

    _flushTimerRef.current = setTimeout(() => {
      const uid = authService.getUid();
      if (!uid || uid === 'guest') {
        _pendingSettingsRef.current = {};
        return;
      }

      // Snapshot the pending keys and clear
      const pendingKeys = Object.keys(_pendingSettingsRef.current);
      _pendingSettingsRef.current = {};

      // Fire-and-forget the flush with only the changed key names
      _flushSettings(uid, pendingKeys);
    }, _DEBOUNCE_MS);
  }, []);

  // Flush any remaining pending settings on unmount
  useEffect(() => {
    return () => {
      if (_flushTimerRef.current !== null) {
        clearTimeout(_flushTimerRef.current);
        const uid = authService.getUid();
        const pendingKeys = Object.keys(_pendingSettingsRef.current);
        if (uid && uid !== 'guest' && pendingKeys.length > 0) {
          _flushSettings(uid, pendingKeys);
        }
      }
    };
  }, [_flushSettings]);

  const setGuestModeCb = useCallback(async () => {
    const chatServiceModule = await import('@/services/chatService');
    chatServiceModule.setGuest(true);

    // Set a guest-friendly display name
    dispatch({ type: 'SET_SETTINGS', settings: { displayName: 'Guest', nickname: 'Guest' } as any });

    // Create an initial chat session so the user can start chatting immediately
    await chatServiceModule.createSession();

    dispatch({ type: 'SET_USER', user: { username: 'guest', name: 'Guest' } });
    dispatch({ type: 'SET_AUTHENTICATED', value: true });
    dispatch({ type: 'SET_GUEST_MODE', value: true });
  }, []);

  const applyUserThemeCb = useCallback((theme?: string) => {
    const t = theme || state.settings.theme;
    applyTheme(t as any);
  }, [state.settings.theme]);

  // ─── Wrap actions in useMemo to stabilize the object reference ───
  const actions = useMemo(() => ({
    completeOnboarding: completeOnboardingCb,
    setShowOnboarding: setShowOnboardingCb,
    navigate: navigateCb,
    toggleSidebar: toggleSidebarCb,
    closeSidebar: closeSidebarCb,
    showToast: showToastCb,
    boot: bootCb,
    setUser: setUserCb,
    signIn: signInCb,
    signOut: signOutCb,
    loadChats: loadChatsCb,
    loadArtifacts: loadArtifactsCb,
    loadProjects: loadProjectsCb,
    createProject: createProjectCb,
    updateProject: updateProjectCb,
    deleteProject: deleteProjectCb,
    setCurrentProject: setCurrentProjectCb,
    openArtifactPanel: openArtifactPanelCb,
    closeArtifactPanel: closeArtifactPanelCb,
    setArtifactPanelTab: setArtifactPanelTabCb,
    setArtifactPanelWidth: setArtifactPanelWidthCb,
    addIncognitoSession: addIncognitoSessionCb,
    removeIncognitoSession: removeIncognitoSessionCb,
    renameIncognitoTab: renameIncognitoTabCb,
    setActiveIncognitoTab: setActiveIncognitoTabCb,
    clearIncognitoSessions: clearIncognitoSessionsCb,
    reorderIncognitoSessions: reorderIncognitoSessionsCb,
    setQuotaCountdown: setQuotaCountdownCb,
    loadSettings: loadSettingsCb,
    loadUserProfileInfo: loadUserProfileInfoCb,
    loadUserProfilePicture: loadUserProfilePictureCb,
    saveUserProfileInfo: saveUserProfileInfoCb,
    saveAvatarFile: saveAvatarFileCb,
    deleteAvatarFile: deleteAvatarFileCb,
    saveSetting: saveSettingCb,
    setGuestMode: setGuestModeCb,
    applyUserTheme: applyUserThemeCb,
  }), [
    completeOnboardingCb,
    setShowOnboardingCb,
    navigateCb,
    toggleSidebarCb,
    closeSidebarCb,
    showToastCb,
    bootCb,
    setUserCb,
    signInCb,
    signOutCb,
    loadChatsCb,
    loadArtifactsCb,
    loadProjectsCb,
    createProjectCb,
    updateProjectCb,
    deleteProjectCb,
    setCurrentProjectCb,
    openArtifactPanelCb,
    closeArtifactPanelCb,
    setArtifactPanelTabCb,
    setArtifactPanelWidthCb,
    addIncognitoSessionCb,
    removeIncognitoSessionCb,
    renameIncognitoTabCb,
    setActiveIncognitoTabCb,
    clearIncognitoSessionsCb,
    reorderIncognitoSessionsCb,
    setQuotaCountdownCb,
    loadSettingsCb,
    loadUserProfileInfoCb,
    loadUserProfilePictureCb,
    saveUserProfileInfoCb,
    saveAvatarFileCb,
    deleteAvatarFileCb,
    saveSettingCb,
    setGuestModeCb,
    applyUserThemeCb,
  ]);

  // Apply theme on mount and setting change
  useEffect(() => {
    actions.applyUserTheme();
  }, [state.settings.theme]);

  // Handle responsive sidebar
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 1024) {
        dispatch({ type: 'SET_SIDEBAR', open: true });
      } else {
        dispatch({ type: 'SET_SIDEBAR', open: false });
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Keep usage store live on visibility change
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        import('@/services/usageStore').then((m) => m.refreshUsage());
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  return (
    <AppContext.Provider value={{ state, dispatch, actions }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
