import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useApp } from '@/context/AppContext';
import { IconDelete, IconSignOut } from '@/components/Icons';
import { getDisplayName, getEmail, getUid } from '@/services/authService';
import { applyTheme, applyAccentColor, formatDateTime } from '@/utils/helpers';
import * as storageService from '@/services/storageService';
import { APP_STORAGE_ROOT } from '@/services/puter';
import { Keys } from '@/services/keys';
import type { MemoryNote } from '@/services/memoryService';
import type { McpServerStatus, McpServerConfig } from '@/services/mcp';
import { PuterResources } from './PuterResources';
import { getAllServers, addServer, removeServer, reconnectServer, disconnectServer, onMcpChange, getMcpToolCount } from '@/services/mcpService';
import { loadHackingSessions, deleteHackingSession, clearAllHackingSessions, loadHackingSessionMessages, type SavedHackSession } from '@/services/hackSessionService';
import * as chatService from '@/services/chatService';
import { getModel, MODEL_REGISTRY } from '@/lib/model.registry';


/** Renders a keyboard key badge */
function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-bg-3 text-text3 border border-border font-mono text-[10px] leading-tight">
      {children}
    </kbd>
  );
}

type SettingsNavIconName = 'profile' | 'billing' | 'privacy' | 'general' | 'capabilities' | 'mcp' | 'puter' | 'shortcuts';

function SettingsSectionLabel({ children }: { children: ReactNode }) {
  return <div className="px-4 mt-7 mb-2 text-[13px] font-medium text-text3">{children}</div>;
}

function SettingsCard({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[16px] bg-bg-2 border border-border overflow-hidden divide-y divide-border">
      {children}
    </div>
  );
}

function SettingsNavIcon({ name }: { name: SettingsNavIconName }) {
  const paths: Record<SettingsNavIconName, ReactNode> = {
    profile: <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.5 20.25a7.5 7.5 0 0 1 15 0" />,
    billing: <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 8.25h19.5M2.25 9.75h19.5m-16.5 5.25h5.25m-5.25 2.25h3M3.75 4.5h16.5a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H3.75a1.5 1.5 0 0 1-1.5-1.5V6a1.5 1.5 0 0 1 1.5-1.5Z" />,
    privacy: <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751A11.96 11.96 0 0 1 12 2.714Z" />,
    general: <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 18H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0m-9.75 0H9" />,
    capabilities: <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456Z" />,
    mcp: <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />,
    puter: <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75" />,
    shortcuts: <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75A1.5 1.5 0 0 1 5.25 5.25h13.5a1.5 1.5 0 0 1 1.5 1.5v10.5a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5V6.75ZM6.75 9h.008v.008H6.75V9Zm3 0h.008v.008H9.75V9Zm3 0h.008v.008h-.008V9Zm3 0h.008v.008h-.008V9Zm3 0h.008v.008h-.008V9ZM6.75 12h.008v.008H6.75V12Zm3 0h.008v.008H9.75V12Zm3 0h.008v.008h-.008V12Zm3 0h.008v.008h-.008V12Zm3 0h.008v.008h-.008V12ZM6.75 15h10.5" />,
  };
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}>
      {paths[name]}
    </svg>
  );
}

function SettingsNavRow({ label, icon, onClick, highlight }: {
  label: string;
  icon: SettingsNavIconName;
  onClick: () => void;
  highlight?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      data-highlight={highlight ? 'true' : undefined}
      className="w-full flex items-center gap-4 px-4 min-h-[60px] text-left transition-colors hover:bg-bg-3/60 active:bg-bg-3"
    >
      <span className="w-5 h-5 flex items-center justify-center text-text2 flex-shrink-0">
        <SettingsNavIcon name={icon} />
      </span>
      <span className="flex-1 text-[16px] text-text">{label}</span>
    </button>
  );
}

