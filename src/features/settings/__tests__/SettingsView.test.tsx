import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

// ─── Mocks ───

// Mock memoryService BEFORE any imports
const mockLoadMemories = vi.fn();
const mockDeleteMemory = vi.fn();
const mockClearMemories = vi.fn();
const mockSaveMemory = vi.fn();

vi.mock('@/services/memoryService', () => ({
  loadMemories: (...args: any[]) => mockLoadMemories(...args),
  deleteMemory: (...args: any[]) => mockDeleteMemory(...args),
  clearMemories: (...args: any[]) => mockClearMemories(...args),
  saveMemory: (...args: any[]) => mockSaveMemory(...args),
}));

// Track the last undo action callback
let lastUndoCallback: (() => void) | null = null;

const mockShowToast = vi.fn((_msg: string, _type?: string, action?: { label: string; onClick: () => void }) => {
  if (action?.label === 'Undo') {
    lastUndoCallback = action.onClick;
  }
});

vi.mock('@/context/AppContext', () => ({
  useApp: () => ({
    state: {
      settings: {
        displayName: 'Test User',
        nickname: 'Test',
        instructions: '',
        theme: 'dark',
        defaultModel: 'auto',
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
        birthdate: '',
        interests: [],
        avatarUrl: '',
      },
      user: { uuid: 'test-uuid', username: 'testuser', name: 'Test User' },
      chats: [],
    },
    dispatch: vi.fn(),
    actions: {
      showToast: mockShowToast,
      saveSetting: vi.fn(),
      signOut: vi.fn(),
      navigate: vi.fn(),
      toggleSidebar: vi.fn(),
      closeSidebar: vi.fn(),
      boot: vi.fn(),
      setUser: vi.fn(),
      signIn: vi.fn(),
      setShowOnboarding: vi.fn(),
      completeOnboarding: vi.fn(),
      loadChats: vi.fn(),
      loadArtifacts: vi.fn(),
      loadProjects: vi.fn(),
      loadSettings: vi.fn(),
      applyUserTheme: vi.fn(),
    },
  }),
}));

vi.mock('@/services/authService', () => ({
  getDisplayName: () => 'Test User',
  getEmail: () => 'test@example.com',
  getUid: () => 'test-uuid',
}));

vi.mock('@/services/storageService', () => ({
  kvGet: vi.fn().mockRejectedValue(new Error('not found')),
  kvSet: vi.fn(),
  kvDel: vi.fn(),
  kvList: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/services/keys', () => ({
  Keys: {
    chatIndex: (uid?: string) => 'retrai:chat:index:' + (uid || 'guest'),
    settingsKey: (uid: string | undefined, name: string) => 'retrai:settings:' + (uid || 'guest') + ':' + name,
  },
}));

vi.mock('@/utils/helpers', () => ({
  formatDateTime: () => 'Jan 1, 12:00 PM',
  applyTheme: vi.fn(),
}));

import { SettingsView } from '../SettingsView';

// ─── Sample Data ───
const sampleMemories = [
  { id: 'mem-1', content: 'User likes pizza', createdAt: 1000 },
  { id: 'mem-2', content: 'User works at Acme Corp', createdAt: 2000 },
  { id: 'mem-3', content: 'User enjoys hiking and swimming', createdAt: 3000 },
];

// ─── Helper ───
async function openMemoriesSection() {
  mockLoadMemories.mockResolvedValue(sampleMemories);
  render(<SettingsView />);

  // Wait for initial load to complete (memories loaded in useEffect)
  await waitFor(() => {
    expect(mockLoadMemories).toHaveBeenCalled();
  });

  // Open the Memories accordion — need to find the button with text "Memories"
  const memoriesBtn = screen.getByRole('button', { name: /memories/i });
  fireEvent.click(memoriesBtn);
}

