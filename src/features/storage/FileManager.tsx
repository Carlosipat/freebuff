/**
 * FileManager.tsx — Puter FS File Browser
 *
 * Full file management UI for Puter virtual filesystem:
 * - Directory listing with breadcrumbs
 * - Upload files via input
 * - Download via getReadURL
 * - Rename, delete, create folder
 * - Image previews
 * - File size formatting
 */

import { useState, useEffect, useCallback } from 'react';
import { getUid } from '@/services/authService';
import { useApp } from '@/context/AppContext';
import * as storageService from '@/services/storageService';
import { formatFileSize } from '@/utils/helpers';

interface FsEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  isFile: boolean;
  size?: number;
  modifiedAt?: number;
  /** Read URL for direct access (images, audio, video) */
  readUrl?: string;
}

interface TreeNode {
  name: string;
  path: string;
}

function DirTreeNode({
  name,
  path,
  depth,
  currentPath,
  onNavigate,
}: {
  name: string;
  path: string;
  depth: number;
  currentPath: string;
  onNavigate: (path: string) => void;
}) {
  const uid = getUid();
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<TreeNode[]>([]);
  const [loading, setLoading] = useState(false);
  const isActive = currentPath === path || currentPath.startsWith(path ? path + '/' : '/');

  const loadChildren = useCallback(async () => {
    if (children.length > 0 || loading) return;
    setLoading(true);
    try {
      const dirPath = path ? `users/${uid}/${path}` : `users/${uid}`;
      const entries = await storageService.fsReaddir(dirPath);
      const dirs = (entries || [])
        .filter((e: any) => e && (e.isDirectory || e.isDir || e.is_dir))
        .map((e: any) => ({
          name: e.name,
          path: path ? `${path}/${e.name}` : e.name,
        } as TreeNode))
        .sort((a: any, b: any) => a.name.localeCompare(b.name));
      setChildren(dirs);
    } catch {}
    setLoading(false);
  }, [path, uid, children.length, loading]);

  const handleToggle = useCallback(() => {
    if (!expanded && children.length === 0) {
      loadChildren();
    }
    setExpanded(prev => !prev);
  }, [expanded, children.length, loadChildren]);

  return (
    <div>
      <button
        className={`w-full flex items-center gap-1 px-2 py-1 text-[12px] rounded-[4px] transition-colors ${
          isActive
            ? 'bg-accent-bg text-accent font-medium'
            : 'text-text2 hover:bg-bg-3 hover:text-text'
        }`}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        onClick={() => {
          onNavigate(path);
          if (!expanded && children.length === 0) {
            loadChildren();
          }
          setExpanded(true);
        }}
      >
        {/* Expand/collapse arrow */}
        <span className="w-3.5 flex-shrink-0 flex items-center justify-center">
          {loading ? (
            <svg className="animate-spin" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
            </svg>
          ) : (
            <svg
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              className={`transition-transform duration-150 ${expanded ? 'rotate-90' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                handleToggle();
              }}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="m9 5 7 7-7 7" />
            </svg>
          )}
        </span>
        {/* Folder icon */}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="text-accent shrink-0">
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
        </svg>
        {/* Name */}
        <span className="truncate">{name || '~'}</span>
      </button>
      {/* Children */}
      {expanded && children.length > 0 && (
        <div>
          {children.map((child) => (
            <DirTreeNode
              key={child.path}
              name={child.name}
              path={child.path}
              depth={depth + 1}
              currentPath={currentPath}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function FileManager() {
  const { actions } = useApp();
  const [currentPath, setCurrentPath] = useState('');
  const [entries, setEntries] = useState<FsEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<FsEntry | null>(null);
  const uid = getUid();
  const isGuest = !uid || uid === 'guest';

  // Breadcrumb segments
  const breadcrumbs = currentPath
    ? currentPath.split('/').filter(Boolean)
    : [];

  const loadDirectory = useCallback(async (path: string) => {
    if (!uid || isGuest) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const dirPath = path ? `users/${uid}/${path}` : `users/${uid}`;
      const rawEntries = await storageService.fsReaddir(dirPath);
      const mapped: FsEntry[] = (rawEntries || [])
        .filter((e: any) => e && typeof e === 'object' && e.name)
        .map((e: any) => ({
          name: e.name,
          path: path ? `${path}/${e.name}` : e.name,
          isDirectory: e.isDirectory === true || e.isDir === true,
          isFile: e.isFile === true || (!e.isDirectory && !e.isDir && e.size !== undefined),
          size: typeof e.size === 'number' ? e.size : undefined,
          modifiedAt: e.modifiedAt || e.updatedAt || undefined,
        }));
      // Sort: directories first, then files, alphabetically
      mapped.sort((a, b) => {
        if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      setEntries(mapped);
    } catch (err: any) {
      setError(err?.message || 'Failed to load directory');
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [uid, isGuest]);

  useEffect(() => {
    loadDirectory(currentPath);
  }, [currentPath, loadDirectory]);

  const navigateToDir = useCallback((dirPath: string) => {
    setCurrentPath(dirPath);
    setSelectedEntry(null);
  }, []);

  const navigateUp = useCallback(() => {
    const parent = breadcrumbs.slice(0, -1).join('/');
    setCurrentPath(parent);
    setSelectedEntry(null);
  }, [breadcrumbs]);

  const handleUpload = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0 || !uid || isGuest) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        await storageService.fsWriteUserFile(uid, currentPath ? `${currentPath}/${file.name}` : file.name, file);
      }
      actions.showToast(`Uploaded ${files.length} file(s)`, 'success');
      await loadDirectory(currentPath);
    } catch (err: any) {
      actions.showToast('Upload failed: ' + (err?.message || 'Unknown error'), 'error');
    } finally {
      setUploading(false);
    }
  }, [uid, isGuest, currentPath, loadDirectory, actions]);

  const handleDelete = useCallback(async (entry: FsEntry) => {
    if (!uid || isGuest) return;
    if (!confirm(`Delete "${entry.name}"?`)) return;
    try {
      const fullPath = `users/${uid}/${entry.path}`;
      await storageService.fsDelete(fullPath);
      actions.showToast('Deleted ' + entry.name, 'success');
      setSelectedEntry(null);
      await loadDirectory(currentPath);
    } catch (err: any) {
      actions.showToast('Delete failed: ' + (err?.message || 'Unknown error'), 'error');
    }
  }, [uid, isGuest, currentPath, loadDirectory, actions]);

  const handleRename = useCallback(async (entry: FsEntry) => {
    if (!uid || isGuest) return;
    if (!renameValue.trim()) {
      setRenamingId(null);
      return;
    }
    try {
      const parentPath = entry.path.includes('/')
        ? entry.path.split('/').slice(0, -1).join('/')
        : '';
      const newPath = parentPath ? `${parentPath}/${renameValue.trim()}` : renameValue.trim();
      const oldFull = `users/${uid}/${entry.path}`;
      const newFull = `users/${uid}/${newPath}`;
      await storageService.fsRename(oldFull, newFull);
      actions.showToast('Renamed to ' + renameValue.trim(), 'success');
      setRenamingId(null);
      await loadDirectory(currentPath);
    } catch (err: any) {
      actions.showToast('Rename failed: ' + (err?.message || 'Unknown error'), 'error');
      setRenamingId(null);
    }
  }, [uid, isGuest, currentPath, loadDirectory, actions, renameValue]);

  const handleCreateFolder = useCallback(async () => {
    if (!uid || isGuest || !newFolderName.trim()) return;
    try {
      const folderPath = currentPath
        ? `users/${uid}/${currentPath}/${newFolderName.trim()}`
        : `users/${uid}/${newFolderName.trim()}`;
      await storageService.fsMkdir(folderPath, { recursive: true });
      actions.showToast('Folder created', 'success');
      setNewFolderName('');
      setCreatingFolder(false);
      await loadDirectory(currentPath);
    } catch (err: any) {
      actions.showToast('Failed to create folder: ' + (err?.message || 'Unknown error'), 'error');
    }
  }, [uid, isGuest, currentPath, loadDirectory, actions, newFolderName]);

  const handleDownload = useCallback(async (entry: FsEntry) => {
    const fullPath = `users/${uid}/${entry.path}`;
    try {
      const readUrl = await storageService.fsGetReadURL(fullPath);
      window.open(readUrl, '_blank');
    } catch {
      try {
        const blob = await storageService.fsRead(fullPath);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = entry.name;
        a.click();
        URL.revokeObjectURL(url);
      } catch (err: any) {
        actions.showToast('Download failed: ' + (err?.message || 'Unknown error'), 'error');
      }
    }
  }, [uid]);

  const handleCopy = useCallback(async (entry: FsEntry) => {
    if (!uid || isGuest) return;
    const dotIdx = entry.name.lastIndexOf('.');
    const newName = dotIdx > 0
      ? entry.name.slice(0, dotIdx) + ' (copy)' + entry.name.slice(dotIdx)
      : entry.name + ' (copy)';
    const parentPath = entry.path.includes('/')
      ? entry.path.split('/').slice(0, -1).join('/')
      : '';
    const newPath = parentPath ? `${parentPath}/${newName}` : newName;
    const oldFull = `users/${uid}/${entry.path}`;
    const newFull = `users/${uid}/${newPath}`;
    try {
      await storageService.fsCopy(oldFull, newFull);
      actions.showToast('Copied to ' + newName, 'success');
      await loadDirectory(currentPath);
    } catch (err: any) {
      actions.showToast('Copy failed: ' + (err?.message || 'Unknown error'), 'error');
    }
  }, [uid, isGuest, currentPath, loadDirectory, actions]);

  const handleEntryClick = useCallback(async (entry: FsEntry) => {
    if (entry.isDirectory) {
      navigateToDir(entry.path);
    } else {
      setSelectedEntry(prev => prev?.path === entry.path ? null : entry);
    }
  }, [navigateToDir]);

  const isImageFile = (name: string) => {
    const ext = name.split('.').pop()?.toLowerCase();
    return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico'].includes(ext || '');
  };

  const getFileIcon = (name: string) => {
    const ext = name.split('.').pop()?.toLowerCase();
    if (isImageFile(name)) return '🖼️';
    if (['pdf'].includes(ext || '')) return '📄';
    if (['zip', 'tar', 'gz', 'rar', '7z'].includes(ext || '')) return '📦';
    if (['mp3', 'wav', 'ogg', 'flac', 'aac'].includes(ext || '')) return '🎵';
    if (['mp4', 'avi', 'mov', 'mkv', 'webm'].includes(ext || '')) return '🎬';
    if (['js', 'ts', 'py', 'go', 'rs', 'java', 'c', 'cpp', 'rb', 'php'].includes(ext || '')) return '💻';
    if (['json', 'xml', 'yaml', 'yml', 'toml', 'csv', 'md', 'txt'].includes(ext || '')) return '📝';
    if (['html', 'css', 'scss', 'less'].includes(ext || '')) return '🌐';
    return '📎';
  };

  // ─── Guest View ───
  if (isGuest) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-border">
          <h1 className="text-[18px] font-bold">Puter Files</h1>
        </div>
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center max-w-[360px]">
            <div className="text-[48px] mb-4">☁️</div>
            <h2 className="text-[16px] font-semibold mb-2">Sign in to access your files</h2>
            <p className="text-[13px] text-text3 leading-relaxed">
              Sign in with Puter to browse, upload, and manage files in your personal cloud storage.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-[16px] font-bold shrink-0">Puter Files</h1>
          <nav className="flex items-center gap-1 text-[12px] min-w-0 overflow-x-auto">
            <button
              className="text-text3 hover:text-text transition-colors shrink-0"
              onClick={() => navigateToDir('')}
            >
              ~
            </button>
            {breadcrumbs.map((part, idx) => (
              <span key={idx} className="flex items-center gap-1 min-w-0">
                <span className="text-text3 opacity-50">/</span>
                <button
                  className="truncate hover:text-text transition-colors max-w-[120px]"
                  onClick={() => navigateToDir(breadcrumbs.slice(0, idx + 1).join('/'))}
                >
                  {part}
                </button>
              </span>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <label className="flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium bg-accent text-white cursor-pointer hover:bg-accent2 transition-colors active:scale-[0.97]">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" />
            </svg>
            Upload
            <input type="file" multiple className="hidden" disabled={uploading} onChange={e => handleUpload(e.target.files)} />
          </label>
          {uploading && <span className="text-[10px] text-text3 animate-pulse">↑</span>}
          <button
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium border border-border text-text2 hover:bg-bg-3 transition-colors active:scale-[0.97]"
            onClick={() => { setCreatingFolder(true); setNewFolderName(''); }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            New Folder
          </button>
        </div>
      </div>

      {/* Body: tree sidebar + content area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Tree view sidebar */}
        <div className="w-[220px] shrink-0 overflow-y-auto border-r border-border bg-bg-2/50">
          <div className="px-2 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-text3/50 px-2 pb-1">Folders</div>
            <DirTreeNode
              name="~"
              path=""
              depth={0}
              currentPath={currentPath}
              onNavigate={navigateToDir}
            />
          </div>
        </div>

        {/* Main content area */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {creatingFolder && (
            <div className="px-4 py-1.5 border-b border-border bg-bg-3/30 flex items-center gap-2">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="text-accent shrink-0">
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
              </svg>
              <input
                className="flex-1 bg-bg-2 border border-border2 rounded-[4px] px-2 py-1 text-[12px] outline-none"
                placeholder="Folder name"
                value={newFolderName}
                onChange={e => setNewFolderName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') handleCreateFolder();
                  if (e.key === 'Escape') setCreatingFolder(false);
                }}
                autoFocus
              />
              <button className="px-2 py-1 rounded-[4px] text-[10px] font-medium bg-accent text-white" onClick={handleCreateFolder}>Create</button>
              <button className="px-2 py-1 rounded-[4px] text-[10px] text-text3 hover:text-text" onClick={() => setCreatingFolder(false)}>Cancel</button>
            </div>
          )}

          {error && (
            <div className="px-4 py-1.5 bg-[rgba(239,68,68,0.08)] border-b border-[rgba(239,68,68,0.2)] text-[11px] text-[#f87171]">{error}</div>
          )}

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <div className="flex items-center gap-2 text-text3">
                  <svg className="animate-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
                  </svg>
                  <span className="text-[12px]">Loading files…</span>
                </div>
              </div>
            ) : entries.length === 0 ? (
              <div className="flex items-center justify-center py-12">
                <div className="text-center">
                  <div className="text-[32px] mb-2">📂</div>
                  <p className="text-[13px] text-text2 font-medium">This folder is empty</p>
                  <p className="text-[11px] text-text3 mt-1">Upload files or create a folder</p>
                </div>
              </div>
            ) : (
              <>
                <div className="px-4 py-1.5 flex items-center gap-4 text-[10px] text-text3 font-medium uppercase tracking-wider border-b border-border/50">
                  <div className="flex-1 min-w-0">Name</div>
                  <div className="w-16 text-right shrink-0">Size</div>
                  <div className="w-20 shrink-0"></div>
                </div>
                {currentPath && (
                  <button className="w-full px-4 py-2 flex items-center gap-2.5 text-[12px] text-text2 hover:bg-bg-3 transition-colors border-b border-border/30" onClick={navigateUp}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3" />
                    </svg>
                    <span>..</span>
                  </button>
                )}
                {entries.map((entry) => (
                  <div key={entry.path}>
                    <div
                      className={`w-full px-4 py-2 flex items-center gap-4 text-[12px] cursor-pointer transition-colors border-b border-border/20 hover:bg-bg-3/50 ${selectedEntry?.path === entry.path ? 'bg-accent-bg/40' : ''}`}
                      onClick={() => handleEntryClick(entry)}
                    >
                      <div className="flex-1 min-w-0 flex items-center gap-2">
                        {entry.isDirectory ? (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="text-accent shrink-0">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
                          </svg>
                        ) : (
                          <span className="text-[14px] leading-none shrink-0">{getFileIcon(entry.name)}</span>
                        )}
                        {renamingId === entry.path ? (
                          <input
                            className="flex-1 min-w-0 bg-bg-2 border border-border2 rounded-[3px] px-1.5 py-0.5 text-[12px] outline-none"
                            value={renameValue}
                            onChange={e => setRenameValue(e.target.value)}
                            onBlur={() => handleRename(entry)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') handleRename(entry);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            onClick={e => e.stopPropagation()}
                            autoFocus
                          />
                        ) : (
                          <span className="truncate font-medium">{entry.name}</span>
                        )}
                      </div>
                      <div className="w-16 text-right shrink-0 text-text3 text-[11px] font-mono">
                        {entry.isDirectory ? '—' : entry.size !== undefined ? formatFileSize(entry.size) : '?'}
                      </div>
                      <div className="w-20 shrink-0 flex items-center justify-end gap-0.5 opacity-0 hover:opacity-100 transition-opacity"
                           style={{ opacity: selectedEntry?.path === entry.path ? 1 : undefined }}>
                        {!entry.isDirectory && (
                          <button className="w-6 h-6 rounded-[4px] flex items-center justify-center text-text3 hover:bg-bg-3 hover:text-text transition-colors" onClick={e => { e.stopPropagation(); handleDownload(entry); }} title="Download">
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                            </svg>
                          </button>
                        )}
                        {!entry.isDirectory && (
                          <button className="w-6 h-6 rounded-[4px] flex items-center justify-center text-text3 hover:bg-bg-3 hover:text-text transition-colors" onClick={e => { e.stopPropagation(); handleCopy(entry); }} title="Copy">
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 0 0-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 0 1-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H9.75" />
                            </svg>
                          </button>
                        )}
                        <button className="w-6 h-6 rounded-[4px] flex items-center justify-center text-text3 hover:bg-bg-3 hover:text-text transition-colors" onClick={e => { e.stopPropagation(); setRenamingId(entry.path); setRenameValue(entry.name); }} title="Rename">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" />
                          </svg>
                        </button>
                        <button className="w-6 h-6 rounded-[4px] flex items-center justify-center text-text3 hover:bg-[rgba(239,68,68,0.15)] hover:text-danger transition-colors" onClick={e => { e.stopPropagation(); handleDelete(entry); }} title="Delete">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                          </svg>
                        </button>
                      </div>
                    </div>
                    {selectedEntry?.path === entry.path && !entry.isDirectory && (
                      <div className="px-4 py-3 bg-bg-3/30 border-b border-border/30">
                        {isImageFile(entry.name) ? (
                          <PreviewImage uid={uid!} path={entry.path} name={entry.name} />
                        ) : (
                          <div className="flex items-center gap-2 text-[11px] text-text3">
                            <span>{getFileIcon(entry.name)}</span>
                            <span>{entry.name} — {entry.size !== undefined ? formatFileSize(entry.size) : 'unknown size'}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function PreviewImage({ uid, path, name }: { uid: string; path: string; name: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const fullPath = `users/${uid}/${path}`;
        const readUrl = await storageService.fsGetReadURL(fullPath);
        if (!cancelled) setSrc(readUrl);
      } catch {
        // Fallback: read as blob and create object URL
        try {
          const fullPath = `users/${uid}/${path}`;
          const blob = await storageService.fsRead(fullPath);
          if (!cancelled) setSrc(URL.createObjectURL(blob));
        } catch {}
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [uid, path]);

  if (loading) {
    return <div className="text-[12px] text-text3 animate-pulse">Loading preview…</div>;
  }

  if (!src) {
    return <div className="text-[12px] text-text3">Preview not available</div>;
  }

  return (
    <img
      src={src}
      alt={name}
      className="max-h-[300px] rounded-[8px] border border-border object-contain"
    />
  );
}
