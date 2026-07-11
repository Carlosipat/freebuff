import { useState } from 'react';
import { useApp } from '@/context/AppContext';
import { ArtifactCard } from './ArtifactCard';
import * as artifactService from '@/services/artifactService';
import { getUid } from '@/services/authService';
import type { Artifact, ArtifactIndexEntry } from '@/types';

export function ArtifactsView() {
  const { state, actions } = useApp();
  const { artifacts } = state;
  const [search, setSearch] = useState('');

  const filtered = search
    ? artifacts.filter(a => a.filename.toLowerCase().includes(search.toLowerCase()))
    : artifacts;

  function handleOpenArtifact(entry: ArtifactIndexEntry) {
    const uid = getUid();
    // Load artifact data and dispatch event to open panel in App.tsx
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
    actions.showToast('Artifact deleted', 'success');
  }

  async function handleRefresh() {
    await actions.loadArtifacts();
    actions.showToast('Artifacts refreshed', 'success');
  }

  return (
    <>
      {state.currentView === 'artifacts' && (
        <div className="view active flex-1 overflow-hidden" id="artifacts-view">
          <div className="p-8 overflow-y-auto flex-1">
            <div className="flex items-center justify-between mb-5">
              <h1 className="text-[22px] font-bold tracking-tight">Artifacts</h1>
              <div className="flex items-center gap-3">
                <span className="text-xs text-text3">{artifacts.length} files</span>
                <button
                  onClick={handleRefresh}
                  className="btn-secondary flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] text-text2 font-medium text-[13px] border border-border bg-bg-3 hover:bg-bg-4 hover:text-text transition-colors"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                  </svg>
                  Refresh
                </button>
              </div>
            </div>

            {/* Search */}
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search files…"
              className="w-full bg-bg-3 border border-border/50 rounded-lg px-3 py-2 text-sm text-text outline-none placeholder:text-text3/50 focus:border-border/80 mb-6"
            />

            <div className="artifacts-grid grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
              {/* No artifacts at all */}
              {artifacts.length === 0 && (
                <div className="col-span-full text-center py-12 text-text3">
                  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.2} className="mx-auto mb-3" style={{ color: 'var(--bg4)' }}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m6.75 7.5 3 2.25-3 2.25m4.5 0h3m-9 8.25h13.5A2.25 2.25 0 0 0 21 18V6a2.25 2.25 0 0 0-2.25-2.25H5.25A2.25 2.25 0 0 0 3 6v12a2.25 2.25 0 0 0 2.25 2.25Z" />
                  </svg>
                  <p className="text-[14px] mb-1 text-text2">No artifacts yet</p>
                  <span className="text-[12px]">Code blocks generated in chat will appear here</span>
                </div>
              )}
              {artifacts.length > 0 && filtered.length === 0 && (
                <div className="col-span-full flex flex-col items-center justify-center py-12 text-text3">
                  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" className="mb-3" style={{ color: 'var(--bg4)' }}>
                    <path d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                  </svg>
                  <p className="text-[14px] mb-1 text-text2">No matching artifacts</p>
                  <span className="text-[12px]">Try a different search term</span>
                </div>
              )}
              {filtered.map((entry) => (
                <div key={entry.id} className="relative group/card">
                  <ArtifactCard
                    artifact={{
                      filename: entry.filename,
                      code: '',
                      language: entry.language,
                    }}
                    onClick={() => handleOpenArtifact(entry)}
                  />
                  {/* Delete button on hover */}
                  <button
                    className="absolute top-2 right-2 w-7 h-7 rounded-[6px] bg-[rgba(0,0,0,0.5)] flex items-center justify-center text-text3 opacity-0 group-hover/card:opacity-100 hover:text-danger hover:bg-[rgba(239,68,68,0.2)] transition-all z-10"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(entry);
                    }}
                    title="Delete artifact"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