describe('SettingsView - Memory Features', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastUndoCallback = null;
    mockLoadMemories.mockResolvedValue(sampleMemories);
    mockDeleteMemory.mockResolvedValue(undefined);
    mockClearMemories.mockResolvedValue(undefined);
    mockSaveMemory.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ═══════════════════════════════════════════════════════════
  //  MEMORY SEARCH
  // ═══════════════════════════════════════════════════════════
  describe('Memory Search', () => {
    it('renders search input when memories section is open', async () => {
      await openMemoriesSection();
      expect(screen.getByPlaceholderText('Search memories…')).toBeInTheDocument();
    });

    it('shows all memories when search is empty', async () => {
      await openMemoriesSection();

      expect(screen.getByText('User likes pizza')).toBeInTheDocument();
      expect(screen.getByText('User works at Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('User enjoys hiking and swimming')).toBeInTheDocument();
    });

    it('filters memories when searching by keyword', async () => {
      await openMemoriesSection();

      const searchInput = screen.getByPlaceholderText('Search memories…');
      fireEvent.change(searchInput, {
        target: { value: 'pizza' },
      });

      expect(searchInput).toHaveValue('pizza');
      expect(screen.getByText('User likes pizza')).toBeInTheDocument();
      expect(screen.queryByText('User works at Acme Corp')).not.toBeInTheDocument();
      expect(screen.queryByText('User enjoys hiking and swimming')).not.toBeInTheDocument();
    });

    it('is case insensitive in search', async () => {
      await openMemoriesSection();

      const searchInput = screen.getByPlaceholderText('Search memories…');
      fireEvent.change(searchInput, {
        target: { value: 'PIZZA' },
      });

      expect(searchInput).toHaveValue('PIZZA');
      expect(screen.getByText('User likes pizza')).toBeInTheDocument();
    });

    it('shows empty state when search finds nothing', async () => {
      await openMemoriesSection();

      fireEvent.change(screen.getByPlaceholderText('Search memories…'), {
        target: { value: 'nonexistent' },
      });

      expect(screen.getByText('No memories match your search')).toBeInTheDocument();
      expect(screen.getByText('Try a different search term')).toBeInTheDocument();
    });

    it('clears search and shows all memories when X is clicked', async () => {
      await openMemoriesSection();

      // Type a search
      const searchInput = screen.getByPlaceholderText('Search memories…');
      fireEvent.change(searchInput, { target: { value: 'pizza' } });

      expect(screen.queryByText('User works at Acme Corp')).not.toBeInTheDocument();

      // Click the clear search button
      const clearSearchBtn = screen.getByTestId('clear-search');
      fireEvent.click(clearSearchBtn);

      // Search should be cleared
      expect(searchInput).toHaveValue('');

      // All memories should be visible again
      expect(screen.getByText('User likes pizza')).toBeInTheDocument();
      expect(screen.getByText('User works at Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('User enjoys hiking and swimming')).toBeInTheDocument();
    });
  });

  // ═══════════════════════════════════════════════════════════
  //  UNDO MEMORY DELETE
  // ═══════════════════════════════════════════════════════════
  describe('Undo Memory Delete', () => {
    it('shows undo toast when a memory is deleted', async () => {
      await openMemoriesSection();

      // Click delete button on first memory
      const deleteBtns = screen.getAllByTitle('Delete this memory');
      fireEvent.click(deleteBtns[0]);

      await waitFor(() => {
        expect(mockDeleteMemory).toHaveBeenCalledWith('mem-1');
      });

      expect(mockShowToast).toHaveBeenCalledWith(
        'Memory deleted',
        'success',
        expect.objectContaining({ label: 'Undo' })
      );
    });

    it('removes memory from the list after delete', async () => {
      await openMemoriesSection();

      expect(screen.getByText('User likes pizza')).toBeInTheDocument();

      const deleteBtns = screen.getAllByTitle('Delete this memory');
      fireEvent.click(deleteBtns[0]);

      await waitFor(() => {
        expect(screen.queryByText('User likes pizza')).not.toBeInTheDocument();
      });
    });

    it('restores memory when undo callback executes', async () => {
      await openMemoriesSection();

      // Delete first memory
      fireEvent.click(screen.getAllByTitle('Delete this memory')[0]);

      await waitFor(() => {
        expect(mockDeleteMemory).toHaveBeenCalled();
      });

      // Undo callback should be captured
      const callback = lastUndoCallback;
      expect(callback).not.toBeNull();

      // Execute undo
      if (callback) {
        await act(async () => {
          await callback();
        });
      }

      // saveMemory should have been called with the deleted memory
      expect(mockSaveMemory).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'mem-1', content: 'User likes pizza' })
      );
    });

    it('shows error toast when restore fails', async () => {
      mockSaveMemory.mockRejectedValueOnce(new Error('Save failed'));

      await openMemoriesSection();

      fireEvent.click(screen.getAllByTitle('Delete this memory')[0]);

      await waitFor(() => {
        expect(mockDeleteMemory).toHaveBeenCalled();
      });

      // Execute undo
      const callback = lastUndoCallback;
      expect(callback).not.toBeNull();
      if (callback) {
        await act(async () => {
          await callback();
        });
      }

      expect(mockShowToast).toHaveBeenCalledWith('Failed to restore memory', 'error');
    });

    it('shows success toast when undo restores memory', async () => {
      await openMemoriesSection();

      fireEvent.click(screen.getAllByTitle('Delete this memory')[0]);

      await waitFor(() => {
        expect(mockDeleteMemory).toHaveBeenCalled();
      });

      const callback = lastUndoCallback;
      if (callback) {
        await act(async () => {
          await callback();
        });
      }

      expect(mockShowToast).toHaveBeenCalledWith('Memory restored', 'success');
    });
  });

  // ═══════════════════════════════════════════════════════════
  //  TWO-STEP CLEAR ALL MEMORY
  // ═══════════════════════════════════════════════════════════
  describe('Two-Step Clear All Memory', () => {
    it('shows Clear All button in danger zone', async () => {
      await openMemoriesSection();

      expect(screen.getByText('Danger Zone')).toBeInTheDocument();
      expect(screen.getByText('Clear All')).toBeInTheDocument();
    });

    it('shows Cancel and Yes buttons after clicking Clear All', async () => {
      await openMemoriesSection();

      fireEvent.click(screen.getByText('Clear All'));

      expect(screen.getByText('Cancel')).toBeInTheDocument();
      expect(screen.getByText('Yes, clear all')).toBeInTheDocument();
    });

    it('hides confirmation when Cancel is clicked', async () => {
      await openMemoriesSection();

      fireEvent.click(screen.getByText('Clear All'));
      expect(screen.getByText('Cancel')).toBeInTheDocument();

      fireEvent.click(screen.getByText('Cancel'));

      // Clear All should be visible again and Cancel/Yes should be gone
      expect(screen.getByText('Clear All')).toBeInTheDocument();
      expect(screen.queryByText('Cancel')).not.toBeInTheDocument();
      expect(screen.queryByText('Yes, clear all')).not.toBeInTheDocument();
    });

    it('clears all memories when Yes, clear all is clicked', async () => {
      await openMemoriesSection();

      // Verify memories are shown
      expect(screen.getByText('User likes pizza')).toBeInTheDocument();

      fireEvent.click(screen.getByText('Clear All'));
      fireEvent.click(screen.getByText('Yes, clear all'));

      await waitFor(() => {
        expect(mockClearMemories).toHaveBeenCalledTimes(1);
      });

      expect(mockShowToast).toHaveBeenCalledWith('All memory cleared', 'success');
    });

    it('shows error toast when clear all fails', async () => {
      mockClearMemories.mockRejectedValueOnce(new Error('Clear failed'));

      await openMemoriesSection();

      fireEvent.click(screen.getByText('Clear All'));
      fireEvent.click(screen.getByText('Yes, clear all'));

      await waitFor(() => {
        expect(mockClearMemories).toHaveBeenCalled();
      });

      expect(mockShowToast).toHaveBeenCalledWith('Failed to clear memory', 'error');
    });
  });
});
