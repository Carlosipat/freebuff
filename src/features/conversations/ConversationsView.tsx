import { useState, useEffect, useRef, useCallback } from 'react';
import { useApp } from '@/context/AppContext';
import * as chatService from '@/services/chatService';
import * as projectService from '@/services/projectService';
import type { ChatSession, Project } from '@/types';
import JSZip from 'jszip';

export function ConversationsView() {
  const { state, actions } = useApp();
  const { chats, projects } = state;
  const [searchQuery, setSearchQuery] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [showMoveModal, setShowMoveModal] = useState(false);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [focusedIndex, setFocusedIndex] = useState(-1);

  const currentSessionId = chatService.getCurrentSessionId();

  // Separate starred and unstarred chats
  const starred = chats.filter(c => c.starred).sort((a, b) => b.updatedAt - a.updatedAt);
  const unstarred = chats.filter(c => !c.starred).sort((a, b) => b.updatedAt - a.updatedAt);
  const orderedChats = [...starred, ...unstarred];
  const filteredChats = searchQuery.trim()
    ? orderedChats.filter(c => c.title.toLowerCase().includes(searchQuery.toLowerCase()))
    : orderedChats;

  // Focus rename input when renaming starts
  useEffect(() => {
    if (renamingId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renamingId]);

  // Keyboard navigation: arrow keys to move, Enter to select, Escape to exit
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't interfere with renaming or modal inputs
      if (renamingId || showMoveModal) return;

      if (selectMode) {
        if (e.key === 'Escape') {
          setSelectMode(false);
          setSelectedIds(new Set());
          return;
        }
        // In select mode, space toggles selection
        if (e.key === ' ' && focusedIndex >= 0 && focusedIndex < filteredChats.length) {
          e.preventDefault();
          const chat = filteredChats[focusedIndex];
          setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(chat.id)) next.delete(chat.id);
            else next.add(chat.id);
            return next;
          });
          return;
        }
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIndex(prev => {
          if (filteredChats.length === 0) return -1;
          if (prev === -1) return 0;
          const next = e.key === 'ArrowDown' ? prev + 1 : prev - 1;
          return Math.max(0, Math.min(next, filteredChats.length - 1));
        });
        // Scroll the focused item into view
        requestAnimationFrame(() => {
          const items = listRef.current?.querySelectorAll('[data-chat-id]');
          if (items && focusedIndex >= 0) {
            const targetIdx = e.key === 'ArrowDown' ? Math.min(focusedIndex + 1, filteredChats.length - 1) : Math.max(focusedIndex - 1, 0);
            items[targetIdx]?.scrollIntoView({ block: 'nearest' });
          }
        });
        return;
      }

      if (e.key === 'Enter' && focusedIndex >= 0 && focusedIndex < filteredChats.length) {
        e.preventDefault();
        const chat = filteredChats[focusedIndex];
        if (selectMode) {
          setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(chat.id)) next.delete(chat.id);
            else next.add(chat.id);
            return next;
          });
        } else {
          handleSelectChat(chat.id);
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectMode, focusedIndex, filteredChats, renamingId, showMoveModal]);

  // Reset focused index when filter changes
  useEffect(() => {
    setFocusedIndex(-1);
  }, [searchQuery]);

  function handleSelectChat(sid: string) {
    if (state.settings.incognito) {
      actions.showToast('Disable incognito mode to access regular conversations', 'info');
      return;
    }
    chatService.setCurrentSessionId(sid);
    window.history.pushState(null, '', `/chat/${sid}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.dispatchEvent(new CustomEvent('retrai-select-chat', { detail: { sessionId: sid } }));
  }

  async function handleDeleteChat(e: React.MouseEvent, sid: string) {
    e.stopPropagation();
    const chat = chats.find(c => c.id === sid);
    const title = chat?.title || 'this chat';
    if (!confirm(`Delete "${title}"?`)) return;
    try {
      await chatService.deleteSession(sid);
      await actions.loadChats();
      window.dispatchEvent(new CustomEvent('retrai-chat-deleted'));
      window.dispatchEvent(new CustomEvent('retrai-request-new-chat'));
      actions.showToast('Chat deleted', 'success');
    } catch {
      actions.showToast('Failed to delete chat', 'error');
    }
  }

  function handleStartRename(e: React.MouseEvent, sid: string, title: string) {
    e.stopPropagation();
    setRenamingId(sid);
    setRenameValue(title);
  }

  async function handleFinishRename(sid: string) {
    const newTitle = renameValue.trim();
    if (!newTitle || !renamingId) {
      setRenamingId(null);
      return;
    }
    try {
      await chatService.renameSession(sid, newTitle);
      await actions.loadChats();
      setRenamingId(null);
      actions.showToast('Chat renamed', 'success');
    } catch {
      actions.showToast('Failed to rename chat', 'error');
      setRenamingId(null);
    }
  }

  async function handleToggleStar(e: React.MouseEvent, sid: string) {
    e.stopPropagation();
    try {
      const nowStarred = await chatService.toggleFavorite(sid);
      await actions.loadChats();
      actions.showToast(nowStarred ? 'Chat favorited' : 'Chat unfavorited', 'success');
    } catch {
      actions.showToast('Failed to update favorite', 'error');
    }
  }

  async function handleBatchDelete() {
    const count = selectedIds.size;
    if (!confirm(`Delete ${count} conversation${count > 1 ? 's' : ''}?`)) return;
    try {
      await Promise.all(Array.from(selectedIds).map(id => chatService.deleteSession(id)));
      await actions.loadChats();
      setSelectedIds(new Set());
      setSelectMode(false);
      window.dispatchEvent(new CustomEvent('retrai-chat-deleted'));
      window.dispatchEvent(new CustomEvent('retrai-request-new-chat'));
      actions.showToast(`${count} chat${count > 1 ? 's' : ''} deleted`, 'success');
    } catch {
      actions.showToast('Failed to delete conversations', 'error');
    }
  }

  async function handleBatchStar() {
    const ids = Array.from(selectedIds);
    try {
      await Promise.all(ids.map(id => chatService.toggleFavorite(id)));
      await actions.loadChats();
      setSelectedIds(new Set());
      setSelectMode(false);
      actions.showToast(`Updated ${ids.length} chat${ids.length > 1 ? 's' : ''}`, 'success');
    } catch {
      actions.showToast('Failed to update conversations', 'error');
    }
  }

  async function handleMoveToProject(projectId: string) {
    // For now, just associate sessions with a project in context
    try {
      await projectService.addSessionsToProject(projectId, Array.from(selectedIds));
      await actions.loadChats();
      setSelectedIds(new Set());
      setSelectMode(false);
      setShowMoveModal(false);
      actions.showToast(`Moved to project`, 'success');
    } catch {
      actions.showToast('Failed to move conversations', 'error');
    }
  }

  const someUnstarred = chats.filter(c => selectedIds.has(c.id)).some(c => !c.starred);

  // ─── Export helpers ───
  async function exportAsJSON(sid: string) {
    try {
      const msgs = await chatService.loadSession(sid);
      const chat = chats.find(c => c.id === sid);
      const data = {
        title: chat?.title || 'Untitled',
        exportedAt: new Date().toISOString(),
        messageCount: msgs.length,
        messages: msgs.map(m => ({
          role: m.role,
          content: m.content,
          createdAt: new Date(m.createdAt).toISOString(),
        })),
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(chat?.title || 'conversation').replace(/[^a-zA-Z0-9_-]/g, '_')}.json`;
      a.click();
      URL.revokeObjectURL(url);
      actions.showToast('Exported as JSON', 'success');
    } catch (e) {
      actions.showToast('Failed to export', 'error');
    }
  }

  async function exportAsMarkdown(sid: string) {
    try {
      const msgs = await chatService.loadSession(sid);
      const chat = chats.find(c => c.id === sid);
      const lines: string[] = [];
      lines.push(`# ${chat?.title || 'Conversation'}`);
      lines.push(`*Exported on ${new Date().toLocaleString()}*`);
      lines.push('');
      lines.push('---');
      lines.push('');
      for (const msg of msgs) {
        const role = msg.role === 'user' ? '**You**' : '**Retrai AI**';
        lines.push(`${role} — ${new Date(msg.createdAt).toLocaleString()}`);
        lines.push('');
        lines.push(msg.content);
        lines.push('');
        lines.push('---');
        lines.push('');
      }
      if (msgs.length === 0) {
        lines.push('*(No messages in this conversation)*');
        lines.push('');
      }
      const md = lines.join('\n');
      const blob = new Blob([md], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(chat?.title || 'conversation').replace(/[^a-zA-Z0-9_-]/g, '_')}.md`;
      a.click();
      URL.revokeObjectURL(url);
      actions.showToast('Exported as Markdown', 'success');
    } catch (e) {
      actions.showToast('Failed to export', 'error');
    }
  }

  async function exportAsDocx(sid: string) {
    try {
      const msgs = await chatService.loadSession(sid);
      const chat = chats.find(c => c.id === sid);
      const docx = await import('docx');
      const children: any[] = [];
      children.push(new docx.Paragraph({ text: chat?.title || 'Conversation', heading: 'Title', alignment: docx.AlignmentType.CENTER }));
      for (const msg of msgs) {
        const role = msg.role === 'user' ? 'You' : 'Retrai AI';
        children.push(new docx.Paragraph({ text: `${role} — ${new Date(msg.createdAt).toLocaleString()}`, heading: 'Heading2' }));
        children.push(new docx.Paragraph({ text: msg.content }));
      }
      if (msgs.length === 0) children.push(new docx.Paragraph({ text: '(No messages in this conversation)' }));
      const doc = new docx.Document({ sections: [{ children }] });
      const blob = await docx.Packer.toBlob(doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(chat?.title || 'conversation').replace(/[^a-zA-Z0-9_-]/g, '_')}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      actions.showToast('Exported as DOCX', 'success');
    } catch (e) {
      actions.showToast('Failed to export', 'error');
    }
  }

  async function exportAsPdf(sid: string) {
    try {
      const msgs = await chatService.loadSession(sid);
      const chat = chats.find(c => c.id === sid);
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF();
      let y = 10;
      pdf.setFontSize(16);
      pdf.text(chat?.title || 'Conversation', 10, y);
      y += 10;
      pdf.setFontSize(11);
      for (const msg of msgs) {
        const role = msg.role === 'user' ? 'You' : 'Retrai AI';
        pdf.text(`${role} — ${new Date(msg.createdAt).toLocaleString()}`, 10, y);
        y += 6;
        const lines = pdf.splitTextToSize(msg.content, 190);
        pdf.text(lines, 10, y);
        y += lines.length * 5 + 4;
        if (y > 280) { pdf.addPage(); y = 10; }
      }
      if (msgs.length === 0) pdf.text('(No messages in this conversation)', 10, y);
      pdf.save(`${(chat?.title || 'conversation').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
      actions.showToast('Exported as PDF', 'success');
    } catch (e) {
      actions.showToast('Failed to export', 'error');
    }
  }

  /** Build Markdown content for a single conversation (reused by combined export and ZIP) */
  async function buildConversationMarkdown(sid: string): Promise<{ title: string; md: string }> {
    const msgs = await chatService.loadSession(sid);
    const chat = chats.find(c => c.id === sid);
    const title = chat?.title || 'Untitled';
    const lines: string[] = [];
    lines.push(`# ${title}`);
    lines.push('');
    for (const msg of msgs) {
      const role = msg.role === 'user' ? '**You**' : '**Retrai AI**';
      lines.push(`${role} — ${new Date(msg.createdAt).toLocaleString()}`);
      lines.push('');
      lines.push(msg.content);
      lines.push('');
      lines.push('---');
      lines.push('');
    }
    if (msgs.length === 0) {
      lines.push('*(No messages in this conversation)*');
      lines.push('');
      lines.push('---');
      lines.push('');
    }
    return { title, md: lines.join('\n') };
  }

  async function handleBatchExportCombinedMarkdown() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const allParts: string[] = [];
    allParts.push(`# Combined Export — ${ids.length} Conversations`);
    allParts.push(`*Exported on ${new Date().toLocaleString()}*`);
    allParts.push('');
    allParts.push('---');
    allParts.push('');
    for (const sid of ids) {
      const { title, md } = await buildConversationMarkdown(sid);
      allParts.push(md);
    }
    const combined = allParts.join('\n');
    const blob = new Blob([combined], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `combined_export_${ids.length}_conversations.md`;
    a.click();
    URL.revokeObjectURL(url);
    setSelectedIds(new Set());
    setSelectMode(false);
    actions.showToast(`Exported ${ids.length} conversations as combined Markdown`, 'success');
  }

  async function handleBatchExportZip() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const zip = new JSZip();
    const results: { title: string; md: string }[] = [];
    for (const sid of ids) {
      const result = await buildConversationMarkdown(sid);
      results.push(result);
      const safeName = result.title.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_') || 'conversation';
      zip.file(`${safeName}.md`, result.md);
    }
    // Also add a combined version inside the ZIP for convenience
    const allParts = results.map(r => r.md);
    const header = `# Combined Export — ${ids.length} Conversations\n*Exported on ${new Date().toLocaleString()}*\n\n---\n`;
    zip.file('_combined.md', header + allParts.join('\n'));

    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `conversations_export_${ids.length}_chats.zip`;
    a.click();
    URL.revokeObjectURL(url);
    setSelectedIds(new Set());
    setSelectMode(false);
    actions.showToast(`Exported ${ids.length} conversations as ZIP`, 'success');
  }

  return (
    <div className="view active flex flex-col flex-1 overflow-hidden" id="conversations-view">
      {/* Search + actions bar */}
      <div className="flex items-center gap-2 px-5 py-3 border-b border-border flex-shrink-0">
        <div className="relative flex-1">
          <svg
            className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text3 pointer-events-none"
            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
          </svg>
          <input
            className="w-full bg-bg-3 border border-border rounded-[8px] pl-9 pr-3 py-2 text-[13px] text-text outline-none placeholder:text-text3/50 transition-colors focus:border-accent/40"
            placeholder="Search conversations…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <button
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-[7px] text-[12px] font-medium transition-colors flex-shrink-0 ${
            selectMode
              ? 'bg-accent-bg text-accent border border-accent/30'
              : 'text-text3 border border-border hover:bg-bg-3 hover:text-text2'
          }`}
          onClick={() => {
            setSelectMode(!selectMode);
            if (selectMode) setSelectedIds(new Set());
          }}
          title={selectMode ? 'Exit selection mode' : 'Select conversations'}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
          </svg>
          {selectMode ? 'Done' : 'Select'}
        </button>
      </div>

      {/* Section title */}
      <div className="px-5 pt-4 pb-2 flex-shrink-0">
        <div className="flex items-center gap-2">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-text3">
            Conversations
          </div>

        </div>
      </div>

      {/* Conversation list */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden" ref={listRef}>
        {filteredChats.length === 0 && (
          <div className="px-8 py-12 text-center">
            <div className="text-[14px] text-text2 font-medium mb-1">
              {searchQuery.trim() ? 'No conversations match your search' : 'No conversations yet'}
            </div>
            <div className="text-[12px] text-text3 leading-relaxed">
              {searchQuery.trim() ? 'Try a different search term' : 'Start a new chat to begin'}
            </div>
          </div>
        )}
        {filteredChats.map((chat, chatIdx) => {
          const isActive = chat.id === currentSessionId;
          const isRenaming = renamingId === chat.id;
          return (
            <div
              key={chat.id}
              data-chat-id={chat.id}
              className={`flex items-center gap-2 px-5 py-2.5 mx-2 rounded-[8px] cursor-pointer transition-colors group/chat ${
                isActive && !selectMode
                  ? 'bg-accent-bg text-text'
                  : focusedIndex === chatIdx && !selectMode
                    ? 'bg-bg-3 text-text border border-accent/30'
                    : 'text-text2 hover:bg-bg-3 hover:text-text'
              }`}
              onClick={() => {
                if (selectMode) {
                  setSelectedIds(prev => {
                    const next = new Set(prev);
                    if (next.has(chat.id)) next.delete(chat.id);
                    else next.add(chat.id);
                    return next;
                  });
                } else {
                  handleSelectChat(chat.id);
                }
              }}
            >
              {/* Selection checkbox or star icon */}
              {selectMode ? (
                <div className={`w-4 h-4 flex-shrink-0 rounded-[4px] border-2 flex items-center justify-center transition-colors ${
                  selectedIds.has(chat.id)
                    ? 'bg-accent border-accent'
                    : 'border-text3/30 hover:border-text2'
                }`}>
                  {selectedIds.has(chat.id) && (
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                    </svg>
                  )}
                </div>
              ) : (
                <button
                  className={`w-4 h-4 flex-shrink-0 flex items-center justify-center rounded-[3px] transition-colors ${
                    chat.starred
                      ? 'text-accent opacity-100'
                      : 'text-text3 opacity-0 group-hover/chat:opacity-40 hover:opacity-100'
                  }`}
                  onClick={(e) => handleToggleStar(e, chat.id)}
                  title={chat.starred ? 'Unfavorite' : 'Favorite'}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
                  </svg>
                </button>
              )}

              {/* Title / Rename input */}
              <div className="flex-1 min-w-0">
                {isRenaming ? (
                  <input
                    ref={renameInputRef}
                    className="w-full bg-bg-3 border border-border2 rounded-[4px] px-1.5 py-0.5 text-[13px] text-text outline-none"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onBlur={() => handleFinishRename(chat.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleFinishRename(chat.id);
                      } else if (e.key === 'Escape') {
                        setRenamingId(null);
                      }
                    }}
                    onClick={(e) => e.stopPropagation()}
                  />
                ) : (
                  <div className="text-[13px] font-medium overflow-hidden whitespace-nowrap text-ellipsis">
                    {chat.title}
                  </div>
                )}
              </div>

              {/* Message count */}
              <span className="text-[11px] text-text3/60 flex-shrink-0">
                {chat.messageCount} msg
              </span>

              {/* Actions */}
              {!isRenaming && !selectMode && (
                <div className="flex gap-0.5 opacity-0 group-hover/chat:opacity-100 transition-opacity flex-shrink-0">
                  <button
                    className="w-6 h-6 rounded-[5px] flex items-center justify-center text-text3 hover:bg-bg-4 hover:text-text transition-colors"
                    onClick={(e) => handleStartRename(e, chat.id, chat.title)}
                    title="Rename"
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" />
                    </svg>
                  </button>
                  {/* Export button */}
                  <div className="relative group/export">
                    <button
                      className="w-6 h-6 rounded-[5px] flex items-center justify-center text-text3 hover:bg-bg-4 hover:text-text transition-colors"
                      title="Export"
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                      </svg>
                    </button>
                    {/* Export dropdown */}
                    <div className="absolute right-0 top-full mt-1 w-[130px] bg-bg-2 border border-border2 rounded-[8px] p-1 shadow-lg opacity-0 group-hover/export:opacity-100 transition-opacity pointer-events-none group-hover/export:pointer-events-auto z-20">
                      <button
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] text-[12px] text-text2 hover:bg-bg-3 hover:text-text transition-colors"
                        onClick={(e) => { e.stopPropagation(); exportAsJSON(chat.id); }}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                        </svg>
                        Export JSON
                      </button>
                      <button
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] text-[12px] text-text2 hover:bg-bg-3 hover:text-text transition-colors"
                        onClick={(e) => { e.stopPropagation(); exportAsMarkdown(chat.id); }}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                        </svg>
                        Export Markdown
                      </button>
                      <button
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] text-[12px] text-text2 hover:bg-bg-3 hover:text-text transition-colors"
                        onClick={(e) => { e.stopPropagation(); exportAsDocx(chat.id); }}
                      >
                        Export DOCX
                      </button>
                      <button
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] text-[12px] text-text2 hover:bg-bg-3 hover:text-text transition-colors"
                        onClick={(e) => { e.stopPropagation(); exportAsPdf(chat.id); }}
                      >
                        Export PDF
                      </button>
                    </div>
                  </div>
                  <button
                    className="w-6 h-6 rounded-[5px] flex items-center justify-center text-text3 hover:bg-[rgba(239,68,68,0.15)] hover:text-danger transition-colors"
                    onClick={(e) => handleDeleteChat(e, chat.id)}
                    title="Delete"
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                    </svg>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Batch actions bar */}
      {selectMode && selectedIds.size > 0 && (
        <div className="flex items-center gap-2 px-5 py-2.5 border-t border-border bg-bg-2 flex-shrink-0">
          <span className="text-[12px] text-text3 mr-auto">
            {selectedIds.size} selected
          </span>
          {/* Batch Export dropdown */}
          <div className="relative group/batch-export">
            <button
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-[12px] font-medium text-text3 hover:bg-bg-3 transition-colors"
              title="Export selected"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              Export
            </button>
            <div className="absolute bottom-full left-0 mb-1 w-[190px] bg-bg-2 border border-border2 rounded-[8px] p-1 shadow-lg opacity-0 group-hover/batch-export:opacity-100 transition-opacity pointer-events-none group-hover/batch-export:pointer-events-auto z-20">
              <button
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] text-[12px] text-text2 hover:bg-bg-3 hover:text-text transition-colors"
                onClick={handleBatchExportCombinedMarkdown}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                </svg>
                Combined Markdown
              </button>
              <button
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] text-[12px] text-text2 hover:bg-bg-3 hover:text-text transition-colors"
                onClick={handleBatchExportZip}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 0 1-2.247 2.118H6.622a2.25 2.25 0 0 1-2.247-2.118L3.75 7.5m8.25 3v6.75m0 0-3-3m3 3 3-3M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z" />
                </svg>
                ZIP Archive
              </button>
            </div>
          </div>
          <button
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-[12px] font-medium text-accent hover:bg-accent-bg transition-colors"
            onClick={handleBatchStar}
            title={someUnstarred ? 'Favorite selected' : 'Unfavorite selected'}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
            </svg>
            {someUnstarred ? 'Favorite' : 'Unfavorite'}
          </button>
          <button
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-[12px] font-medium text-text3 hover:bg-bg-3 transition-colors"
            onClick={() => setShowMoveModal(true)}
            title="Move to project"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
            </svg>
            Move
          </button>
          <button
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-[12px] font-medium text-danger hover:bg-[rgba(239,68,68,0.1)] transition-colors"
            onClick={handleBatchDelete}
            title="Delete selected"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
            </svg>
            Delete
          </button>
        </div>
      )}

      {/* Move to project modal */}
      {showMoveModal && (
        <div
          className="fixed inset-0 bg-black/50 z-[800] flex items-center justify-center backdrop-blur-sm"
          onClick={() => setShowMoveModal(false)}
        >
          <div
            className="bg-bg-2 border border-border2 rounded-[14px] p-5 w-[400px] max-w-[90vw] max-h-[70vh] overflow-y-auto shadow-[0_16px_48px_rgba(0,0,0,0.5)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[15px] font-semibold text-text mb-1">
              Move to Project
            </div>
            <div className="text-[12px] text-text3 mb-4">
              Select a project for the {selectedIds.size} selected conversation{selectedIds.size > 1 ? 's' : ''}
            </div>
            {projects.length === 0 ? (
              <div className="text-[13px] text-text3 text-center py-6">
                No projects yet. Create a project first.
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {projects.map((project) => (
                  <button
                    key={project.id}
                    className="flex items-center gap-2.5 px-3 py-2.5 rounded-[8px] text-[13px] font-medium text-text2 hover:bg-bg-3 hover:text-text transition-colors text-left"
                    onClick={() => handleMoveToProject(project.id)}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
                    </svg>
                    {project.name}
                  </button>
                ))}
              </div>
            )}
            <button
              className="w-full mt-4 px-3 py-2 rounded-[8px] text-[13px] font-medium text-text3 hover:bg-bg-3 transition-colors"
              onClick={() => setShowMoveModal(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
