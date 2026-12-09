import { useState } from 'react';
import { useApp } from '@/context/AppContext';
import { ArtifactCard } from '@/features/artifacts/ArtifactCard';
import * as artifactService from '@/services/artifactService';
import { getUid } from '@/services/authService';
import type { Artifact, ArtifactIndexEntry } from '@/types';

const DOC_LANGS = new Set(['docx', 'pdf', 'xlsx', 'md', 'txt', 'csv']);

export function DocumentsView() {
  const { state, actions } = useApp();
  const { artifacts } = state;
  const [search, setSearch] = useState('');

  const docArtifacts = artifacts.filter((a) => DOC_LANGS.has((a.language || '').toLowerCase()));
  const filtered = search
    ? docArtifacts.filter((a) => a.filename.toLowerCase().includes(search.toLowerCase()))
    : docArtifacts;

  function handleOpenArtifact(entry: ArtifactIndexEntry) {
    const uid = getUid();
    Promise.all([
      artifactService.loadArtifactMeta(uid, entry.id).catch(() => null),
      artifactService.loadArtifactCode(uid, entry.id, entry.filename).catch(() => null),
    ]).then(([meta, code]) => {
      const artifact: Artifact = {
        id: entry.id,
        filename: entry.filename,
        language: entry.language,
        code: code || '',
        createdAt: entry.createdAt,
        type: 'code',
        sessionId: entry.sessionId,
      };
      if (meta) {
        artifact.code = meta.code || artifact.code;
        artifact.updatedAt = meta.updatedAt;
        artifact.fsPath = meta.fsPath;
      }
      window.dispatchEvent(new CustomEvent('retrai-show-artifact-panel', {
        detail: { artifact, sessionId: entry.sessionId },
      }));
    });
  }

  function handleDelete(entry: ArtifactIndexEntry) {
    const uid = getUid();
    artifactService.deleteArtifact(uid, entry.id, entry.filename);
    actions.loadArtifacts();
    actions.showToast('Document deleted', 'success');
  }

  async function handleRefresh() {
    await actions.loadArtifacts();
    actions.showToast('Documents refreshed', 'success');
  }

  async function handleDownload(entry: ArtifactIndexEntry) {
    try {
      const code = await artifactService.loadArtifactCode(getUid(), entry.id, entry.filename);
      if (!code) return;
      const blob = new Blob([code], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = entry.filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      actions.showToast('Download failed', 'error');
    }
  }

  return (
    <div className="view active flex-1 overflow-hidden" id="documents-view">
      <div className="p-8 overflow-y-auto flex-1">
        <div className="flex items-center justify-between mb-5">
          <h1 className="text-[22px] font-bold tracking-tight">Documents</h1>
          <div className="flex items-center gap-3">
            <span className="text-xs text-text3">{docArtifacts.length} files</span>
            <button
              onClick={handleRefresh}
              className="btn-secondary flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] text-text2 font-medium text-[13px] border border-border bg-bg-3 hover:bg-bg-4 hover:text-text transition-colors"
            >
              Refresh
            </button>
          </div>
        </div>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search documents…"
          className="w-full bg-bg-3 border border-border/50 rounded-lg px-3 py-2 text-sm text-text outline-none placeholder:text-text3/50 focus:border-border/80 mb-6"
        />

        <div className="artifacts-grid grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
          {docArtifacts.length === 0 && (
            <div className="col-span-full text-center py-12 text-text3">
              <p className="text-[14px] mb-1 text-text2">No documents yet</p>
              <span className="text-[12px]">Generated documents will appear here</span>
            </div>
          )}
          {filtered.map((entry) => (
            <div key={entry.id} className="relative group/card">
              <ArtifactCard
                artifact={{ filename: entry.filename, code: '', language: entry.language }}
                onClick={() => handleOpenArtifact(entry)}
              />
              <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover/card:opacity-100 transition-opacity z-10">
                <button
                  className="w-7 h-7 rounded-[6px] bg-[rgba(0,0,0,0.5)] flex items-center justify-center text-text3 hover:text-text hover:bg-[rgba(255,255,255,0.1)] transition-all"
                  onClick={(e) => { e.stopPropagation(); handleDownload(entry); }}
                  title="Download"
                >
                  ↓
                </button>
                <button
                  className="w-7 h-7 rounded-[6px] bg-[rgba(0,0,0,0.5)] flex items-center justify-center text-text3 opacity-0 group-hover/card:opacity-100 hover:text-danger hover:bg-[rgba(239,68,68,0.2)] transition-all z-10"
                  onClick={(e) => { e.stopPropagation(); handleDelete(entry); }}
                  title="Delete"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