export function SettingsView() {
  const { state, actions } = useApp();
  const { settings, user, isAuthenticated, profilePicUrl } = state;
  const [displayName, setDisplayName] = useState(settings.displayName || getDisplayName());
  const [nickname, setNickname] = useState(settings.nickname);
  const [birthdate, setBirthdate] = useState(settings.birthdate || '');
  const [selectedInterests, setSelectedInterests] = useState<string[]>(settings.interests || []);
  const [bio, setBio] = useState(settings.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(settings.avatarUrl || '');
  const [instructions, setInstructions] = useState(settings.instructions);
  const [customPersona, setCustomPersona] = useState(settings.customPersona || '');
  const [theme, setTheme] = useState(settings.theme);
  const [memories, setMemories] = useState<MemoryNote[]>([]);
  const [editedMemory, setEditedMemory] = useState('');
  const [memoriesLoading, setMemoriesLoading] = useState(false);
  const [appVersion] = useState('3.0.0');
  const validSections = ['general', 'account', 'privacy', 'billing', 'capabilities', 'mcp', 'puter', 'shortcuts'] as const;
  type SectionType = typeof validSections[number] | null;
  // Settings always opens on the list. A section opens only when the user taps it.
  const initialSection: SectionType = null;
  const [openSection, setOpenSection] = useState<SectionType>(initialSection);
  const profileDirty = useMemo(() => (
    displayName !== (settings.displayName || getDisplayName()) ||
    nickname !== (settings.nickname || '') ||
    bio !== (settings.bio || '') ||
    birthdate !== (settings.birthdate || '') ||
    instructions !== (settings.instructions || '') ||
    customPersona !== (settings.customPersona || '') ||
    selectedInterests.join('\u0000') !== (settings.interests || []).join('\u0000')
  ), [displayName, nickname, bio, birthdate, instructions, customPersona, selectedInterests, settings]);

  function sectionTitle(s: SectionType): string {
    switch (s) {
      case 'general': return 'General';
      case 'account': return 'Profile';
      case 'privacy': return 'Privacy';
      case 'billing': return 'Billing';
      case 'capabilities': return 'Capabilities';
      case 'mcp': return 'MCP Servers';
      case 'puter': return 'Puter Resources';
      case 'shortcuts': return 'Shortcuts';
      default: return 'Settings';
    }
  }

  function resetProfileDraft() {
    setDisplayName(settings.displayName || getDisplayName());
    setNickname(settings.nickname || '');
    setBio(settings.bio || '');
    setBirthdate(settings.birthdate || '');
    setInstructions(settings.instructions || '');
    setCustomPersona(settings.customPersona || '');
    setSelectedInterests(settings.interests || []);
  }

  function openSettingsSection(id: string) {
    setOpenSection(id as SectionType);
    setSettingsSearch('');
    try { window.history.pushState(null, '', `#/settings/${id}`); } catch { /* ignore */ }
  }

  function handleSettingsBack() {
    if (profileDirty && !window.confirm('Discard unsaved changes?')) return;
    resetProfileDraft();
    setOpenSection(null);
    try { window.history.replaceState(null, '', '#/settings'); } catch { /* ignore */ }
  }

  async function handleSettingsSave() {
    if (await handleSaveProfile()) {
      actions.showToast('Saved', 'success');
    }
  }

  // Browser back support for drill-down screens
  useEffect(() => {
    const onPop = () => {
      const m = window.location.hash.match(/^#\/settings\/(.+)$/);
      const next = m && (validSections as readonly string[]).includes(m[1]) ? (m[1] as SectionType) : null;
      if (next === null) {
        if (profileDirty && !window.confirm('Discard unsaved changes?')) {
          // Stay on the section the user backed out of
          if (openSection) {
            try { window.history.pushState(null, '', `#/settings/${openSection}`); } catch { /* ignore */ }
          }
          return;
        }
        resetProfileDraft();
      }
      setOpenSection(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, openSection, profileDirty]);

  // Drop a section left over from an earlier visit so the list is the default page.
  useEffect(() => {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('retrai-settings-section');
    }
    try {
      if (/^#\/settings\/.+/.test(window.location.hash)) {
        window.history.replaceState(null, '', '#/settings');
      }
    } catch { /* ignore */ }
  }, []);
  const [mcpServers, setMcpServers] = useState<McpServerStatus[]>([]);
  const [mcpToolCount, setMcpToolCount] = useState(0);
  const [showMcpForm, setShowMcpForm] = useState(false);
  const [mcpFormName, setMcpFormName] = useState('');
  const [mcpFormTransport] = useState<'sse'>('sse');
  const [mcpFormUrl, setMcpFormUrl] = useState('');
  const [mcpFormError, setMcpFormError] = useState('');
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [confirmingClearAll, setConfirmingClearAll] = useState(false);
  const [confirmingClearChat, setConfirmingClearChat] = useState(false);
  const [showIncognitoSessions, setShowIncognitoSessions] = useState(false);
  const [incognitoSessions, setIncognitoSessions] = useState<SavedHackSession[]>([]);
  const [settingsSearch, setSettingsSearch] = useState('');
  const [countdown, setCountdown] = useState<{ action: 'chat' | 'all'; seconds: number } | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const settingsScrollRef = useRef<HTMLDivElement>(null);

  // Every drill-down starts at the top of the pane
  useEffect(() => {
    if (settingsScrollRef.current) settingsScrollRef.current.scrollTop = 0;
  }, [openSection]);

  function cancelCountdown() {
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    setCountdown(null);
    setConfirmingClearChat(false);
    setConfirmingClearAll(false);
  }

  function startCountdown(action: 'chat' | 'all') {
    cancelCountdown();
    setCountdown({ action, seconds: 3 });
    countdownRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (!prev || prev.seconds <= 1) {
          if (countdownRef.current) clearInterval(countdownRef.current);
          countdownRef.current = null;
          // Execute the action when countdown hits 0
          if (prev?.action === 'chat') clearChatHistory();
          else if (prev?.action === 'all') clearAllData();
          return null;
        }
        return { ...prev, seconds: prev.seconds - 1 };
      });
    }, 1000);
  }

  // Cleanup countdown on unmount
  useEffect(() => {
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, []);

  useEffect(() => {
    setDisplayName(settings.displayName || getDisplayName());
    setNickname(settings.nickname || '');
    setBirthdate(settings.birthdate || '');
    setSelectedInterests(settings.interests || []);
    setBio(settings.bio || '');
    setAvatarUrl(profilePicUrl || settings.avatarUrl || '');
    setInstructions(settings.instructions || '');
    setCustomPersona(settings.customPersona || '');
    setTheme(settings.theme);
    refreshMcpServers();
    loadHackingSessions().then(setIncognitoSessions).catch(() => {});
  }, [user, settings.displayName, settings.nickname, settings.instructions, settings.theme, settings.birthdate, settings.interests, settings.avatarUrl, settings.bio, profilePicUrl]);

  // Subscribe to MCP state changes
  useEffect(() => {
    const unsub = onMcpChange(refreshMcpServers);
    return unsub;
  }, []);

  // Load memories on mount and after user changes
  useEffect(() => {
    loadMemories();
  }, [user]);

  async function loadMemories() {
    setMemoriesLoading(true);
    try {
      const { loadMemories: fetchMemories } = await import('@/services/memoryService');
      const notes = await fetchMemories();
      setMemories(notes);
      if (notes.length > 0) {
        setEditedMemory(notes[0].content);
      } else {
        setEditedMemory('');
      }
    } catch {
      setMemories([]);
      setEditedMemory('');
    } finally {
      setMemoriesLoading(false);
    }
  }

  async function handleSaveProfile(): Promise<boolean> {
    try {
      await actions.saveUserProfileInfo({
        name: displayName,
        nickname,
        bio,
        interests: selectedInterests,
        instructions,
        updatedAt: Date.now(),
      });
    } catch {
      actions.showToast('Failed to save structured profile info', 'error');
      // Keep the draft dirty so the user can retry/back without losing input
      return false;
    }

    actions.saveSetting('displayName', displayName);
    actions.saveSetting('nickname', nickname);
    actions.saveSetting('instructions', instructions);
    actions.saveSetting('customPersona', customPersona);
    actions.saveSetting('bio', bio);
    // Save cleared values too, otherwise emptying a field never persists
    actions.saveSetting('birthdate', birthdate);
    actions.saveSetting('interests', selectedInterests);

    // Update memory with profile info
    handleSaveProfileToMemory();
    return true;
  }

  async function handleAvatarFileSelected(file: File) {
    try {
      if (!user || !isAuthenticated) {
        await actions.signIn();
      }
      await actions.saveAvatarFile(file);
      setAvatarUrl(URL.createObjectURL(file));
      actions.showToast('Profile picture uploaded', 'success');
    } catch (err) {
      console.error('Avatar upload failed:', err);
      actions.showToast('Failed to save profile picture', 'error');
    }
  }

  async function handleSaveProfileToMemory() {
    // Store profile facts — each is individually merged into the summary
    // by saveMemory, which handles name replacement and deduplication
    try {
      const { saveMemory } = await import('@/services/memoryService');
      const nameToUse = nickname || displayName || '';
      const now = Date.now();
      if (nameToUse) {
        await saveMemory({ id: 'profile', content: `The user's name is ${nameToUse}`, createdAt: now });
      }
      if (birthdate) {
        await saveMemory({ id: 'profile', content: `The user's birthdate is ${birthdate}`, createdAt: now });
      }
      if (selectedInterests.length > 0) {
        await saveMemory({ id: 'profile', content: `The user's interests include ${selectedInterests.join(', ')}`, createdAt: now });
      }
      await loadMemories();
    } catch (e) {
      console.warn('Failed to save profile to memory:', e);
    }
  }

  function handleThemeChange(newTheme: 'dark' | 'light' | 'system') {
    setTheme(newTheme);
    actions.saveSetting('theme', newTheme);
    applyTheme(newTheme);
  }

  function handleAccentColorChange(color: string) {
    actions.saveSetting('accentColor', color);
    applyAccentColor(color);
  }

  function handleToggle(key: string, current: boolean) {
    actions.saveSetting(key, !current);
  }

  function refreshMcpServers() {
    setMcpServers(getAllServers());
    setMcpToolCount(getMcpToolCount());
  }

  async function handleMcpConnect(serverId: string) {
    setConnectingId(serverId);
    try {
      await reconnectServer(serverId);
    } catch (err: any) {
      actions.showToast(`MCP connection failed: ${err.message}`, 'error');
    } finally {
      setConnectingId(null);
      refreshMcpServers();
    }
  }

  async function handleMcpDisconnect(serverId: string) {
    try {
      await disconnectServer(serverId);
      actions.showToast('MCP server disconnected', 'info');
    } catch (err: any) {
      actions.showToast(`Failed to disconnect: ${err.message}`, 'error');
    }
    refreshMcpServers();
  }

  async function handleMcpRemove(serverId: string) {
    try {
      await removeServer(serverId);
      actions.showToast('MCP server removed', 'info');
      setShowMcpForm(false);
    } catch (err: any) {
      actions.showToast(`Failed to remove: ${err.message}`, 'error');
    }
    refreshMcpServers();
  }

  async function handleMcpAdd() {
    setMcpFormError('');

    if (!mcpFormName.trim()) {
      setMcpFormError('Server name is required');
      return;
    }

    if (!mcpFormUrl.trim()) {
      setMcpFormError('URL is required for SSE transport');
      return;
    }

    const config: McpServerConfig = {
      id: 'mcp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      name: mcpFormName.trim(),
      transport: 'sse',
      url: mcpFormUrl.trim(),
      enabled: true,
      addedAt: Date.now(),
    };

    try {
      await addServer(config, true);
      actions.showToast(`MCP server "${config.name}" added`, 'success');
      setShowMcpForm(false);
      setMcpFormName('');
      setMcpFormUrl('');
    } catch (err: any) {
      setMcpFormError(err.message);
    }
    refreshMcpServers();
  }

  /** One-click add the Puter MCP Server (https://mcp.puter.com/) */
  async function handleAddPuterMcp() {
    // Check if already added
    const existing = mcpServers.find(s => s.config.url === 'https://mcp.puter.com/');
    if (existing) {
      if (existing.state === 'connected') {
        actions.showToast('Puter MCP Server is already connected', 'info');
        return;
      }
      // Try reconnecting
      try {
        await reconnectServer(existing.config.id);
        actions.showToast('Puter MCP Server reconnected', 'success');
      } catch (err: any) {
        actions.showToast(`Reconnect failed: ${err.message}`, 'error');
      }
      refreshMcpServers();
      return;
    }

    const config: McpServerConfig = {
      id: 'mcp_puter_' + Date.now(),
      name: 'Puter MCP Server',
      transport: 'sse',
      url: 'https://mcp.puter.com/',
      enabled: true,
      addedAt: Date.now(),
    };

    try {
      await addServer(config, true);
      actions.showToast('Puter MCP Server added & connected. OAuth flow will open.', 'success');
    } catch (err: any) {
      actions.showToast(`Failed to connect: ${err.message}`, 'error');
    }
    setShowMcpForm(false);
    refreshMcpServers();
  }

  async function clearAllData() {
    try {
      // Clear Puter KV data
      const uid = getUid();
      const keys = await storageService.kvList('retrai:' + uid + ':*');
      if (Array.isArray(keys)) {
        for (const key of keys) {
          await storageService.kvDel(key).catch(() => {});
        }
      }
      // Clear local storage cache only for the current user
      const cacheKeys: string[] = [];
      const userPrefix = `retrai_${uid}_`;
      const cachePrefix = `__cache_retrai:${uid}:`;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k.startsWith(userPrefix) || k.startsWith(cachePrefix)) {
          cacheKeys.push(k);
        }
      }
      cacheKeys.forEach(k => localStorage.removeItem(k));

      // Delete all uploaded files from Puter FS (RetraiUploads/)
      try {
        await storageService.fsDelete(APP_STORAGE_ROOT, { recursive: true });
      } catch (fsErr: any) {
        // It's OK if the directory doesn't exist yet
        const msg = (fsErr?.message || '').toLowerCase();
        if (!msg.includes('not found') && !msg.includes('eexist')) {
          console.warn('Failed to delete RetraiUploads from Puter FS:', fsErr.message);
        }
      }

      actions.showToast('All data cleared from Puter and local cache', 'success');
      setConfirmingClearAll(false);
    } catch (e) {
      actions.showToast('Failed to clear data: ' + ((e as Error)?.message || 'Unknown'), 'error');
    }
  }

  async function clearChatHistory() {
    try {
      const uid = getUid();
      // Get all chat sessions
      const index = await storageService.kvGet(Keys.chatIndex(uid));
      if (Array.isArray(index)) {
        // Delete each session's messages
        for (const session of index) {
          await storageService.kvDel(Keys.chatMessages(uid, session.id)).catch(() => {});
        }
      }
      // Delete the index itself
      await storageService.kvDel(Keys.chatIndex(uid)).catch(() => {});
      // Clear local cache
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('__cache_retrai:' + uid + ':chat')) {
          localStorage.removeItem(k);
        }
      }
      actions.showToast('Chat history cleared', 'success');
      setConfirmingClearChat(false);
    } catch (e) {
      actions.showToast('Failed to clear chat history: ' + ((e as Error)?.message || 'Unknown'), 'error');
    }
  }

  // ─── Search & Filter ───
  const isSearchActive = settingsSearch.trim().length > 0;
  const searchLower = settingsSearch.toLowerCase().trim();

  // Searchable keywords for each settings section
  const sectionSearchTerms: Record<string, string> = {
    general: 'general appearance theme dark light system model default model send on enter shift custom instructions notifications response completions sound effects sidebar auto-expand',
    account: 'account avatar profile picture display name nickname what should retrai call you birthdate bio interests about sign out email name',
    privacy: 'privacy jailbreak uncensored unrestricted hacking red teaming ai memory memories save remember context search memories clear chat history clear all data danger zone',
    billing: 'billing plan upgrade free tier',
    capabilities: 'capabilities web search code execution artifacts inline visualizations connector discovery',
    mcp: 'mcp servers model context protocol tools sse connect disconnect add server',
    puter: 'puter resources storage chats artifacts kv keys storage tracker',
    shortcuts: 'shortcuts keyboard shortcuts keys new conversation settings sidebar search',
    appearance: 'appearance color mode theme light dark system',
  };

  const sectionMatches = useMemo(() => {
    const matches: Record<string, boolean> = {};
    if (!isSearchActive) {
      for (const key of Object.keys(sectionSearchTerms)) {
        matches[key] = true;
      }
      return matches;
    }
    for (const [key, terms] of Object.entries(sectionSearchTerms)) {
      matches[key] = terms.toLowerCase().includes(searchLower);
    }
    return matches;
  }, [isSearchActive, searchLower]);

  // Row-level search terms for per-row highlighting
  const rowSearchTerms: Record<string, string> = {
    // General
    'general.appearance': 'appearance theme dark light system color',
    'general.defaultModel': 'default model ai model conversation',
    'general.sendOnEnter': 'send enter shift new line',
    'general.customInstructions': 'custom instructions prompt',
    'general.notificationsComplete': 'response completions notification alert done',
    'general.sound': 'sound effects audio notification',
    'general.sidebarAutoExpand': 'sidebar auto expand hover collapse',
    // Account
    'account.avatar': 'avatar profile picture photo upload',
    'account.displayName': 'display name',
    'account.nickname': 'nickname call you name',
    'account.birthdate': 'birthdate birthday',
    'account.bio': 'bio description about',
    'account.interests': 'interests hobbies',
    'account.email': 'email',
    'account.signOut': 'sign out logout',
    // Privacy
    'privacy.memory': 'ai memory remember context',
    'privacy.clearChatHistory': 'clear chat history delete conversations',
    'privacy.dangerZone': 'clear all data danger zone delete destroy',
    // Billing
    'billing.plan': 'plan upgrade free tier',
    // Capabilities
    'capabilities.webSearch': 'web search internet',
    'capabilities.codeExecution': 'code execution run javascript typescript python sandbox',
    'capabilities.artifactsOn': 'artifacts generate code documents designs panel',
    'capabilities.visuals': 'inline visualizations charts diagrams',
    'capabilities.connectors': 'connector discovery tools integrations',
  };

  const rowMatches = useMemo(() => {
    const matches = new Set<string>();
    if (!isSearchActive) return matches;
    for (const [key, terms] of Object.entries(rowSearchTerms)) {
      if (terms.toLowerCase().includes(searchLower)) {
        matches.add(key);
      }
    }
    return matches;
  }, [isSearchActive, searchLower]);

  // Scroll to the first matching row when search changes
  useEffect(() => {
    if (!isSearchActive || rowMatches.size === 0) return;
    const timer = setTimeout(() => {
      const firstMatch = document.querySelector<HTMLElement>('[data-highlight="true"]');
      if (firstMatch) {
        firstMatch.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [settingsSearch]);



  const initials = displayName.charAt(0).toUpperCase() || '?';

  return (
    <div className="view active flex-1 overflow-hidden flex flex-col" id="settings-view">
      <style>{`
        [data-highlight="true"] {
          box-shadow: inset 0 0 0 2px var(--accent);
          background: color-mix(in srgb, var(--accent) 6%, transparent);
          border-radius: 8px;
          transition: box-shadow 0.2s, background 0.2s;
        }
        @keyframes settingsSlideIn {
          from { transform: translateX(100%); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
        .settings-slide-in { animation: settingsSlideIn 200ms ease-out; }
      `}</style>
      <div ref={settingsScrollRef} className="px-4 sm:px-8 py-4 sm:py-6 overflow-y-auto flex-1 min-h-0 w-full mx-auto" style={{ maxWidth: '720px' }}>
        {openSection === null && (
          <div className="view-header flex items-center justify-between mb-5">
            <h1 className="view-title text-[30px] sm:text-[32px] font-bold tracking-tight">Settings</h1>
            <button
              onClick={() => openSettingsSection('shortcuts')}
              className="w-9 h-9 rounded-full bg-bg-3 flex items-center justify-center text-text2 hover:text-text transition-colors flex-shrink-0"
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}>
                <circle cx="12" cy="12" r="9" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 11v5m0-8h.01" />
              </svg>
            </button>
          </div>
        )}


        {openSection === null ? (
          <div className="max-w-[640px] mx-auto w-full">
            {/* Signed-in account summary */}
            <div className="rounded-[16px] bg-bg-2 border border-border px-4 min-h-[60px] flex items-center justify-between gap-3 mb-4">
              <span className="text-[16px] font-semibold text-text truncate">{getEmail() || 'Not signed in'}</span>
              <span className="flex-shrink-0 px-3 py-1 rounded-full bg-text text-bg text-[12px] font-semibold">Free</span>
            </div>

            {/* Upgrade card */}
            <div className="rounded-[16px] bg-bg-2 border border-border px-5 py-5 mb-6">
              <div className="text-[18px] font-semibold text-text">Want more Retrai?</div>
              <p className="text-[14px] text-text2 mt-1.5 leading-snug max-w-[280px]">
                Upgrade for more usage and capabilities.
              </p>
              <button
                onClick={() => openSettingsSection('billing')}
                className="mt-4 h-9 px-5 rounded-full bg-text text-bg text-[14px] font-semibold hover:opacity-90 transition-opacity active:scale-[0.98]"
              >
                Upgrade
              </button>
            </div>

            {/* Search bar */}
            <div className="relative mt-6">
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-text3 pointer-events-none">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
            </svg>
          </div>
          <input
            type="text"
            placeholder="Search settings…"
            className="w-full bg-bg-2 border border-border rounded-full pl-9 pr-9 py-2.5 text-[14px] text-text placeholder:text-text3 outline-none transition-colors focus:border-accent focus:ring-1 focus:ring-accent/20"
            value={settingsSearch}
            onChange={(e) => setSettingsSearch(e.target.value)}
          />
          {settingsSearch && (
            <button
              className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-[4px] flex items-center justify-center text-text3 hover:text-text hover:bg-bg-4 transition-colors"
              onClick={() => setSettingsSearch('')}
              title="Clear search"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {/* No results state */}
        {isSearchActive && !Object.values(sectionMatches).some(v => v) && (
          <div className="text-center py-16 text-text3">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.2} className="mx-auto mb-3" style={{ color: 'var(--bg4)' }}>
              <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
            </svg>
            <p className="text-[14px] mb-1 text-text2">No matching settings</p>
            <span className="text-[12px]">Try a different search term</span>
          </div>
            )}

            {/* Account group */}
            {(!isSearchActive || sectionMatches.account || sectionMatches.billing || sectionMatches.privacy) && (
              <>
                <SettingsSectionLabel>Account</SettingsSectionLabel>
                <SettingsCard>
                  {([
                    { id: 'account', label: 'Profile', icon: 'profile' },
                    { id: 'billing', label: 'Billing', icon: 'billing' },
                    { id: 'privacy', label: 'Privacy', icon: 'privacy' },
                  ] as const).filter((row) => !isSearchActive || sectionMatches[row.id]).map((row) => (
                    <SettingsNavRow
                      key={row.id}
                      label={row.label}
                      icon={row.icon}
                      onClick={() => openSettingsSection(row.id)}
                    />
                  ))}
                </SettingsCard>
              </>
            )}

            {/* App group */}
            {(!isSearchActive || sectionMatches.general || sectionMatches.capabilities || sectionMatches.mcp || sectionMatches.puter || sectionMatches.shortcuts) && (
              <>
                <SettingsSectionLabel>App</SettingsSectionLabel>
                <SettingsCard>
                  {([
                    { id: 'general', label: 'General', icon: 'general' },
                    { id: 'capabilities', label: 'Capabilities', icon: 'capabilities' },
                    { id: 'mcp', label: 'MCP Servers', icon: 'mcp' },
                    { id: 'puter', label: 'Puter Resources', icon: 'puter' },
                    { id: 'shortcuts', label: 'Shortcuts', icon: 'shortcuts' },
                  ] as const).filter((row) => !isSearchActive || sectionMatches[row.id]).map((row) => (
                    <SettingsNavRow
                      key={row.id}
                      label={row.label}
                      icon={row.icon}
                      onClick={() => openSettingsSection(row.id)}
                    />
                  ))}
                </SettingsCard>
              </>
            )}

            {/* Appearance group */}
            {(!isSearchActive || sectionMatches.appearance) && (
              <>
                <SettingsSectionLabel>Appearance</SettingsSectionLabel>
                <SettingsCard>
                  <div className="px-4 py-4" data-row-key="appearance.colorMode" data-highlight={rowMatches.has('general.appearance') ? 'true' : undefined}>
                    <div className="flex items-center gap-4">
                      <span className="w-5 h-5 flex items-center justify-center text-text2 flex-shrink-0">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z" />
                        </svg>
                      </span>
                      <span className="text-[16px] text-text">Color mode</span>
                    </div>
                    <div className="grid grid-cols-3 gap-3 mt-3">
                      {(['light', 'dark', 'system'] as const).map((mode) => (
                        <button
                          key={mode}
                          onClick={() => handleThemeChange(mode)}
                          className="flex flex-col items-center gap-2"
                          aria-pressed={theme === mode}
                        >
                          <span
                            className={`relative block w-full aspect-[4/3] rounded-[10px] border-2 overflow-hidden transition-colors ${theme === mode ? 'border-accent' : 'border-border'}`}
                            style={{
                              background:
                                mode === 'light' ? '#ececec'
                                  : mode === 'dark' ? '#2f2f2f'
                                    : 'linear-gradient(135deg, #ececec 50%, #3a3a3a 50%)',
                            }}
                          >
                            <span
                              className="absolute left-2 top-2 w-1/2 h-[4px] rounded-full"
                              style={{ background: mode === 'light' ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.45)' }}
                            />
                            <span
                              className="absolute left-2 top-[18px] w-1/3 h-[3px] rounded-full"
                              style={{ background: mode === 'light' ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.25)' }}
                            />
                            <span className="absolute right-2 bottom-2 w-2.5 h-2.5 rounded-full bg-[#e07a5f]" />
                          </span>
                          <span className={`text-[13px] capitalize ${theme === mode ? 'text-accent' : 'text-text3'}`}>{mode}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </SettingsCard>
              </>
            )}

            {/* Sign out */}
            <div className="mt-6 mb-2">
              <SettingsCard>
                <button
                  onClick={() => window.dispatchEvent(new CustomEvent('retrai-sign-out'))}
                  className="w-full flex items-center gap-4 px-4 min-h-[60px] text-left text-[#f87171] hover:bg-[rgba(239,68,68,0.06)] transition-colors"
                >
                  <span className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" />
                    </svg>
                  </span>
                  <span className="text-[16px]">Sign out</span>
                </button>
              </SettingsCard>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between mb-4">
            <button
              onClick={handleSettingsBack}
              className="w-10 h-10 rounded-full bg-bg-3 flex items-center justify-center text-text hover:text-text transition-all active:scale-90"
              aria-label="Back"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 12H5m0 0 6-6m-6 6 6 6" />
              </svg>
            </button>
            <h1 className="text-[20px] font-bold text-text">{sectionTitle(openSection)}</h1>
            {(openSection === 'account' || openSection === 'general') ? (
              <button
                onClick={handleSettingsSave}
                disabled={!profileDirty}
                className="w-10 h-10 rounded-full bg-bg-2 border border-border flex items-center justify-center text-text2 hover:text-text transition-all active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed"
                aria-label="Save"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </button>
            ) : (
              <div className="w-10 h-10" />
            )}
          </div>
        )}
        {openSection !== null && (
        <div className="settings-sections flex flex-col gap-3 settings-slide-in">
          {openSection === 'general' && (
          <div className="bg-bg-2 border border-border rounded-[12px] overflow-hidden">
            <div className="w-full flex items-center justify-between px-4 py-3 border-b border-border">
              <span className="text-[12px] font-bold text-text3 uppercase tracking-[0.07em]"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="inline-block mr-1.5 -mt-0.5 align-middle"><path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" /></svg>General</span>
              
            </div>
            <>
              <div>
                <div className="settings-row flex items-center justify-between px-4 py-3.5 border-b border-border" data-row-key="general.appearance" data-highlight={rowMatches.has('general.appearance') ? "true" : undefined}>
                  <div className="flex-1">
                    <div className="text-[13px] font-medium">Appearance</div>
                    <div className="text-[12px] text-text3">Choose your preferred color theme</div>
                  </div>
                  <div className="flex-shrink-0 ml-4 flex items-center gap-2">
                    <select className="bg-bg-3 border border-border rounded-[8px] px-2.5 py-1 text-[13px] text-text cursor-pointer appearance-none pr-6" value={theme} onChange={(e) => handleThemeChange(e.target.value as any)}>
                      <option value="dark">Dark</option>
                      <option value="light">Light</option>
                      <option value="system">System</option>
                    </select>
                  </div>
                </div>
                <div className="settings-row flex items-center justify-between px-4 py-3.5 border-b border-border" data-row-key="general.defaultModel" data-highlight={rowMatches.has('general.defaultModel') ? "true" : undefined}>
                  <div className="flex-1">
                    <div className="text-[13px] font-medium">Default model</div>
                    <div className="text-[12px] text-text3">AI model used for new conversations</div>
                  </div>
                  <div className="flex-shrink-0 ml-4 flex flex-col items-end gap-1">
                    <select
                      className="bg-bg-3 border border-border rounded-[8px] px-2.5 py-1 text-[13px] text-text cursor-pointer appearance-none pr-6"
                      value={settings.defaultModel}
                      onChange={(e) => actions.saveSetting('defaultModel', e.target.value)}
                    >
                      <option value="auto">Auto (Best match)</option>
                      {Array.from(new Map(MODEL_REGISTRY.map(m => [m.id, m])).values()).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}{m.pricing ? ` — ${m.pricing}` : ''}
                        </option>
                      ))}
                    </select>
                    {settings.defaultModel !== 'auto' && (() => {
                      const entry = getModel(settings.defaultModel);
                      return entry?.pricing ? (
                        <span className="text-[10px] text-text3/70 font-mono whitespace-nowrap">{entry.pricing}</span>
                      ) : null;
                    })()}
                  </div>
                </div>
                <div className="settings-row flex items-center justify-between px-4 py-3.5 border-b border-border" data-row-key="general.sendOnEnter" data-highlight={rowMatches.has('general.sendOnEnter') ? "true" : undefined}>
                  <div className="flex-1">
                    <div className="text-[13px] font-medium">Send on Enter</div>
                    <div className="text-[12px] text-text3">Press <Kbd>Enter</Kbd> to send, <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> for new line</div>
                  </div>
                  <div className="flex-shrink-0 ml-4">
                    <div className={`toggle ${settings.sendOnEnter ? 'on' : ''}`} onClick={() => handleToggle('sendOnEnter', settings.sendOnEnter)} />
                  </div>
                </div>
                <div className="settings-row flex items-center justify-between px-4 py-3.5 border-b border-border" data-row-key="general.accentColor">
                  <div className="flex-1">
                    <div className="text-[13px] font-medium">Accent color</div>
                    <div className="text-[12px] text-text3">Choose the UI accent color</div>
                  </div>
                  <div className="flex-shrink-0 ml-4 flex items-center gap-2">
                    {['#d97706','#3b82f6','#22c55e','#a855f7','#ec4899','#ef4444'].map((c) => (
                      <button
                        key={c}
                        className="w-6 h-6 rounded-full border-2 border-border"
                        style={{ backgroundColor: c }}
                        onClick={() => handleAccentColorChange(c)}
                        title={c}
                      />
                    ))}
                  </div>
                </div>
                <div className="settings-row flex items-center justify-between px-4 py-3.5 border-b border-border" data-row-key="general.customInstructions" data-highlight={rowMatches.has('general.customInstructions') ? "true" : undefined}>
                  <div className="flex-1">
                    <div className="text-[13px] font-medium">Custom instructions</div>
                    <div className="text-[12px] text-text3">Retrai will keep these in mind across all chats</div>
                  </div>
                  <div className="flex-shrink-0 ml-4">
                    <textarea
                      className="bg-bg-3 border border-border rounded-[8px] px-2.5 py-1.5 text-[13px] text-text transition-colors focus:border-border2 w-full max-w-[220px]"
                      style={{ height: '64px', resize: 'vertical' }}
                      placeholder="e.g. Keep explanations brief"
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                    />
                  </div>
                </div>
                <div className="settings-row flex items-center justify-between px-4 py-3.5 border-b border-border" data-row-key="general.customPersona">
                  <div className="flex-1">
                    <div className="text-[13px] font-medium">Custom persona</div>
                    <div className="text-[12px] text-text3">Describe an AI persona (e.g. "a strict code reviewer")</div>
                  </div>
                  <div className="flex-shrink-0 ml-4">
                    <textarea
                      className="bg-bg-3 border border-border rounded-[8px] px-2.5 py-1.5 text-[13px] text-text transition-colors focus:border-border2 w-full max-w-[220px]"
                      style={{ height: '64px', resize: 'vertical' }}
                      placeholder="e.g. A friendly tutor"
                      value={customPersona}
                      onChange={(e) => setCustomPersona(e.target.value)}
                    />
                  </div>
                </div>
                <div className="border-b border-border">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-bg-3/30">
                    <span className="text-[11px] font-semibold text-text2 uppercase tracking-[0.07em]">Notifications</span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3.5 border-b border-border" data-row-key="general.notificationsComplete" data-highlight={rowMatches.has('general.notificationsComplete') ? "true" : undefined}>
                    <div className="flex-1">
                      <div className="text-[13px] font-medium flex items-center gap-1.5"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" /></svg>Response completions</div>
                      <div className="text-[12px] text-text3">Get notified when Retrai has finished a long response</div>
                    </div>
                    <div className="flex-shrink-0 ml-4">
                      <div className={`toggle ${settings.notificationsComplete ? 'on' : ''}`} onClick={() => handleToggle('notificationsComplete', settings.notificationsComplete)} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3.5" data-row-key="general.sound" data-highlight={rowMatches.has('general.sound') ? "true" : undefined}>
                    <div className="flex-1">
                      <div className="text-[13px] font-medium flex items-center gap-1.5"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z" /></svg>Sound effects</div>
                      <div className="text-[12px] text-text3">Play a sound when a response is ready</div>
                    </div>
                    <div className="flex-shrink-0 ml-4">
                      <div className={`toggle ${settings.sound ? 'on' : ''}`} onClick={() => handleToggle('sound', settings.sound)} />
                    </div>
                  </div>
                </div>
                <div className="settings-row flex items-center justify-between px-4 py-3.5" data-row-key="general.sidebarAutoExpand" data-highlight={rowMatches.has('general.sidebarAutoExpand') ? "true" : undefined}>
                  <div className="flex-1">
                    <div className="text-[13px] font-medium flex items-center gap-2">
                      Auto-expand sidebar on hover
                      <span className="group/info relative inline-flex">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="text-text3 cursor-help">
                          <circle cx="12" cy="12" r="10" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 17h.01" />
                        </svg>
                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 px-3 py-2 rounded-[8px] bg-bg-3 border border-border2 text-[11px] text-text2 leading-relaxed shadow-lg opacity-0 group-hover/info:opacity-100 transition-opacity pointer-events-none z-10">
                          When enabled, the sidebar automatically expands when you move your mouse near the left edge of the screen and collapses when you move it away.
                        </div>
                      </span>
                    </div>
                    <div className="text-[12px] text-text3">Sidebar expands on mouse hover near the left edge and collapses on leave</div>
                  </div>
                  <div className="flex-shrink-0 ml-4">
                    <div
                      className={`toggle ${settings.sidebarAutoExpand !== false ? 'on' : ''}`}
                      onClick={() => {
                        const isOn = settings.sidebarAutoExpand !== false;
                        if (isOn) actions.showToast('Auto-expand disabled. Use ⌘B or the sidebar button to expand manually.', 'info');
                        handleToggle('sidebarAutoExpand', isOn);
                      }}
                    />
                  </div>
                </div>
              </div>
            </>
          </div>
          )}

          {openSection === 'account' && (
          <div className="bg-bg-2 border border-border rounded-[12px] overflow-hidden">
            <div className="w-full flex items-center justify-between px-4 py-3 border-b border-border">
              <span className="text-[12px] font-bold text-text3 uppercase tracking-[0.07em]"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="inline-block mr-1.5 -mt-0.5 align-middle"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" /></svg>Account</span>
              
            </div>
            <>
              <div>
                <div className="settings-row flex items-center justify-between px-4 py-3.5 border-b border-border" data-row-key="account.avatar" data-highlight={rowMatches.has('account.avatar') ? "true" : undefined}>
                  <div className="flex-1">
                    <div className="text-[13px] font-medium mb-0.5">Avatar</div>
                    <div className="text-[12px] text-text3">Your profile picture</div>
                  </div>
                  <div className="flex-shrink-0 ml-4 relative group">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      id="avatar-upload"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        handleAvatarFileSelected(file);
                        e.target.value = '';
                      }}
                    />
                    <label htmlFor="avatar-upload" className="block w-14 h-14 rounded-full bg-accent overflow-hidden cursor-pointer group-hover:opacity-90 transition-all relative">
                      {avatarUrl ? <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center font-bold text-[20px] text-white">{initials}</div>}
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded-full">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" /><path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z" /></svg>
                      </div>
                    </label>
                    {avatarUrl && (
                      <button className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-danger text-white flex items-center justify-center hover:bg-[#dc2626] shadow opacity-0 group-hover:opacity-100 transition-all" onClick={async () => { setAvatarUrl(''); await actions.deleteAvatarFile(); actions.saveSetting('avatarUrl', ''); }} title="Remove avatar">
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
                      </button>
                    )}
                  </div>
                </div>
                <div className="settings-row flex items-center justify-between px-4 py-3.5 border-b border-border" data-row-key="account.displayName" data-highlight={rowMatches.has('account.displayName') ? "true" : undefined}>
                  <div className="flex-1"><div className="text-[13px] font-medium">Display name</div></div>
                  <div className="flex-shrink-0 ml-4">
                    <input className="bg-bg-3 border border-border rounded-[8px] px-2.5 py-1.5 text-[13px] text-text w-full max-w-[200px] transition-colors focus:border-border2" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
                  </div>
                </div>
                <div className="settings-row flex items-center justify-between px-4 py-3.5 border-b border-border" data-row-key="account.nickname" data-highlight={rowMatches.has('account.nickname') ? "true" : undefined}>
                  <div className="flex-1"><div className="text-[13px] font-medium">What should Retrai call you?</div></div>
                  <div className="flex-shrink-0 ml-4">
                    <input className="bg-bg-3 border border-border rounded-[8px] px-2.5 py-1.5 text-[13px] text-text w-full max-w-[200px] transition-colors focus:border-border2" value={nickname} onChange={(e) => setNickname(e.target.value)} />
                  </div>
                </div>
                <div className="px-4 py-3 border-b border-border">
                  <div className="text-[11px] font-bold text-text3 uppercase tracking-[0.07em] mb-2.5">About You</div>
                  <div className="flex flex-col gap-3 mb-3">
                    <div className="flex items-center justify-between" data-row-key="account.birthdate" data-highlight={rowMatches.has('account.birthdate') ? "true" : undefined}>
                      <div className="flex-1">
                        <div className="text-[13px] font-medium">Birthdate</div>
                        <div className="text-[12px] text-text3">Used for personalized greetings</div>
                      </div>
                      <div className="flex-shrink-0 ml-4">
                        <input type="date" className="bg-bg-3 border border-border rounded-[8px] px-2.5 py-1.5 text-[13px] text-text w-full max-w-[200px] transition-colors focus:border-border2" value={birthdate} onChange={(e) => setBirthdate(e.target.value)} />
                      </div>
                    </div>
                    <div data-row-key="account.bio" data-highlight={rowMatches.has('account.bio') ? "true" : undefined}>
                      <div className="text-[13px] font-medium">Bio</div>
                      <div className="text-[12px] text-text3">A short description about you or your preferences.</div>
                      <textarea
                        className="mt-2 bg-bg-3 border border-border rounded-[8px] px-2.5 py-2 text-[13px] text-text w-full transition-colors focus:border-border2"
                        rows={4}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Tell Retrai a bit about yourself"
                      />
                    </div>
                  </div>
                  <div data-row-key="account.interests" data-highlight={rowMatches.has('account.interests') ? "true" : undefined}>
                    <div className="text-[13px] font-medium mb-1.5">Interests</div>
                    <div className="text-[12px] text-text3 mb-2">Retrai will tailor responses based on these</div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedInterests.map((interest) => (
                        <span key={interest} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent-bg border border-accent/30 text-[12px] text-accent font-medium">
                          {interest}
                          <button className="ml-0.5 hover:text-accent2 transition-colors" onClick={() => setSelectedInterests((prev) => prev.filter((i) => i !== interest))}>
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
                          </button>
                        </span>
                      ))}
                      {selectedInterests.length === 0 && <span className="text-[12px] text-text3 italic">No interests added yet</span>}
                      <button className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-bg-3 border border-border text-[12px] text-text3 hover:border-border2 hover:text-text2 transition-all" onClick={() => { const newInterest = prompt('Add an interest:'); if (newInterest && newInterest.trim() && !selectedInterests.includes(newInterest.trim())) { setSelectedInterests((prev) => [...prev, newInterest.trim()]); } }}>
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
                        Add
                      </button>
                    </div>
                  </div>
                </div>
                <div className="px-4 py-3 border-b border-border">
                  <div className="text-[11px] font-bold text-text3 uppercase tracking-[0.07em] mb-2.5">About</div>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-[10px] bg-accent flex items-center justify-center font-extrabold text-[18px] text-white flex-shrink-0 overflow-hidden">
                      <img src="/icon-192.png" className="w-full h-full object-cover" alt="R" />
                    </div>
                    <div>
                      <div className="text-[15px] font-bold text-text">Retrai</div>
                      <div className="text-[11px] text-text3">Version {appVersion}</div>
                    </div>
                  </div>
                  <div className="text-[12px] text-text3 leading-relaxed mt-2">
                    Built by Plmns · Powered by Puter<br />
                    Free AI assistant with multi-model support
                  </div>
                </div>
                <div className="flex justify-between items-center px-4 py-3 border-b border-border" data-row-key="account.email" data-highlight={rowMatches.has('account.email') ? "true" : undefined}>
                  <div className="text-[12px] text-text3">
                    <span className="font-medium">Email:</span> {getEmail() || 'Not signed in'}
                  </div>
                  <button className="bg-accent text-white border-none rounded-[8px] px-5 py-2 text-[13px] font-semibold cursor-pointer hover:opacity-85 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed" onClick={handleSettingsSave} disabled={!profileDirty}>
                    Save Changes
                  </button>
                </div>
                <div className="settings-row flex items-center justify-between px-4 py-3.5" data-row-key="account.signOut" data-highlight={rowMatches.has('account.signOut') ? "true" : undefined}>
                  <div className="flex-1">
                    <div className="text-[13px] font-medium">Sign out</div>
                    <div className="text-[12px] text-text3">Sign out of your account</div>
                  </div>
                  <div className="flex-shrink-0 ml-4">
                    <button className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] bg-[rgba(239,68,68,0.1)] text-[#f87171] text-[13px] border border-[rgba(239,68,68,0.2)] cursor-pointer font-medium hover:bg-[rgba(239,68,68,0.2)] transition-colors" onClick={() => window.dispatchEvent(new CustomEvent('retrai-sign-out'))}>
                      <IconSignOut /> Sign Out
                    </button>
                  </div>
                </div>
              </div>
            </>
          </div>
          )}

          {openSection === 'privacy' && (
          <div className="bg-bg-2 border border-border rounded-[12px] overflow-hidden">
            <div className="w-full flex items-center justify-between px-4 py-3 border-b border-border">
              <span className="text-[12px] font-bold text-text3 uppercase tracking-[0.07em]"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="inline-block mr-1.5 -mt-0.5 align-middle"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3c-1.5 0-3.5 1-5 2.5L5 7c-.5.5-1 1.5-1 2.5v4c0 3 3.5 5.5 8 8 4.5-2.5 8-5 8-8v-4c0-1-.5-2-1-2.5l-2-1.5C15.5 4 13.5 3 12 3Z" /><path strokeLinecap="round" strokeLinejoin="round" d="m9 12 2 2 4-4" /></svg>Privacy</span>
              
            </div>
            <>
              <div>
                <div className="flex items-center justify-between px-4 py-3.5 border-b border-border" data-row-key="privacy.memory" data-highlight={rowMatches.has('privacy.memory') ? "true" : undefined}>
                  <div className="flex-1">
                    <div className="text-[13px] font-medium flex items-center gap-1.5"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 0 0 1.5-.189m-1.5.189a6.01 6.01 0 0 1-1.5-.189m3.75 7.478a12.06 12.06 0 0 1-4.5 0m3.75 2.383a14.406 14.406 0 0 1-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 1 0-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" /></svg>AI memory</div>
                    <div className="text-[12px] text-text3">Allow Retrai to remember relevant context from your chats across sessions</div>
                  </div>
                  <div className="flex-shrink-0 ml-4">
                    <div className={`toggle ${settings.memory ? 'on' : ''}`} onClick={() => handleToggle('memory', settings.memory)} />
                  </div>
                </div>

                <div className="px-4 py-3 border-b border-border">
                  {memoriesLoading ? (
                    <div className="flex items-center justify-center py-4">
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" />
                        <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.2s' }} />
                        <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.4s' }} />
                      </div>
                    </div>
                  ) : (
                    <>
                      <label className="text-[11px] font-medium text-text3 uppercase tracking-[0.05em] block mb-1.5">
                        Memory Summary
                      </label>
                      <textarea
                        className="w-full bg-bg-3 border border-border rounded-[8px] px-2.5 py-2 text-[13px] text-text leading-relaxed transition-colors focus:border-border2 resize-none"
                        rows={4}
                        placeholder={memories.length > 0 ? memories[0].content : 'No memories saved yet. Ask Retrai to remember something about you.'}
                        value={editedMemory}
                        onChange={(e) => setEditedMemory(e.target.value)}
                      />
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-[10px] text-text3/70">
                          Retrai auto-summarizes everything it remembers into a single sentence.
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            className="text-[11px] px-2.5 py-1 rounded-[6px] bg-accent text-white font-medium hover:opacity-85 transition-opacity disabled:opacity-40"
                            disabled={!editedMemory.trim() || editedMemory === memories[0]?.content}
                            onClick={async () => {
                              try {
                                const { setSummary } = await import('@/services/memoryService');
                                await setSummary(editedMemory.trim());
                                await loadMemories();
                                actions.showToast('Memory updated', 'success');
                              } catch {
                                actions.showToast('Failed to update memory', 'error');
                              }
                            }}
                          >
                            Save
                          </button>
                          <button
                            className="text-[11px] px-2.5 py-1 rounded-[6px] bg-[rgba(239,68,68,0.1)] text-[#f87171] border border-[rgba(239,68,68,0.2)] hover:bg-[rgba(239,68,68,0.2)] transition-colors"
                            onClick={async () => {
                              try {
                                const { clearMemories } = await import('@/services/memoryService');
                                await clearMemories();
                                setEditedMemory('');
                                await loadMemories();
                                actions.showToast('Memory cleared', 'success');
                              } catch {
                                actions.showToast('Failed to clear memory', 'error');
                              }
                            }}
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    </>                    )}
                </div>

                {/* ─── Incognito Chats Section ─── */}
                <div className="px-4 py-3 border-b border-border bg-bg-3/30">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#f97316" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                      </svg>
                      <span className="text-[11px] font-semibold text-text2 uppercase tracking-[0.07em]">Incognito Chats</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-text3/70">Auto-saved when incognito mode is disabled</span>
                      <button
                        className="px-2.5 py-1 rounded-[6px] bg-accent text-white text-[11px] font-semibold hover:opacity-85 transition-opacity"
                        onClick={async () => {
                          const hackSessions = await loadHackingSessions();
                          if (hackSessions.length === 0) {
                            actions.showToast('No incognito sessions saved', 'info');
                            return;
                          }
                          // Toggle open a mini summary
                          setShowIncognitoSessions(prev => !prev);
                        }}
                      >
                        View ({incognitoSessions.length})
                      </button>
                    </div>
                  </div>
                </div>                  {showIncognitoSessions && (
                  <div className="border-b border-border">
                    {incognitoSessions.length === 0 ? (
                      <div className="px-4 py-4 text-center text-[12px] text-text3 italic">
                        No incognito sessions saved. Incognito sessions are auto-saved in the Privacy section when you disable incognito mode.
                      </div>
                    ) : (
                      <div className="px-4 py-2 space-y-1 max-h-[240px] overflow-y-auto">
                        {incognitoSessions.map((session) => (
                          <div key={session.id} className="flex items-center justify-between px-3 py-2 rounded-[8px] bg-bg-3/50 hover:bg-bg-3 transition-colors group">
                            <div className="flex-1 min-w-0">
                              <div className="text-[12px] font-medium truncate flex items-center gap-1.5">
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#f97316" strokeWidth={2} className="shrink-0">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                                </svg>
                                {session.title}
                              </div>
                              <div className="text-[10px] text-text3 font-mono">
                                {session.messageCount} msg · {new Date(session.savedAt).toLocaleDateString()}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 ml-2 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                className="p-1 rounded-[4px] text-text3 hover:text-accent hover:bg-bg-4 transition-colors"
                                title="Open session in chat"
                                onClick={async () => {
                                  const msgs = await loadHackingSessionMessages(session.id);
                                  if (msgs.length === 0) {
                                    actions.showToast('No messages in this session', 'info');
                                    return;
                                  }
                                  try {
                                    const newSession = await chatService.createSession(session.title || 'Incognito session');
                                    chatService.loadCachedMessages(newSession.id, msgs);
                                    await chatService.saveMessages();

                                    const uid = getUid();
                                    if (uid) {
                                      const index = (await storageService.kvGet(Keys.chatIndex(uid))) || [];
                                      if (Array.isArray(index)) {
                                        const s = index.find((s: any) => s.id === newSession.id);
                                        if (s) {
                                          s.messageCount = msgs.length;
                                          s.updatedAt = Date.now();
                                          await storageService.kvSet(Keys.chatIndex(uid), index);
                                        }
                                      }
                                    }

                                    actions.navigate('chat');
                                    window.dispatchEvent(new CustomEvent('retrai-new-chat', { detail: { sessionId: newSession.id } }));
                                    actions.showToast(`Restored incognito session with ${msgs.length} messages`, 'success');
                                  } catch (err) {
                                    console.error('[SettingsView] Failed to restore incognito session:', err);
                                    actions.showToast('Failed to restore incognito session', 'error');
                                  }
                                }}
                              >
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                                </svg>
                              </button>
                              {/* Export button with dropdown */}
                              <div className="relative group/export">
                                <button
                                  className="p-1 rounded-[4px] text-text3 hover:text-accent hover:bg-bg-4 transition-colors"
                                  title="Export"
                                >
                                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                                  </svg>
                                </button>
                                <div className="absolute right-0 top-full mt-1 w-[120px] bg-bg-2 border border-border2 rounded-[6px] p-0.5 shadow-lg opacity-0 group-hover/export:opacity-100 transition-opacity pointer-events-none group-hover/export:pointer-events-auto z-20">
                                  <button
                                    className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-[4px] text-[11px] text-text2 hover:bg-bg-3 hover:text-text transition-colors"
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      try {
                                        const msgs = await loadHackingSessionMessages(session.id);
                                        if (msgs.length === 0) {
                                          actions.showToast('No messages in this session', 'info');
                                          return;
                                        }
                                        const data = {
                                          title: session.title || 'Incognito session',
                                          exportedAt: new Date().toISOString(),
                                          messageCount: msgs.length,
                                          messages: msgs.map((m: any) => ({
                                            role: m.role,
                                            content: m.content,
                                            createdAt: new Date(m.createdAt).toISOString(),
                                          })),
                                        };
                                        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                                        const url = URL.createObjectURL(blob);
                                        const a = document.createElement('a');
                                        a.href = url;
                                        a.download = `${(session.title || 'incognito_session').replace(/[^a-zA-Z0-9_-]/g, '_')}.json`;
                                        a.click();
                                        URL.revokeObjectURL(url);
                                        actions.showToast('Exported as JSON', 'success');
                                      } catch (err) {
                                        console.error('[SettingsView] Failed to export incognito session as JSON:', err);
                                        actions.showToast('Failed to export as JSON', 'error');
                                      }
                                    }}
                                  >
                                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                                    </svg>
                                    Export JSON
                                  </button>
                                  <button
                                    className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-[4px] text-[11px] text-text2 hover:bg-bg-3 hover:text-text transition-colors"
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      try {
                                        const msgs = await loadHackingSessionMessages(session.id);
                                        if (msgs.length === 0) {
                                          actions.showToast('No messages in this session', 'info');
                                          return;
                                        }
                                        const lines: string[] = [];
                                        lines.push(`# ${session.title || 'Incognito Session'}`);
                                        lines.push(`*Exported on ${new Date().toLocaleString()}*`);
                                        lines.push('');
                                        lines.push('---');
                                        lines.push('');
                                        for (const msg of msgs) {
                                          const role = (msg as any).role === 'user' ? '**You**' : '**Retrai AI**';
                                          lines.push(`${role} — ${new Date((msg as any).createdAt).toLocaleString()}`);
                                          lines.push('');
                                          lines.push((msg as any).content);
                                          lines.push('');
                                          lines.push('---');
                                          lines.push('');
                                        }
                                        const md = lines.join('\n');
                                        const blob = new Blob([md], { type: 'text/markdown' });
                                        const url = URL.createObjectURL(blob);
                                        const a = document.createElement('a');
                                        a.href = url;
                                        a.download = `${(session.title || 'incognito_session').replace(/[^a-zA-Z0-9_-]/g, '_')}.md`;
                                        a.click();
                                        URL.revokeObjectURL(url);
                                        actions.showToast('Exported as Markdown', 'success');
                                      } catch (err) {
                                        console.error('[SettingsView] Failed to export incognito session as Markdown:', err);
                                        actions.showToast('Failed to export as Markdown', 'error');
                                      }
                                    }}
                                  >
                                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                                    </svg>
                                    Export MD
                                  </button>
                                </div>
                              </div>
                              <button
                                className="p-1 rounded-[4px] text-text3 hover:text-[#f87171] hover:bg-[rgba(239,68,68,0.1)] transition-colors"
                                title="Delete this incognito session"
                                onClick={async () => {
                                  await deleteHackingSession(session.id);
                                  setIncognitoSessions(prev => prev.filter(s => s.id !== session.id));
                                  actions.showToast('Incognito session deleted', 'info');
                                }}
                              >
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                                </svg>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {incognitoSessions.length > 0 && (
                      <div className="px-4 py-2 border-t border-border">
                        <button
                          className="text-[11px] px-2.5 py-1 rounded-[6px] bg-[rgba(239,68,68,0.1)] text-[#f87171] border border-[rgba(239,68,68,0.2)] hover:bg-[rgba(239,68,68,0.2)] transition-colors"
                          onClick={async () => {
                            await clearAllHackingSessions();
                            setIncognitoSessions([]);
                            actions.showToast('All incognito sessions cleared', 'success');
                          }}
                        >
                          Clear all incognito sessions
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="settings-row flex items-center justify-between px-4 py-3.5 border-b border-border" data-row-key="privacy.clearChatHistory" data-highlight={rowMatches.has('privacy.clearChatHistory') ? "true" : undefined}>
                  <div className="flex-1">
                    <div className="text-[13px] font-medium">Clear chat history</div>
                    <div className="text-[12px] text-text3">Delete all conversations from storage</div>
                  </div>
                  <div className="flex-shrink-0 ml-4">
                    {countdown?.action === 'chat' ? (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#f87171] font-mono tabular-nums">Deleting in {countdown.seconds}...</span>
                        <button className="px-3 py-1.5 rounded-[8px] bg-bg-3 text-text3 text-[12px] border border-border hover:bg-bg-4 transition-colors" onClick={cancelCountdown}>
                          Cancel
                        </button>
                      </div>
                    ) : confirmingClearChat ? (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#f87171]">Delete all chats?</span>
                        <button className="px-3 py-1.5 rounded-[8px] bg-[rgba(239,68,68,0.2)] text-[#f87171] text-[12px] font-semibold border border-[rgba(239,68,68,0.3)] hover:bg-[rgba(239,68,68,0.3)] transition-colors" onClick={() => startCountdown('chat')}>
                          <IconDelete /> Confirm
                        </button>
                        <button className="px-3 py-1.5 rounded-[8px] bg-bg-3 text-text3 text-[12px] border border-border hover:bg-bg-4 transition-colors" onClick={() => setConfirmingClearChat(false)}>
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] bg-[rgba(239,68,68,0.1)] text-[#f87171] text-[13px] border border-[rgba(239,68,68,0.2)] cursor-pointer font-medium hover:bg-[rgba(239,68,68,0.2)] transition-colors" onClick={() => { setConfirmingClearChat(true); setConfirmingClearAll(false); }}>
                        <IconDelete /> Clear
                      </button>
                    )}
                  </div>
                </div>
                <div className="border-t-2 border-[rgba(239,68,68,0.2)] bg-[rgba(239,68,68,0.04)] px-4 py-4">
                  <div className="flex items-center gap-2 mb-2">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                    </svg>
                    <span className="text-[12px] font-bold text-[#f87171] uppercase tracking-[0.07em]">Danger Zone</span>
                  </div>
                  <div className="flex items-center justify-between" data-row-key="privacy.dangerZone" data-highlight={rowMatches.has('privacy.dangerZone') ? "true" : undefined}>
                    <div className="flex-1">
                      <div className="text-[13px] font-medium text-text">Clear all data</div>
                      <div className="text-[12px] text-text3">Delete all chats, memories, and preferences from Puter</div>
                    </div>
                    <div className="flex-shrink-0 ml-4">
                    {countdown?.action === 'all' ? (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#f87171] font-mono tabular-nums">Deleting in {countdown.seconds}...</span>
                        <button className="px-3 py-1.5 rounded-[8px] bg-bg-3 text-text3 text-[12px] border border-border hover:bg-bg-4 transition-colors" onClick={cancelCountdown}>
                          Cancel
                        </button>
                      </div>
                    ) : confirmingClearAll ? (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#f87171]">Destroy everything?</span>
                        <button className="px-3 py-1.5 rounded-[8px] bg-[rgba(239,68,68,0.2)] text-[#f87171] text-[12px] font-semibold border border-[rgba(239,68,68,0.3)] hover:bg-[rgba(239,68,68,0.3)] transition-colors" onClick={() => startCountdown('all')}>
                          <IconDelete /> Confirm
                        </button>
                        <button className="px-3 py-1.5 rounded-[8px] bg-bg-3 text-text3 text-[12px] border border-border hover:bg-bg-4 transition-colors" onClick={() => setConfirmingClearAll(false)}>
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] bg-[rgba(239,68,68,0.15)] text-[#f87171] text-[13px] border border-[rgba(239,68,68,0.3)] cursor-pointer font-medium hover:bg-[rgba(239,68,68,0.25)] transition-colors" onClick={() => setConfirmingClearAll(true)}>
                        <IconDelete /> Clear Data
                      </button>
                    )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          </div>
          )}

          {openSection === 'billing' && (
          <div className="bg-bg-2 border border-border rounded-[12px] overflow-hidden">
            <div className="w-full flex items-center justify-between px-4 py-3 border-b border-border">
              <span className="text-[12px] font-bold text-text3 uppercase tracking-[0.07em]"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="inline-block mr-1.5 -mt-0.5 align-middle"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 0 0 2.25-2.25V6.75A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25v10.5A2.25 2.25 0 0 0 4.5 19.5Z" /></svg>Billing</span>
              
            </div>
            <>
              <div>
                <div className="flex items-center justify-between px-4 py-3.5" data-row-key="billing.plan" data-highlight={rowMatches.has('billing.plan') ? "true" : undefined}>
                  <div className="flex-1">
                    <div className="text-[13px] font-medium flex items-center gap-1.5"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 0 0-2.25-2.25H15a3 3 0 1 1-6 0H5.25A2.25 2.25 0 0 0 3 12m18 0v6a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 18v-6m18 0V9M3 12V9m18 0a2.25 2.25 0 0 0-2.25-2.25H5.25A2.25 2.25 0 0 0 3 9m18 0V6a2.25 2.25 0 0 0-2.25-2.25H5.25A2.25 2.25 0 0 0 3 6v3" /></svg>Plan</div>
                    <div className="text-[12px] text-text3">Free tier — unlimited messages with free models</div>
                  </div>
                  <div className="flex-shrink-0 ml-4">
                    <button className="px-4 py-1.5 rounded-[8px] bg-accent text-white text-[12px] font-semibold hover:opacity-85 transition-opacity">Upgrade</button>
                  </div>
                </div>
              </div>
            </>
          </div>
          )}

          {openSection === 'capabilities' && (
          <div className="bg-bg-2 border border-border rounded-[16px] overflow-hidden">
            <>
              <div>
                {[
                  { key: 'webSearch', label: 'Web search', icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253M3 12a8.959 8.959 0 0 0 .284 2.253" /></svg>, desc: 'Allow Retrai to search the internet for current information' },
                  { key: 'codeExecution', label: 'Code execution', icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" /></svg>, desc: 'Run JavaScript, TypeScript, and Python in a sandbox' },
                  { key: 'artifactsOn', label: 'Artifacts', icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" /></svg>, desc: 'Generate code, documents, and designs in a dedicated panel' },
                  { key: 'visuals', label: 'Inline visualizations', beta: true, icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z" /></svg>, desc: 'Allow Retrai to generate charts and diagrams in chat' },
                  { key: 'connectors', label: 'Connector discovery', icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" /></svg>, desc: 'Let Retrai surface relevant tools and integrations' },
                ].map((item) => {
                  const rowKey = 'capabilities.' + item.key;
                  return (
                  <div key={item.key} className="flex items-start gap-4 px-4 py-4 border-b border-border last:border-b-0" data-row-key={rowKey} data-highlight={rowMatches.has(rowKey) ? "true" : undefined}>
                    <div className="flex-shrink-0 text-text2 mt-0.5 [&_svg]:w-[21px] [&_svg]:h-[21px]">{item.icon}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[16px] text-text leading-snug">{item.label}</span>
                        {(item as any).beta && (
                          <span className="px-2 py-[2px] rounded-full bg-bg-3 text-[11px] font-medium text-text2 leading-tight">Beta</span>
                        )}
                      </div>
                      <div className="text-[14px] text-text2/85 leading-[1.45] mt-1">{item.desc}</div>
                    </div>
                    <div className="flex-shrink-0 mt-1">
                      <div className={`toggle ${(settings as any)[item.key] ? 'on' : ''}`} onClick={() => handleToggle(item.key, (settings as any)[item.key])} />
                    </div>
                  </div>
                  );
                })}
              </div>
            </>
          </div>
          )}

          {openSection === 'mcp' && (
          <div className="bg-bg-2 border border-border rounded-[12px] overflow-hidden">
            <div className="w-full flex items-center justify-between px-4 py-3 border-b border-border">
              <span className="text-[12px] font-bold text-text3 uppercase tracking-[0.07em]">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="inline-block mr-1.5 -mt-0.5 align-middle"><path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" /></svg>MCP Servers
                {mcpToolCount > 0 && (
                  <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-[rgba(59,130,246,0.15)] text-[10px] font-semibold text-accent leading-tight align-middle">
                    {mcpToolCount} tool{mcpToolCount !== 1 ? 's' : ''}
                  </span>
                )}
              </span>
              
            </div>
            <>
              <div>
                <div className="px-4 py-3 border-b border-border bg-bg-3/30">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-text2 uppercase tracking-[0.07em]">
                      Connected Servers
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        className="flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-[#6c5ce7] text-white text-[11px] font-semibold hover:opacity-85 transition-opacity"
                        onClick={handleAddPuterMcp}
                        title="Connect to Puter MCP Server (mcp.puter.com) — filesystem, hosting, workers, apps & more"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253M3 12a8.959 8.959 0 0 0 .284 2.253" />
                        </svg>
                        Puter MCP
                      </button>
                      <button
                        className="flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-accent text-white text-[11px] font-semibold hover:opacity-85 transition-opacity"
                        onClick={() => { setShowMcpForm(!showMcpForm); setMcpFormError(''); }}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                        </svg>
                        {showMcpForm ? 'Cancel' : 'Add'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Add Server Form */}
                {showMcpForm && (
                  <div className="px-4 py-3 border-b border-border bg-bg-3/20">
                    <div className="flex flex-col gap-2.5">
                      <div>
                        <label className="text-[11px] font-medium text-text3 uppercase tracking-[0.05em] block mb-1">Server Name</label>
                        <input
                          className="w-full bg-bg-3 border border-border rounded-[8px] px-2.5 py-1.5 text-[13px] text-text transition-colors focus:border-border2"
                          placeholder="e.g. My Database"
                          value={mcpFormName}
                          onChange={(e) => setMcpFormName(e.target.value)}
                        />
                      </div>
                      <div>
                          <label className="text-[11px] font-medium text-text3 uppercase tracking-[0.05em] block mb-1">URL</label>
                          <input
                            className="w-full bg-bg-3 border border-border rounded-[8px] px-2.5 py-1.5 text-[13px] text-text font-mono transition-colors focus:border-border2"
                            placeholder="http://localhost:3000/mcp"
                            value={mcpFormUrl}
                            onChange={(e) => setMcpFormUrl(e.target.value)}
                          />
                        </div>
                      {mcpFormError && (
                        <div className="text-[11px] text-[#f87171] bg-[rgba(239,68,68,0.1)] border border-[rgba(239,68,68,0.2)] rounded-[6px] px-2.5 py-1.5">
                          {mcpFormError}
                        </div>
                      )}
                      <button
                        className="w-full py-2 rounded-[8px] bg-accent text-white text-[13px] font-semibold hover:opacity-85 transition-opacity"
                        onClick={handleMcpAdd}
                      >
                        Add &amp; Connect
                      </button>
                    </div>
                  </div>
                )}

                {/* Server List */}
                {mcpServers.length === 0 && !showMcpForm ? (
                  <div className="px-4 py-6 text-center text-[12px] text-text3 border-b border-border">
                    <div className="mb-2">
                      <svg className="mx-auto w-8 h-8 text-text3/40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
                      </svg>
                    </div>
                    <p>No MCP servers configured.</p>
                    <p className="mt-1">Add a server to extend Retrai with external tools.</p>
                    <div className="mt-4 flex flex-col items-center gap-2">
                      <button
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[#6c5ce7] text-white text-[13px] font-semibold hover:opacity-85 transition-opacity"
                        onClick={handleAddPuterMcp}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253M3 12a8.959 8.959 0 0 0 .284 2.253" />
                        </svg>
                        Quick Add Puter MCP
                      </button>
                      <span className="text-[10px] text-text3/60">Zero-config — connects automatically via OAuth</span>
                    </div>
                  </div>
                ) : (
                  mcpServers.map((srv) => (
                    <div key={srv.config.id} className="px-4 py-3 border-b border-border hover:bg-bg-3/30 transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className={`inline-block w-2 h-2 rounded-full flex-shrink-0 ${
                              srv.state === 'connected' ? 'bg-[#22c55e] shadow-[0_0_6px_rgba(34,197,94,0.5)]' :
                              srv.state === 'connecting' ? 'bg-[#fbbf24] animate-pulse' :
                              srv.state === 'error' ? 'bg-[#ef4444]' :
                              'bg-text3/30'
                            }`} />
                            <span className="text-[13px] font-medium truncate">{srv.config.name}</span>
                            <span className="text-[10px] text-text3 font-mono bg-bg-3 px-1.5 py-0.5 rounded-[4px]">
                              {srv.config.transport.toUpperCase()}
                            </span>
                            {srv.serverInfo && (
                              <span className="text-[10px] text-text3 truncate max-w-[120px]">
                                {srv.serverInfo.name} v{srv.serverInfo.version}
                              </span>
                            )}
                          </div>
                          {srv.state === 'connected' && srv.tools.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {srv.tools.slice(0, 8).map((tool) => (
                                <span key={tool.name} className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-accent-bg/50 border border-accent/15 text-[10px] text-accent font-medium">
                                  {tool.name}
                                </span>
                              ))}
                              {srv.tools.length > 8 && (
                                <span className="text-[10px] text-text3 px-1">+{srv.tools.length - 8} more</span>
                              )}
                            </div>
                          )}
                          {srv.state === 'error' && srv.error && (
                            <div className="mt-1 text-[11px] text-[#f87171]">{srv.error}</div>
                          )}
                          {srv.config.transport === 'sse' && srv.config.url && (
                            <div className="mt-1 text-[10px] text-text3 font-mono truncate">{srv.config.url}</div>
                          )}

                        </div>
                        <div className="flex-shrink-0 flex items-center gap-1.5">
                          {srv.state === 'connected' ? (
                            <button
                              className="px-2.5 py-1 rounded-[6px] bg-bg-3 text-text2 text-[11px] border border-border hover:bg-bg-4 transition-colors"
                              onClick={() => handleMcpDisconnect(srv.config.id)}
                            >
                              Disconnect
                            </button>
                          ) : (
                            <button
                              className="px-2.5 py-1 rounded-[6px] bg-accent text-white text-[11px] font-semibold hover:opacity-85 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                              disabled={srv.state === 'connecting' || connectingId === srv.config.id}
                              onClick={() => handleMcpConnect(srv.config.id)}
                            >
                              {srv.state === 'connecting' || connectingId === srv.config.id ? 'Connecting...' : 'Connect'}
                            </button>
                          )}
                          <button
                            className="p-1.5 rounded-[6px] text-text3 hover:text-[#f87171] hover:bg-[rgba(239,68,68,0.1)] transition-all"
                            onClick={() => handleMcpRemove(srv.config.id)}
                            title="Remove server"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}

                {/* Footer summary */}
                {mcpServers.length > 0 && (
                  <div className="px-4 py-2.5 text-[11px] text-text3 bg-bg-3/20">
                    {mcpServers.filter(s => s.state === 'connected').length} connected{' '}
                    · {mcpToolCount} tool{mcpToolCount !== 1 ? 's' : ''} registered
                  </div>
                )}
              </div>
            </>
          </div>
          )}

          {openSection === 'puter' && (
          <div className="bg-bg-2 border border-border rounded-[12px] overflow-hidden">
            <div className="w-full flex items-center justify-between px-4 py-3 border-b border-border">
              <span className="text-[12px] font-bold text-text3 uppercase tracking-[0.07em]"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="inline-block mr-1.5 -mt-0.5 align-middle"><path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253M3 12a8.959 8.959 0 0 0 .284 2.253" /></svg>Puter Resources</span>
              
            </div>
            <>
              <PuterResources />
            </>
          </div>
          )}

          {openSection === 'shortcuts' && (
          <div className="bg-bg-2 border border-border rounded-[12px] overflow-hidden">
            <div className="w-full flex items-center justify-between px-4 py-3 border-b border-border">
              <span className="text-[12px] font-bold text-text3 uppercase tracking-[0.07em]"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="inline-block mr-1.5 -mt-0.5 align-middle"><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" /></svg>Shortcuts</span>
              
            </div>
            <>
              <div className="px-4 py-3.5 space-y-1">
                {[
                  { keys: '⌘K / Ctrl+K', desc: 'Open search' },
                  { keys: '⌘N / Ctrl+N', desc: 'New conversation' },
                  { keys: '⌘, / Ctrl+,', desc: 'Open settings' },
                  { keys: '⌘B / Ctrl+B', desc: 'Toggle sidebar' },
                  { keys: '⌘/', desc: 'Keyboard shortcuts' },
                  { keys: 'Escape', desc: 'Close modals' },
                  { keys: 'Enter', desc: 'Send message' },
                  { keys: 'Shift+Enter', desc: 'New line' },
                  { keys: '↑ / ↓', desc: 'Navigate chat list' },
                ].map((item) => (
                  <div key={item.keys} className="flex items-center justify-between px-2.5 py-1.5 rounded-[6px] hover:bg-bg-3 transition-colors">
                    <span className="text-[12px] text-text2">{item.desc}</span>
                    <span className="text-[10px] font-mono text-text3 flex items-center gap-1">
                      {item.keys.split(' ').map((part, i) => (
                        <span key={i}>
                          {part.startsWith('⌘') || part.startsWith('Ctrl') || part.startsWith('Shift') || part === 'Enter' || part === 'Escape' || part === '↑' || part === '↓' ? (
                            <kbd className="px-1.5 py-0.5 rounded-[3px] bg-bg-3 text-text3 border border-border font-mono text-[9px]">{part}</kbd>
                          ) : (
                            <span className="text-text3/50 mx-0.5">{part}</span>
                          )}
                        </span>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </>
          </div>
          )}







        </div>
        )}
      </div>
    </div>
  );
}
