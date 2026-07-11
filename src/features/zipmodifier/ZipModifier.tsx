/**
 * ZipModifier.tsx — AI-Powered ZIP File Modifier
 *
 * Upload a ZIP archive, select text files, describe modifications,
 * and let AI rewrite the contents. Download the modified archive.
 *
 * Workflow:
 *   1. Upload ZIP → JSZip extracts listing
 *   2. Select files + enter modification instructions
 *   3. AI modifies each selected file via puter.ai.chat
 *   4. Re-zip modified content → download / save to Puter FS
 */

import { useState, useCallback, useRef, useMemo } from 'react';
import { useApp } from '@/context/AppContext';
import { getPuter } from '@/services/puter';
import { getUid } from '@/services/authService';
import { fsWriteUserFile, fsEnsureDirectory } from '@/services/storageService';

// ─── Types ───

interface ZipEntry {
  name: string;
  dir: boolean;
  size: number;
  /** Original string content (populated after extraction) */
  content?: string;
  /** Modified string content (after AI processing) */
  modified?: string;
}

interface ZipArchive {
  /** Unique id for this archive */
  id: string;
  /** Original File object */
  file: File;
  /** Display name */
  fileName: string;
  /** Original file size */
  originalSize: number;
  /** Extracted entries */
  entries: ZipEntry[];
  /** Currently selected filenames */
  selectedFiles: Set<string>;
}

type FileType = 'text' | 'code' | 'data' | 'binary' | 'unknown';

const CODE_EXTENSIONS = new Set(['js', 'ts', 'tsx', 'jsx', 'py', 'java', 'go', 'rs', 'rb', 'php', 'swift', 'kt', 'dart', 'c', 'cpp', 'h', 'cs', 'html', 'css', 'scss', 'less', 'sh', 'bash', 'sql', 'r', 'lua', 'pl']);
const TEXT_EXTENSIONS = new Set(['txt', 'md', 'json', 'xml', 'yaml', 'yml', 'toml', 'csv', 'env', 'ini', 'cfg', 'conf', 'log', 'svg']);
const DATA_EXTENSIONS = new Set(['pdf', 'docx', 'xlsx', 'pptx', 'zip']);

function getFileType(name: string): FileType {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (CODE_EXTENSIONS.has(ext)) return 'code';
  if (TEXT_EXTENSIONS.has(ext)) return 'text';
  if (DATA_EXTENSIONS.has(ext)) return 'data';
  return 'binary';
}

