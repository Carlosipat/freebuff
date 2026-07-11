import { useState, useEffect, useRef, useCallback } from 'react';
import { useApp } from '@/context/AppContext';
import { IconSearch, IconClose, IconChat, IconCode, IconProjects } from '@/components/Icons';

interface SearchResult {
  type: 'chat' | 'artifact' | 'project';
  id: string;
  title: string;
  subtitle: string;
  match: string;
}

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function SearchModal({ open, onClose }: SearchModalProps) {
  const { state, actions } = useApp();
  const { chats, artifacts, projects } = state;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && inputRef.current) {
      inputRef.current.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const q = query.toLowerCase();
    const found: SearchResult[] = [];

    // Search chats
    chats.forEach((chat) => {
      if (chat.title.toLowerCase().includes(q)) {
        found.push({
          type: 'chat',
          id: chat.id,
          title: chat.title,
          subtitle: `${chat.messageCount} messages`,
          match: chat.title,
        });
      }
    });

    // Search artifacts
    artifacts.forEach((art) => {
      if (art.filename.toLowerCase().includes(q) || art.language.toLowerCase().includes(q)) {
        found.push({
          type: 'artifact',
          id: art.id,
          title: art.filename,
          subtitle: art.language,
          match: art.filename,
        });
      }
    });

    // Search projects
    projects.forEach((proj) => {
      if (proj.name.toLowerCase().includes(q) || proj.description.toLowerCase().includes(q)) {
        found.push({
          type: 'project',
          id: proj.id,
          title: proj.name,
          subtitle: proj.description.slice(0, 60),
          match: proj.name,
        });
      }
    });

    setResults(found.slice(0, 20));
    setSelectedIdx(0);
  }, [query, chats, artifacts, projects]);

  const handleSelect = useCallback((result: SearchResult) => {
    if (result.type === 'chat') {
      window.history.pushState(null, '', `/chat/${result.id}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
      window.dispatchEvent(new CustomEvent('retrai-select-chat', { detail: { sessionId: result.id } }));
    } else if (result.type === 'artifact') {
      const entry = artifacts.find(a => a.id === result.id);
      if (entry) {
        window.dispatchEvent(new CustomEvent('retrai-open-artifact', {
          detail: {
            filename: entry.filename,
            language: entry.language,
            code: '',
          }
        }));
      }
    } else if (result.type === 'project') {
      window.history.pushState(null, '', '/projects');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
    onClose();
    setQuery('');
  }, [artifacts, onClose]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx(i => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && results[selectedIdx]) {
      handleSelect(results[selectedIdx]);
    } else if (e.key === 'Escape') {
      onClose();
      setQuery('');
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[1000] flex items-start justify-center pt-[10vh]" onClick={(e) => { if (e.target === e.currentTarget) { onClose(); setQuery(''); } }}>
      <div className="bg-bg-2 border border-border2 rounded-[16px] shadow-[0_16px_48px_rgba(0,0,0,0.5)] w-full max-w-[520px] max-h-[60vh] flex flex-col overflow-hidden">
        {/* Input */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-border">
          <IconSearch />
          <input
            ref={inputRef}
            className="flex-1 text-[14px] text-text bg-transparent outline-none"
            placeholder="Search chats, artifacts..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button className="w-7 h-7 rounded-[6px] flex items-center justify-center text-text3 hover:bg-bg-3 hover:text-text transition-colors" onClick={() => { onClose(); setQuery(''); }}>
            <IconClose />
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-2">
          {results.length === 0 && query.trim() ? (
            <div className="text-center py-8 text-text3 text-[13px]">No results found</div>
          ) : results.length === 0 ? (
            <div className="text-center py-8 text-text3 text-[13px]">Type to search across chats and artifacts</div>
          ) : (
            results.map((result, idx) => (
              <div
                key={result.type + '-' + result.id}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-[8px] cursor-pointer transition-colors ${
                  idx === selectedIdx ? 'bg-bg-3' : 'hover:bg-bg-3'
                }`}
                onClick={() => handleSelect(result)}
                onMouseEnter={() => setSelectedIdx(idx)}
              >
                <div className="w-8 h-8 rounded-[7px] bg-bg-3 flex items-center justify-center flex-shrink-0">
                  {result.type === 'chat' ? <IconChat /> : result.type === 'project' ? <IconProjects /> : <IconCode />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] font-medium overflow-hidden whitespace-nowrap text-ellipsis">{result.title}</div>
                  <div className="text-[11px] text-text3">{result.subtitle}</div>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-[4px] bg-bg-3 text-text3 uppercase font-medium">
                  {result.type}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