function isTextFile(name: string): boolean {
  const t = getFileType(name);
  return t === 'text' || t === 'code';
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

// ─── Status helpers ───

type ProcessStatus =
  | { type: 'idle' }
  | { type: 'extracting' }
  | { type: 'modifying'; current: number; total: number; file: string }
  | { type: 'zipping' }
  | { type: 'done' }
  | { type: 'error'; message: string };

// ─── Component ───

export function ZipModifier() {
  const { actions } = useApp();
  const uid = getUid();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  // State — multi-archive
  const [archives, setArchives] = useState<ZipArchive[]>([]);
  const [activeArchiveIdx, setActiveArchiveIdx] = useState<number>(-1);
  const [modificationPrompt, setModificationPrompt] = useState('');
  const [status, setStatus] = useState<ProcessStatus>({ type: 'idle' });
  const [dragOver, setDragOver] = useState(false);
  const [aiModel, setAiModel] = useState('claude-sonnet-4.6');

  /** Helper to update a single archive's field by index */
  function updateArchive(idx: number, patch: Partial<ZipArchive>) {
    setArchives(prev => prev.map((a, i) => i === idx ? { ...a, ...patch } : a));
  }

  // Derived from active archive
  const activeArchive = activeArchiveIdx >= 0 && activeArchiveIdx < archives.length
    ? archives[activeArchiveIdx]
    : null;
  const entries = activeArchive?.entries ?? [];
  const selectedFiles = activeArchive?.selectedFiles ?? new Set<string>();
  const textEntries = useMemo(() => entries.filter(e => !e.dir && isTextFile(e.name)), [entries]);
  const binaryEntries = useMemo(() => entries.filter(e => !e.dir && !isTextFile(e.name)), [entries]);
  const selectedEntries = useMemo(
    () => entries.filter(e => selectedFiles.has(e.name)),
    [entries, selectedFiles],
  );
  const hasZip = archives.length > 0 && activeArchiveIdx >= 0;

  // ─── Load ZIP(s) ───

  const loadZips = useCallback(async (files: FileList) => {
    const zipFiles = Array.from(files).filter(
      f => f.name.endsWith('.zip') || f.type === 'application/zip',
    );
    if (zipFiles.length === 0) {
      actions.showToast('Please upload at least one .zip file', 'error');
      return;
    }
    if (zipFiles.length !== files.length) {
      actions.showToast('Skipped non-ZIP file(s)', 'info');
    }

    setStatus({ type: 'extracting' });

    let loadedCount = 0;
    for (const file of zipFiles) {
      try {
        const JSZip = (await import('jszip')).default;
        const data = await file.arrayBuffer();
        const zip = await JSZip.loadAsync(data);

        const extracted: ZipEntry[] = [];
        const textPromises: Promise<void>[] = [];

        zip.forEach((relPath, entry) => {
          const e: ZipEntry = {
            name: relPath,
            dir: entry.dir,
            size: 0,
          };
          extracted.push(e);

          if (!entry.dir && isTextFile(relPath)) {
            textPromises.push(
              entry.async('string').then(content => {
                e.content = content;
                e.size = content.length;
              }).catch(() => { e.size = 0; }),
            );
          } else if (!entry.dir) {
            entry.async('uint8array').then(data => { e.size = data.length; }).catch(() => {});
          }
        });

        await Promise.all(textPromises);

        const autoSelected = new Set(extracted.filter(e => !e.dir && isTextFile(e.name)).map(e => e.name));
        const archive: ZipArchive = {
          id: `zip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          file,
          fileName: file.name,
          originalSize: file.size,
          entries: extracted,
          selectedFiles: autoSelected,
        };

        setArchives(prev => [...prev, archive]);
        setActiveArchiveIdx(prev => prev < 0 ? archives.length + loadedCount : prev);
        loadedCount++;
      } catch (err: any) {
        actions.showToast(`Failed to load "${file.name}": ${err?.message || 'Unknown error'}`, 'error');
      }
    }

    if (loadedCount > 0) {
      // Clear prompt only on first load, preserve it for subsequent additions
      if (archives.length === 0) {
        setModificationPrompt('');
      }
      setStatus({ type: 'idle' });
      const totalFiles = zipFiles.reduce((sum, f) => sum + 1, 0);
      actions.showToast(
        `Loaded ${loadedCount} archive(s)` + (totalFiles === 1 ? ` (${loadedCount} file(s) extracted)` : ''),
        'success',
      );
    }
  }, [actions, archives.length]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      loadZips(e.target.files);
    }
    e.target.value = '';
  }, [loadZips]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      loadZips(e.dataTransfer.files);
    }
  }, [loadZips]);

  // ─── Toggle file selection (on active archive) ───

  const toggleFile = useCallback((name: string) => {
    if (activeArchiveIdx < 0) return;
    updateArchive(activeArchiveIdx, {
      selectedFiles: (() => {
        const next = new Set(archives[activeArchiveIdx].selectedFiles);
        if (next.has(name)) next.delete(name);
        else next.add(name);
        return next;
      })(),
    });
  }, [activeArchiveIdx, archives]);

  const selectAll = useCallback(() => {
    if (activeArchiveIdx < 0) return;
    updateArchive(activeArchiveIdx, {
      selectedFiles: new Set(textEntries.map(e => e.name)),
    });
  }, [activeArchiveIdx, textEntries]);

  const deselectAll = useCallback(() => {
    if (activeArchiveIdx < 0) return;
    updateArchive(activeArchiveIdx, {
      selectedFiles: new Set(),
    });
  }, [activeArchiveIdx]);

  // ─── Preview file content ───

  const [previewEntry, setPreviewEntry] = useState<string | null>(null);

  // Archive switch handler — resets preview on tab change
  const switchArchive = useCallback((idx: number) => {
    setActiveArchiveIdx(idx);
    setPreviewEntry(null);
  }, []);

  // ─── Run AI Modification ───

  const runModification = useCallback(async () => {
    const arch = archives[activeArchiveIdx];
    if (!arch || selectedEntries.length === 0 || !modificationPrompt.trim()) return;

    setStatus({ type: 'modifying', current: 0, total: selectedEntries.length, file: '' });

    try {
      const puter = getPuter();
      const JSZip = (await import('jszip')).default;

      // Re-load the original ZIP to re-build it with modifications
      const data = await arch.file.arrayBuffer();
      const zip = await JSZip.loadAsync(data);

      // Batch processor: process files concurrently with a concurrency limit
      const CONCURRENCY_LIMIT = 3;
      const workers = [...selectedEntries].filter(e => e.content);
      let completed = 0;
      const totalWork = workers.length;

      async function processFile(entry: ZipEntry): Promise<void> {
        const response = await puter.ai.chat(
          `You are a precise file editing assistant. Modify the following file content according to the user's instructions.\n\n` +
          `FILE: ${entry.name}\n\n` +
          `USER INSTRUCTIONS: ${modificationPrompt}\n\n` +
          `CONTENT:\n"""\n${entry.content}\n"""\n\n` +
          `Return ONLY the complete modified file content. Preserve the exact format and structure. ` +
          `Do NOT wrap the response in markdown code blocks or add any explanations.`,
          {
            model: aiModel,
            stream: false,
          },
        );

        const modifiedText = response?.message?.content || response?.text || response?.content || '';
        const cleaned = modifiedText
          .replace(/^```[a-z]*\n?/i, '')
          .replace(/\n```$/i, '')
          .trim();

        // Update the entry's modified content within the active archive
        updateArchive(activeArchiveIdx, {
          entries: arch.entries.map(e =>
            e.name === entry.name ? { ...e, modified: cleaned } : e,
          ),
        });

        // Update the ZIP in-place
        zip.file(entry.name, cleaned);

        // Update progress — one more file completed
        completed++;
        setStatus({
          type: 'modifying',
          current: completed,
          total: totalWork,
          file: entry.name,
        });
      }

      // Launch workers: maintain up to CONCURRENCY_LIMIT in-flight at all times
      async function runConcurrent<T>(
        items: T[],
        fn: (item: T) => Promise<void>,
        concurrency: number,
      ): Promise<void> {
        const executing = new Set<Promise<void>>();
        for (const item of items) {
          while (executing.size >= concurrency) {
            await Promise.race(executing);
          }
          const promise = fn(item).finally(() => executing.delete(promise));
          executing.add(promise);
        }
        await Promise.all(executing);
      }

      setStatus({
        type: 'modifying',
        current: 0,
        total: totalWork,
        file: 'Starting batch...',
      });

      await runConcurrent(workers, processFile, CONCURRENCY_LIMIT);

      // Generate the modified ZIP blob
      setStatus({ type: 'zipping' });
      const outputBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      // Trigger download
      const downloadUrl = URL.createObjectURL(outputBlob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = arch.fileName.replace('.zip', '_modified.zip');
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 10_000);

      // Also save to Puter FS if user is signed in
      if (uid) {
        try {
          await fsEnsureDirectory('retrai/zipmodifier');
          const savePath = `retrai/zipmodifier/${arch.fileName.replace('.zip', '_modified.zip')}`;
          await fsWriteUserFile(uid, savePath, outputBlob);
          actions.showToast('Saved to Puter FS + downloaded', 'success');
        } catch {
          actions.showToast('Downloaded to your machine', 'success');
        }
      } else {
        actions.showToast('Downloaded to your machine', 'success');
      }

      setStatus({ type: 'done' });
    } catch (err: any) {
      setStatus({ type: 'error', message: err?.message || 'Modification failed' });
      actions.showToast('Modification failed: ' + (err?.message || 'Unknown error'), 'error');
    }
  }, [archives, activeArchiveIdx, selectedEntries, modificationPrompt, actions, aiModel, uid]);

  // ─── Reset / Close ───

  const handleCloseArchive = useCallback((idx: number) => {
    setArchives(prev => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length === 0) {
        // Will be handled outside the updater via shouldReset flag
      } else if (activeArchiveIdx >= next.length) {
        setActiveArchiveIdx(next.length - 1);
      }
      return next;
    });
    // Check if this was the last archive and reset if so
    if (archives.length === 1) {
      setActiveArchiveIdx(-1);
      setModificationPrompt('');
      setPreviewEntry(null);
    }
    setStatus({ type: 'idle' });
  }, [activeArchiveIdx, archives.length]);

  const handleClearAll = useCallback(() => {
    setArchives([]);
    setActiveArchiveIdx(-1);
    setModificationPrompt('');
    setStatus({ type: 'idle' });
    setPreviewEntry(null);
  }, []);

  // ─── Render ───

  const readyToModify = hasZip && selectedEntries.length > 0 && modificationPrompt.trim().length > 0;

  return (
    <div className="flex flex-col h-full overflow-hidden bg-bg">
      {/* Header */}
      <div className="px-6 py-4 border-b border-border flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-[10px] bg-accent/20 flex items-center justify-center text-[18px]">
            📦
          </div>
          <div>
            <h1 className="text-[18px] font-bold">ZIP AI Modifier</h1>
            <p className="text-[11px] text-text3">Upload · AI edit · Re-zip · Download</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {archives.length > 0 && (
            <>
              <span className="text-[10px] text-text4">
                {archives.length} archive{archives.length !== 1 ? 's' : ''}
              </span>
              <button
                onClick={handleClearAll}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium border border-border text-text3 hover:bg-bg-3 hover:text-text transition-colors active:scale-[0.97]"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
                Clear All
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left panel — Upload + File list + Controls */}
        <div className="flex-1 flex flex-col overflow-hidden border-r border-border">
          {/* Upload area */}
          {archives.length === 0 ? (
            <div
              ref={dropRef}
              className={`flex-1 flex flex-col items-center justify-center gap-3 m-4 rounded-[12px] border-2 border-dashed transition-colors cursor-pointer ${
                dragOver
                  ? 'border-accent bg-accent/5'
                  : 'border-border2 hover:border-border hover:bg-bg-2/30'
              }`}
              onDragOver={e => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <div className="text-[42px] opacity-40">📦</div>
              <div className="text-center">
                <p className="text-[14px] font-medium text-text2">Drop ZIP files here</p>
                <p className="text-[11px] text-text3 mt-1">or click to browse — multiple files supported</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip"
                multiple
                className="hidden"
                onChange={handleFileSelect}
              />
            </div>
          ) : (
            <>
              {/* Archive tab bar */}
              {archives.length > 1 && (
                <div className="flex gap-0.5 px-3 py-1.5 border-b border-border bg-bg-2/20 shrink-0 overflow-x-auto">
                  {archives.map((arch, idx) => {
                    const isActive = idx === activeArchiveIdx;
                    return (
                      <div key={arch.id} className="flex items-center">
                        <button
                          onClick={() => setActiveArchiveIdx(idx)}
                          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-[11px] font-medium whitespace-nowrap transition-colors ${
                            isActive
                              ? 'bg-accent/15 text-accent shadow-[inset_0_0_0_1px_rgba(217,119,6,0.2)]'
                              : 'text-text3 hover:text-text2 hover:bg-bg-3/60'
                          }`}
                        >
                          📦 {arch.fileName.replace('.zip', '')}
                          <span className="text-[9px] text-text4 font-mono">
                            {formatBytes(arch.originalSize)}
                          </span>
                        </button>
                        <button
                          onClick={() => handleCloseArchive(idx)}
                          className="p-0.5 rounded-[3px] text-text4 hover:text-danger hover:bg-danger/10 transition-colors ml-[-2px]"
                          title={`Close ${arch.fileName}`}
                        >
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* File toolbar */}
              <div className="px-4 py-2 border-b border-border bg-bg-2/30 shrink-0">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[11px] text-text2">
                    <span className="font-medium">{activeArchive?.fileName ?? ''}</span>
                    {activeArchive && (
                      <>
                        <span className="text-text3">({formatBytes(activeArchive.originalSize)})</span>
                        <span className="text-text3">·</span>
                      </>
                    )}
                    <span className="text-text3">{entries.filter(e => !e.dir).length} files</span>
                    {textEntries.length > 0 && (
                      <>
                        <span className="text-text3">·</span>
                        <span className="text-emerald-400">{textEntries.length} editable</span>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button onClick={selectAll} className="px-2 py-1 rounded-[4px] text-[10px] text-text3 hover:text-text hover:bg-bg-3 transition-colors">
                      Select All
                    </button>
                    <button onClick={deselectAll} className="px-2 py-1 rounded-[4px] text-[10px] text-text3 hover:text-text hover:bg-bg-3 transition-colors">
                      Deselect
                    </button>
                    <label className="cursor-pointer px-2 py-1 rounded-[4px] text-[10px] text-text3 hover:text-text hover:bg-bg-3 transition-colors flex items-center gap-1">
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                      </svg>
                      Add ZIP
                      <input ref={fileInputRef} type="file" accept=".zip" multiple className="hidden" onChange={handleFileSelect} />
                    </label>
                  </div>
                </div>
              </div>

              {/* Main content: file list + controls */}
              <div className="flex-1 flex overflow-hidden">
                {/* File list */}
                <div className="w-[320px] shrink-0 overflow-y-auto border-r border-border bg-bg-2/20">
                  {entries.map(entry => {
                    const isSelected = selectedFiles.has(entry.name);
                    const isPreview = previewEntry === entry.name;
                    const fileType = entry.dir ? null : getFileType(entry.name);

                    return (
                      <div key={entry.name}>
                        <button
                          className={`w-full flex items-center gap-2 px-3 py-1.5 text-[11px] transition-colors text-left ${
                            isPreview
                              ? 'bg-accent-bg/40'
                              : isSelected
                                ? 'bg-accent-bg/20'
                                : 'hover:bg-bg-3/50'
                          }`}
                          onClick={() => {
                            if (!entry.dir && entry.content) {
                              setPreviewEntry(isPreview ? null : entry.name);
                            } else if (!entry.dir && !entry.content) {
                              actions.showToast('Binary file — cannot preview', 'info');
                            }
                          }}
                        >
                          {/* Checkbox for text files */}
                          {!entry.dir && isTextFile(entry.name) ? (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleFile(entry.name)}
                              onClick={e => e.stopPropagation()}
                              className="w-3 h-3 rounded-[2px] accent-accent"
                            />
                          ) : (
                            <span className="w-3 inline-block" />
                          )}

                          {/* Icon */}
                          <span className="shrink-0 text-[12px]">
                            {entry.dir ? '📁' : fileType === 'code' ? '💻' : fileType === 'text' ? '📝' : fileType === 'data' ? '📦' : '📎'}
                          </span>

                          {/* Name */}
                          <span className={`flex-1 truncate ${entry.dir ? 'text-text3 font-medium' : isSelected ? 'text-text font-medium' : 'text-text2'}`}>
                            {entry.name}
                          </span>

                          {/* Size */}
                          {!entry.dir && (
                            <span className="text-[9px] text-text4 font-mono shrink-0">
                              {formatBytes(entry.size)}
                            </span>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Content area: prompt + preview */}
                <div className="flex-1 flex flex-col overflow-hidden">
                  {/* Modification prompt */}
                  <div className="p-4 border-b border-border shrink-0">
                    <textarea
                      className="w-full bg-bg-2 border border-border2 rounded-[8px] px-3 py-2.5 text-[12.5px] text-text outline-none resize-none min-h-[80px] placeholder:text-text4 focus:border-accent/50 transition-colors"
                      placeholder="Describe how you want the files to be modified... e.g., 'Translate all text to Spanish', 'Fix grammar errors', 'Convert to UPPERCASE', 'Add JSDoc comments to all functions'"
                      value={modificationPrompt}
                      onChange={e => setModificationPrompt(e.target.value)}
                    />
                    <div className="flex items-center justify-between mt-2">
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1.5">
                          <label className="text-[10px] text-text3 font-medium">AI Model:</label>
                          <select
                            className="bg-bg-2 border border-border2 rounded-[4px] px-2 py-1 text-[10px] text-text outline-none"
                            value={aiModel}
                            onChange={e => setAiModel(e.target.value)}
                          >
                            <option value="claude-sonnet-4.6">Claude Sonnet 4.6</option>
                            <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
                            <option value="gpt-4o">GPT-4o</option>
                          </select>
                        </div>
                        <span className="text-[10px] text-text4">
                          {selectedEntries.length} file{selectedEntries.length !== 1 ? 's' : ''} selected
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Preview panel */}
                  <div className="flex-1 overflow-y-auto p-4">
                    {status.type === 'modifying' && (
                      <div className="mb-4 p-3 rounded-[8px] bg-accent-bg/20 border border-accent/20">
                        <div className="flex items-center gap-2 text-[12px] text-accent mb-2">
                          <svg className="animate-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
                          </svg>
                          <span>Modifying file {status.current} of {status.total}: <strong>{status.file}</strong></span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-bg-3 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-accent transition-all duration-300"
                            style={{ width: `${(status.current / status.total) * 100}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {status.type === 'zipping' && (
                      <div className="mb-4 p-3 rounded-[8px] bg-bg-3/50 border border-border flex items-center gap-2 text-[12px] text-text2">
                        <svg className="animate-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
                        </svg>
                        <span>Generating modified ZIP archive...</span>
                      </div>
                    )}

                    {status.type === 'done' && (
                      <div className="mb-4 p-3 rounded-[8px] bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2 text-[12px] text-emerald-300">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                        </svg>
                        <span>✅ Modification complete! The modified ZIP has been downloaded.</span>
                      </div>
                    )}

                    {status.type === 'error' && (
                      <div className="mb-4 p-3 rounded-[8px] bg-red-500/10 border border-red-500/20 flex items-center gap-2 text-[12px] text-red-300">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
                        </svg>
                        <span>Error: {status.message}</span>
                      </div>
                    )}

                    {/* File preview */}
                    {previewEntry && (() => {
                      const entry = entries.find(e => e.name === previewEntry);
                      if (!entry) return null;
                      const displayContent = entry.modified ?? entry.content;
                      return (
                        <div className="rounded-[8px] border border-border overflow-hidden">
                          <div className="px-3 py-1.5 bg-bg-3/50 border-b border-border flex items-center justify-between">
                            <span className="text-[11px] font-medium text-text2 truncate">{entry.name}</span>
                            <div className="flex items-center gap-2">
                              {entry.modified && entry.content && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-[3px] bg-emerald-500/10 text-emerald-300 font-medium">
                                  Modified ✓
                                </span>
                              )}
                              <span className="text-[9px] text-text4">
                                {displayContent ? `${displayContent.length.toLocaleString()} chars` : '0 chars'}
                              </span>
                            </div>
                          </div>
                          <pre className="p-3 text-[11px] text-text2 font-mono leading-relaxed overflow-x-auto max-h-[500px] whitespace-pre-wrap">
                            {displayContent || '(No content — binary or empty file)'}
                          </pre>
                        </div>
                      );
                    })()}

                    {/* No selection state */}
                    {!previewEntry && status.type === 'idle' && (
                      <div className="flex flex-col items-center justify-center h-full text-center">
                        <div className="text-[28px] opacity-30 mb-2">👆</div>
                        <p className="text-[12px] text-text3">Select a file from the list to preview its content</p>
                        <p className="text-[10px] text-text4 mt-1">
                          {textEntries.length} editable file{textEntries.length !== 1 ? 's' : ''} found
                          {binaryEntries.length > 0 ? ` · ${binaryEntries.length} binary (skipped)` : ''}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom action bar */}
              <div className="px-4 py-3 border-t border-border bg-bg-2/40 shrink-0 flex items-center justify-between">
                <div className="flex items-center gap-2 text-[10px] text-text4">
                  {selectedEntries.length > 0 && (
                    <span>
                      {selectedEntries.length} file{selectedEntries.length !== 1 ? 's' : ''} · ~
                      {formatBytes(selectedEntries.reduce((sum, e) => sum + (e.content?.length || 0), 0))} text
                    </span>
                  )}
                  {modificationPrompt && selectedEntries.length > 0 && (
                    <span className="text-accent">· Ready to process</span>
                  )}
                </div>
                <button
                  onClick={runModification}
                  disabled={!readyToModify || status.type === 'modifying' || status.type === 'zipping'}
                  className="flex items-center gap-2 px-5 py-2 rounded-[8px] text-[12px] font-medium bg-accent text-white hover:bg-accent2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors active:scale-[0.97]"
                >
                  {status.type === 'modifying' || status.type === 'zipping' ? (
                    <>
                      <svg className="animate-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
                      </svg>
                      Processing...
                    </>
                  ) : (
                    <>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09Z" />
                      </svg>
                      Modify with AI
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Right panel — Tips / Info */}
        <div className="w-[280px] shrink-0 flex flex-col overflow-hidden bg-bg-2/20">
          <div className="px-4 py-3 border-b border-border shrink-0">
            <h2 className="text-[12px] font-semibold text-text2 flex items-center gap-2">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
              </svg>
              How it works
            </h2>
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="space-y-3 text-[11px] text-text3 leading-relaxed">
              <Step number="1" title="Upload a ZIP">
                Drop any <code className="text-accent px-1 py-0.5 rounded bg-bg-3/50 text-[10px]">.zip</code> archive.
                The app extracts all text-based files (code, markdown, JSON, etc.).
              </Step>

              <Step number="2" title="Select files">
                Check the files you want to modify. Binary files (images, PDFs) are listed but
                can't be edited by AI directly.
              </Step>

              <Step number="3" title="Describe changes">
                Tell the AI what to do — translate, refactor, format, fix bugs, add comments,
                convert syntax, etc.
              </Step>

              <Step number="4" title="AI processes each file">
                Each selected file is sent to <code className="text-accent px-1 py-0.5 rounded bg-bg-3/50 text-[10px]">puter.ai.chat()</code>
                with your instructions and the original content.
              </Step>

              <Step number="5" title="Download modified ZIP">
                The app zips everything back up and downloads it automatically.
                Also saved to Puter FS if you're signed in.
              </Step>
            </div>

            <div className="border-t border-border pt-4 mt-4">
              <h3 className="text-[10px] font-semibold uppercase tracking-wider text-text4 mb-2">File types supported</h3>
              <div className="flex flex-wrap gap-1.5">
                {['js', 'ts', 'py', 'html', 'css', 'md', 'json', 'txt', 'xml', 'yaml', 'csv', 'sh', 'sql', 'java', 'go', 'rs'].map(ext => (
                  <span key={ext} className="px-1.5 py-0.5 rounded-[3px] bg-bg-3/50 text-[9px] text-text3 font-mono">
                    .{ext}
                  </span>
                ))}
              </div>
            </div>

            <div className="border-t border-border pt-4 mt-4">
              <h3 className="text-[10px] font-semibold uppercase tracking-wider text-text4 mb-2">Example prompts</h3>
              <ul className="space-y-1.5 text-[10px] text-text3">
                <li className="px-2 py-1.5 rounded-[4px] bg-bg-3/30 italic">"Translate all text to Spanish"</li>
                <li className="px-2 py-1.5 rounded-[4px] bg-bg-3/30 italic">"Fix grammar and spelling errors"</li>
                <li className="px-2 py-1.5 rounded-[4px] bg-bg-3/30 italic">"Add JSDoc comments to all functions"</li>
                <li className="px-2 py-1.5 rounded-[4px] bg-bg-3/30 italic">"Convert this from Python 2 to Python 3"</li>
                <li className="px-2 py-1.5 rounded-[4px] bg-bg-3/30 italic">"Format with consistent 2-space indentation"</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Step helper ───

function Step({ number, title, children }: { number: string; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5">
      <div className="w-5 h-5 rounded-full bg-accent/15 text-accent text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
        {number}
      </div>
      <div>
        <p className="font-medium text-text2 mb-0.5">{title}</p>
        <p>{children}</p>
      </div>
    </div>
  );
}
