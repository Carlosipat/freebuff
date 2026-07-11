import { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { useApp } from '@/context/AppContext';
import { IconPlus, IconBack, IconSend, IconStop, IconEdit } from '@/components/Icons';
import type { Project, ProjectSession, ProjectFile, ProjectSkill, ProjectMemory, Message } from '@/types';
import { generateId, formatDate, getUserLocalStorageKey } from '@/utils/helpers';
import * as projectService from '@/services/projectService';
import * as knowledgeService from '@/services/knowledgeService';
import * as storageService from '@/services/storageService';
import { chatStream } from '@/services/aiService';
import { getUid } from '@/services/authService';
import { Keys } from '@/services/keys';

export function ProjectsView() {
  const { state, actions } = useApp();

  const { projects } = state;
  const [localProjects, setLocalProjects] = useState<Project[]>([]);
  const [search, setSearch] = useState('');
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [projectSessions, setProjectSessions] = useState<ProjectSession[]>([]);
  const [activeSession, setActiveSession] = useState<string | null>(null);
  const [projectMessages, setProjectMessages] = useState<any[]>([]);
  const [projectInput, setProjectInput] = useState('');
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>([]);
  const DEFAULT_SKILLS: ProjectSkill[] = [
    { id: 'websearch', name: 'Web Search', description: 'Search the internet for up-to-date info', enabled: true },
    { id: 'calculator', name: 'Calculator', description: 'Perform math and unit conversions', enabled: true },
    { id: 'imagegen', name: 'Image Generation', description: 'Generate images from text descriptions', enabled: true },
    { id: 'fileanalysis', name: 'File Analysis', description: 'Read and analyze PDF, DOCX, CSV, ZIP files', enabled: true },
    { id: 'codegen', name: 'Code Generation', description: 'Write, review, and debug code', enabled: true },
  ];

  const [projectSkills, setProjectSkills] = useState<ProjectSkill[]>(DEFAULT_SKILLS);
  const [projectMemories, setProjectMemories] = useState<ProjectMemory[]>([]);
  const [knowledgeDocs, setKnowledgeDocs] = useState<import('@/types').KnowledgeDocument[]>([]);
  const [knowledgeSearch, setKnowledgeSearch] = useState('');
  const [uploadingKnowledge, setUploadingKnowledge] = useState(false);
  const [activeTab, setActiveTab] = useState<'instructions' | 'files' | 'skills' | 'mem' | 'knowledge'>('files');
  const [projectStreaming, setProjectStreaming] = useState('');
  const [projectIsStreaming, setProjectIsStreaming] = useState(false);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [renamingProject, setRenamingProject] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [editingInstructions, setEditingInstructions] = useState(false);
  const [instructionsText, setInstructionsText] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);
  const projectAbortRef = useRef<AbortController | null>(null);
  const projectMsgEndRef = useRef<HTMLDivElement>(null);

  // Load project skills from KV on mount (with localStorage fallback)
  useEffect(() => {
    const uid = getUid();
    if (!uid || uid === 'guest') return;
    (async () => {
      try {
        const skillsKvKey = Keys.settingsKey(uid, 'project_skills');
        const stored = await storageService.kvGet(skillsKvKey);
        if (stored && Array.isArray(stored)) {
          setProjectSkills(stored);
        }
      } catch {
        // Fallback: try localStorage
        try {
          const stored = localStorage.getItem(getUserLocalStorageKey(uid, 'project_skills'));
          if (stored) setProjectSkills(JSON.parse(stored));
        } catch {}
      }
    })();
  }, []);

  // Save project skills to KV + localStorage on change
  useEffect(() => {
    const uid = getUid();
    if (!uid || uid === 'guest') {
      // Guest: write to localStorage only
      try {
        localStorage.setItem(getUserLocalStorageKey(uid, 'project_skills'), JSON.stringify(projectSkills));
      } catch {}
      return;
    }
    // Write to KV (fire-and-forget) + localStorage cache
    const skillsKvKey = Keys.settingsKey(uid, 'project_skills');
    storageService.kvSet(skillsKvKey, projectSkills).catch(() => {});
    try {
      localStorage.setItem(getUserLocalStorageKey(uid, 'project_skills'), JSON.stringify(projectSkills));
    } catch {}
  }, [projectSkills]);

  const displayProjects = localProjects.length > 0 ? localProjects : projects;
  const filteredProjects = displayProjects.filter(
    (p) => p.name.toLowerCase().includes(search.toLowerCase()) || p.description.toLowerCase().includes(search.toLowerCase())
  );

  // Read route param to auto-select a project
  const { id: routeProjectId } = useParams();

  // Load projects on mount
  useEffect(() => {
    projectService.loadProjects().then(setLocalProjects);
  }, [projects]);

  // Auto-select project from route param
  useEffect(() => {
    if (routeProjectId && localProjects.length > 0 && !selectedProject) {
      const found = localProjects.find(p => p.id === routeProjectId);
      if (found) handleSelectProject(found);
    }
  }, [routeProjectId, localProjects]);

  // Close menu on click outside
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpenId(null);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function handleCreateProject() {
    if (!newName.trim()) return;
    const project: Project = {
      id: generateId(),
      name: newName.trim(),
      description: newDesc.trim(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      sessionCount: 0,
      fileCount: 0,
    };
    projectService.saveProject(project).then(() => {
      setLocalProjects((prev) => [project, ...prev]);
      setShowNewModal(false);
      setNewName('');
      setNewDesc('');
      actions.showToast('Project created', 'success');
    }).catch(() => {
      actions.showToast('Failed to save project', 'error');
    });
  }

  function handleSelectProject(project: Project) {
    setSelectedProject(project);
    setInstructionsText(project.instructions || '');
    setEditingInstructions(false);
    setProjectSessions([]);
    setActiveSession(null);
    setProjectMessages([]);
    // Load files for this project
    projectService.getProjectFiles(project.id).then(setProjectFiles).catch(() => setProjectFiles([]));
    // Load knowledge base for this project
    setKnowledgeSearch('');
    knowledgeService.getKnowledgeDocuments(project.id).then(setKnowledgeDocs).catch(() => setKnowledgeDocs([]));
  }

  function handleRename(id: string, currentName: string) {
    setRenamingProject(id);
    setRenameValue(currentName);
    setMenuOpenId(null);
  }

  async function handleRenameSave(id: string) {
    if (!renameValue.trim()) return;
    try {
      await actions.updateProject(id, { name: renameValue.trim() });
      setLocalProjects(prev => prev.map(p => p.id === id ? { ...p, name: renameValue.trim(), updatedAt: Date.now() } : p));
      if (selectedProject?.id === id) {
        setSelectedProject(prev => prev ? { ...prev, name: renameValue.trim(), updatedAt: Date.now() } : null);
      }
      actions.showToast('Project renamed', 'success');
    } catch {
      actions.showToast('Failed to rename project', 'error');
    }
    setRenamingProject(null);
    setRenameValue('');
  }

  async function handleDeleteProject(id: string) {
    setMenuOpenId(null);
    if (!confirm('Are you sure you want to delete this project? This will remove all associated sessions and files.')) return;
    try {
      await actions.deleteProject(id);
      setLocalProjects(prev => prev.filter(p => p.id !== id));
      if (selectedProject?.id === id) setSelectedProject(null);
      actions.showToast('Project deleted', 'success');
    } catch {
      actions.showToast('Failed to delete project', 'error');
    }
  }

  async function handleSaveInstructions() {
    if (!selectedProject) return;
    try {
      await actions.updateProject(selectedProject.id, { instructions: instructionsText });
      setSelectedProject(prev => prev ? { ...prev, instructions: instructionsText, updatedAt: Date.now() } : null);
      setEditingInstructions(false);
      actions.showToast('Instructions saved', 'success');
    } catch {
      actions.showToast('Failed to save instructions', 'error');
    }
  }

  function startProjectChat() {
    const session: ProjectSession = {
      id: generateId(),
      projectId: selectedProject!.id,
      title: 'Session ' + (projectSessions.length + 1),
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setProjectSessions([...projectSessions, session]);
    setActiveSession(session.id);
    setProjectMessages([]);
  }

  async function buildProjectSystemPrompt(): Promise<string> {
    const project = selectedProject;
    if (!project) return '';
    const lines: string[] = [];
    lines.push(`You are an AI assistant working on the project "${project.name}".`);
    if (project.description) {
      lines.push(`Project description: ${project.description}`);
    }
    lines.push('');

    const enabledSkills = projectSkills.filter(s => s.enabled);
    if (enabledSkills.length > 0) {
      lines.push('You have the following skills available for this project:');
      enabledSkills.forEach(s => {
        lines.push(`- ${s.name}: ${s.description}`);
      });
      lines.push('');
    }

    if (projectMemories.length > 0) {
      lines.push('Context notes for this project:');
      projectMemories.forEach(m => {
        lines.push(`- ${m.content}`);
      });
      lines.push('');
    }

    if (projectFiles.length > 0) {
      lines.push('The following files are attached to this project:');
      projectFiles.forEach(f => {
        lines.push(`- ${f.name} (${f.type || 'unknown'})`);
      });
      lines.push('');
    }

    if (knowledgeDocs.length > 0) {
      lines.push(`=== PROJECT KNOWLEDGE BASE (${knowledgeDocs.length} document${knowledgeDocs.length > 1 ? 's' : ''}) ===`);
      lines.push('');
      // Load full content for the first 5 docs and include excerpts
      const loadedDocs = await Promise.all(
        knowledgeDocs.slice(0, 5).map(async (d) => {
          try {
            const full = await knowledgeService.getKnowledgeDocument(selectedProject!.id, d.id);
            return full || d;
          } catch {
            return d;
          }
        })
      );
      for (const doc of loadedDocs) {
        const sizeLabel = doc.fileSize > 1024
          ? `${(doc.fileSize / 1024).toFixed(1)} KB`
          : `${doc.fileSize} B`;
        lines.push(`📄 ${doc.filename} (${sizeLabel})`);
        if (doc.content) {
          // Include first 2000 chars of each document so the AI can reference actual content
          const excerpt = doc.content.slice(0, 2000);
          lines.push('```');
          lines.push(excerpt);
          if (doc.content.length > 2000) lines.push('... [content truncated]');
          lines.push('```');
        }
        lines.push('');
      }
      if (knowledgeDocs.length > 5) {
        const remaining = knowledgeDocs.slice(5);
        lines.push(`Additional documents (${remaining.length} more — content not shown):`);
        remaining.slice(0, 10).forEach(d => {
          lines.push(`- ${d.filename}`);
        });
        if (remaining.length > 10) {
          lines.push(`... and ${remaining.length - 10} more`);
        }
        lines.push('');
      }
    }

    lines.push('Answer the user\'s questions in the context of this project.');
    return lines.join('\n');
  }

  function stopProjectStream() {
    if (projectAbortRef.current) {
      projectAbortRef.current.abort();
      projectAbortRef.current = null;
    }
    setProjectIsStreaming(false);
  }

  async function sendProjectMessage() {
    if (!projectInput.trim() || projectIsStreaming) return;
    const msg: Message = {
      role: 'user',
      content: projectInput.trim(),
      id: generateId(),
      createdAt: Date.now(),
    };
    const updatedMessages = [...projectMessages, msg];
    setProjectMessages(updatedMessages);
    setProjectInput('');
    setProjectStreaming('');
    setProjectIsStreaming(true);

    const abortController = new AbortController();
    projectAbortRef.current = abortController;

    // Build messages array with project system context
    const systemPrompt = await buildProjectSystemPrompt();
    const aiMessages: Array<{ role: string; content: string }> = [];
    if (systemPrompt) {
      aiMessages.push({ role: 'system', content: systemPrompt });
    }
    updatedMessages.forEach(m => {
      if (m.content && m.role) {
        aiMessages.push({ role: m.role, content: m.content });
      }
    });

    chatStream(aiMessages, {
      signal: abortController.signal,
      onChunk: (_chunk, full) => {
        setProjectStreaming(full);
      },
      onDone: (response) => {
        if (response) {
          const assistantMsg: Message = {
            role: 'assistant',
            content: response,
            id: generateId(),
            createdAt: Date.now(),
          };
          setProjectMessages(prev => [...prev, assistantMsg]);
        }
        setProjectStreaming('');
        setProjectIsStreaming(false);
        projectAbortRef.current = null;
      },
      onError: (err) => {
        actions.showToast('AI request failed: ' + ((err as Error)?.message || 'Unknown error'), 'error');
        setProjectIsStreaming(false);
        setProjectStreaming('');
        projectAbortRef.current = null;
      },
    });
  }

  // Cleanup abort controller on unmount
  useEffect(() => {
    return () => {
      if (projectAbortRef.current) {
        projectAbortRef.current.abort();
      }
    };
  }, []);

  // Auto-scroll project messages to bottom
  useEffect(() => {
    projectMsgEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [projectMessages, projectStreaming]);

  function toggleSkill(id: string) {
    setProjectSkills(
      projectSkills.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
    );
  }

  async function handleKnowledgeUpload(files: FileList | null) {
    if (!files || files.length === 0 || !selectedProject) return;
    setUploadingKnowledge(true);
    const binaryExts = new Set(['pdf', 'docx', 'doc', 'xls', 'xlsx', 'ppt', 'pptx', 'zip']);
    for (const file of Array.from(files)) {
      try {
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        if (binaryExts.has(ext)) {
          // Binary files: pass Blob directly so extractTextFromAny handles PDF/DOCX
          await knowledgeService.addKnowledgeDocument(selectedProject.id, {
            name: file.name,
            content: file,
          });
        } else {
          // Text-based files: read as text
          const reader = new FileReader();
          const content = await new Promise<string>((resolve, reject) => {
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => reject(new Error('Failed to read file'));
            reader.readAsText(file);
          });
          await knowledgeService.addKnowledgeDocument(selectedProject.id, {
            name: file.name,
            content,
          });
        }
      } catch (err) {
        // If normal read fails, try passing blob directly
        try {
          await knowledgeService.addKnowledgeDocument(selectedProject.id, {
            name: file.name,
            content: file,
          });
        } catch (innerErr) {
          console.warn('Failed to upload knowledge document:', innerErr);
          actions.showToast(`Failed to upload ${file.name}`, 'error');
        }
      }
    }
    // Refresh knowledge docs
    const docs = await knowledgeService.getKnowledgeDocuments(selectedProject.id);
    setKnowledgeDocs(docs);
    actions.showToast(`${files.length} document${files.length > 1 ? 's' : ''} added to knowledge base`, 'success');
    setUploadingKnowledge(false);
  }

  async function handleDeleteKnowledgeDocument(docId: string) {
    if (!selectedProject) return;
    try {
      await knowledgeService.deleteKnowledgeDocument(selectedProject.id, docId);
      setKnowledgeDocs((prev) => prev.filter((d) => d.id !== docId));
      actions.showToast('Document removed from knowledge base', 'success');
    } catch {
      actions.showToast('Failed to delete document', 'error');
    }
  }

  const filteredKnowledgeDocs = knowledgeSearch
    ? knowledgeDocs.filter(
        (d) =>
          d.filename.toLowerCase().includes(knowledgeSearch.toLowerCase()) ||
          (d.summary || '').toLowerCase().includes(knowledgeSearch.toLowerCase())
      )
    : knowledgeDocs;

  function addProjectMemory() {
    const content = prompt('Add a memory note:');
    if (content) {
      setProjectMemories([
        ...projectMemories,
        { id: generateId(), content, createdAt: Date.now() },
      ]);
    }
  }

  // If a project is selected, show project detail
  if (selectedProject) {
    return (
      <div className="flex flex-col h-full overflow-hidden" id="project-detail" style={{ display: 'flex' }}>
        {/* Header */}
        <div className="pd-header flex items-start gap-3.5 px-6 py-5 pb-4 border-b border-border flex-shrink-0">
          <button
            className="w-[30px] h-[30px] rounded-[7px] flex items-center justify-center text-text3 hover:bg-bg-3 hover:text-text transition-colors mt-0.5 flex-shrink-0"
            onClick={() => setSelectedProject(null)}
          >
            <IconBack />
          </button>
          <div className="w-10 h-10 rounded-[10px] bg-accent-bg flex items-center justify-center flex-shrink-0">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} style={{ color: 'var(--accent)' }}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
            </svg>
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              {renamingProject === selectedProject.id ? (
                <div className="flex items-center gap-1.5">
                  <input
                    className="text-[17px] font-bold tracking-tight bg-bg-3 border border-border2 rounded-[6px] px-2 py-0.5 text-text outline-none"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRenameSave(selectedProject.id);
                      if (e.key === 'Escape') setRenamingProject(null);
                    }}
                    autoFocus
                  />
                  <button
                    className="w-6 h-6 rounded-[6px] flex items-center justify-center text-accent hover:bg-accent-bg transition-colors"
                    onClick={() => handleRenameSave(selectedProject.id)}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                    </svg>
                  </button>
                  <button
                    className="w-6 h-6 rounded-[6px] flex items-center justify-center text-text3 hover:bg-bg-3 transition-colors"
                    onClick={() => setRenamingProject(null)}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ) : (
                <>
                  <div className="text-[17px] font-bold mb-0.5 tracking-tight">{selectedProject.name}</div>
                  <button
                    className="w-7 h-7 rounded-[7px] flex items-center justify-center text-text3 hover:bg-bg-3 hover:text-text transition-colors -ml-0.5"
                    onClick={() => handleRename(selectedProject.id, selectedProject.name)}
                    title="Rename project"
                  >
                    <IconEdit />
                  </button>
                </>
              )}
            </div>
            <div className="text-[12px] text-text3">{selectedProject.description}</div>
          </div>
          <div className="flex gap-1.5">
            <button className="btn-secondary flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] text-text2 font-medium text-[13px] border border-border bg-bg-3 hover:bg-bg-4 hover:text-text transition-colors" onClick={startProjectChat}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              New Chat
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="pd-body flex flex-1 overflow-hidden max-md:flex-col">
          {/* Sessions */}
          <div className="pd-sessions w-[220px] min-w-[220px] border-r border-border flex flex-col overflow-hidden max-md:w-full max-md:min-w-auto max-md:max-h-[160px] max-md:border-r-0 max-md:border-b max-md:border-border max-sm:hidden">
            <div className="pd-sessions-header flex items-center justify-between px-3.5 pb-2 pt-3 border-b border-border flex-shrink-0">
              <span className="text-[12px] font-semibold text-text3 uppercase tracking-[0.06em]">Sessions</span>
              <button className="w-6 h-6 rounded-[6px] flex items-center justify-center text-text3 hover:bg-bg-3 hover:text-text transition-colors" onClick={startProjectChat} title="New session">
                <IconPlus />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-1.5">
              {projectSessions.length === 0 && (
                <div className="text-[12px] text-text3 text-center py-6">No sessions yet</div>
              )}
              {projectSessions.map((s) => (
                <div
                  key={s.id}
                  className={`pd-session-item px-2.5 py-2 rounded-[8px] cursor-pointer transition-colors mb-0.5 ${
                    activeSession === s.id ? 'bg-bg-4' : 'hover:bg-bg-3'
                  }`}
                  onClick={() => setActiveSession(s.id)}
                >
                  <div className="text-[13px] font-medium mb-0.5 overflow-hidden whitespace-nowrap text-ellipsis">{s.title}</div>
                  <div className="text-[11px] text-text3">{formatDate(s.createdAt)}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Chat */}
          <div className="pd-chat flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-0" id="pd-messages">
              {projectMessages.length === 0 && !projectStreaming && (
                <div className="flex-1 flex items-center justify-center text-text3 text-[13px]">
                  Start a conversation in this project
                </div>
              )}
              {projectMessages.map((msg, i) => (
                <div
                  key={msg.id || i}
                  className={`flex ${msg.role === 'user' ? 'justify-end py-1.5' : 'flex-col items-stretch py-1.5'}`}
                >
                  {msg.role === 'user' ? (
                    <div className="px-4 py-2.5 max-w-[72%] text-text text-[14px] leading-relaxed" style={{
                      background: 'var(--bg3)',
                      borderRadius: '18px 18px 4px 18px',
                    }}>
                      {msg.content}
                    </div>
                  ) : (
                    <div className="flex gap-3 max-sm:px-2">
                      <div className="w-7 h-7 rounded-[7px] bg-accent flex items-center justify-center font-extrabold text-[11px] text-white flex-shrink-0 mt-[1px]">R</div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[12px] font-semibold text-text3 mb-1">Retrai</div>
                        <div className="text-[14px] leading-relaxed text-text whitespace-pre-wrap">{msg.content}</div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
              {/* Streaming message */}
              {projectIsStreaming && projectStreaming && (
                <div className="flex flex-col items-stretch py-1.5">
                  <div className="flex gap-3 max-sm:px-2">
                    <div className="w-7 h-7 rounded-[7px] bg-accent flex items-center justify-center font-extrabold text-[11px] text-white flex-shrink-0 mt-[1px]">R</div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[12px] font-semibold text-text3 mb-1 flex items-center gap-2">
                        Retrai
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 bg-accent-bg text-accent rounded-[4px] font-semibold">
                          <span className="w-1 h-1 rounded-full bg-accent inline-block animate-blink" />
                          <span className="w-1 h-1 rounded-full bg-accent inline-block animate-blink" style={{ animationDelay: '0.2s' }} />
                          <span className="w-1 h-1 rounded-full bg-accent inline-block animate-blink" style={{ animationDelay: '0.4s' }} />
                        </span>
                      </div>
                      <div className="text-[14px] leading-relaxed text-text whitespace-pre-wrap">{projectStreaming}</div>
                    </div>
                  </div>
                </div>
              )}
              <div ref={projectMsgEndRef} />
            </div>

            {/* Input */}
            <div className="px-4 py-3 bg-bg flex-shrink-0 border-t border-border">
              <div className="input-box bg-bg-2 border border-border2 rounded-[16px] overflow-hidden">
                <div className="flex items-center gap-2 pl-3.5 pr-2.5 py-2">
                  <button className="input-tool flex items-center gap-1.5 px-2 py-1 rounded-[8px] text-text3 text-[12px] border border-border hover:bg-bg-3 hover:text-text2 transition-colors flex-shrink-0" onClick={() => document.getElementById('pd-file-attach')?.click()}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="m18.375 12.739-7.693 7.693a4.5 4.5 0 0 1-6.364-6.364l10.94-10.94A3 3 0 1 1 19.5 7.372L8.552 18.32m.009-.01-.01.01m5.699-9.941-7.81 7.81a1.5 1.5 0 0 0 2.112 2.13" />
                    </svg>
                  </button>
                  <input type="file" id="pd-file-attach" multiple className="hidden" />
                  <textarea
                    rows={1}
                    placeholder="Message in this project… (files auto-sent to AI)"
                    className="flex-1 resize-none bg-transparent text-[14px] text-text leading-relaxed max-h-[160px] overflow-y-auto"
                    value={projectInput}
                    onChange={(e) => setProjectInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendProjectMessage();
                      }
                    }}
                  />
                  {projectIsStreaming ? (
                    <button
                      className="w-[34px] h-[34px] rounded-[10px] bg-danger flex items-center justify-center hover:bg-[#dc2626] active:scale-[0.94] flex-shrink-0 transition-all"
                      onClick={stopProjectStream}
                      title="Stop generating"
                    >
                      <IconStop />
                    </button>
                  ) : (
                    <button
                      className="w-[34px] h-[34px] rounded-[10px] bg-accent flex items-center justify-center hover:bg-accent2 active:scale-[0.94] flex-shrink-0 transition-all"
                      onClick={sendProjectMessage}
                    >
                      <IconSend />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Files/Skills/Memory/Instructions panel */}
          <div className="pd-files w-[260px] min-w-[260px] border-l border-border flex flex-col overflow-hidden max-md:hidden">
            <div className="flex border-b border-border">
              {(['instructions', 'files', 'skills', 'mem', 'knowledge'] as const).map((tab) => (
                <button
                  key={tab}
                  className={`flex-1 py-2.5 text-[12px] font-semibold transition-colors border-b-2 bg-transparent ${
                    activeTab === tab
                      ? 'text-accent border-accent'
                      : 'text-text3 border-transparent'
                  }`}
                  onClick={() => setActiveTab(tab)}
                >
                  {tab === 'instructions' ? 'Instructions' : tab === 'files' ? 'Files' : tab === 'skills' ? 'Skills' : tab === 'mem' ? 'Memory' : 'Knowledge'}
                </button>
              ))}
            </div>

            {/* Files Panel */}
            {activeTab === 'files' && (
              <div className="flex flex-col overflow-hidden flex-1">
                <div className="pd-panel-header flex items-center justify-between px-3.5 pb-2 pt-3 border-b border-border flex-shrink-0">
                  <span className="text-[12px] font-semibold text-text3 uppercase tracking-[0.06em]">Project Files</span>
                  <button className="w-6 h-6 rounded-[6px] flex items-center justify-center text-text3 hover:bg-bg-3 hover:text-text transition-colors" onClick={() => document.getElementById('pd-file-input')?.click()} title="Upload file">
                    <IconPlus />
                  </button>
                </div>
                <input type="file" id="pd-file-input" multiple className="hidden" accept="*" />
                <div className="flex-1 overflow-y-auto p-2">
                  {projectFiles.length === 0 ? (
                    <div className="pd-empty-panel text-center py-6 text-text3 text-[12px]">
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.2} className="mx-auto mb-2" style={{ color: 'var(--bg4)' }}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                      </svg>
                      <p className="mb-0.5">No files yet</p>
                      <span>Upload ZIP, PY, HTML, PDF…</span>
                    </div>
                  ) : (
                    projectFiles.map((f, i) => (
                      <div key={i} className="pd-file-item flex items-center gap-2 px-2 py-1.5 rounded-[8px] cursor-pointer hover:bg-bg-3 transition-colors">
                        <div className="w-7 h-7 rounded-[6px] bg-bg-4 flex items-center justify-center flex-shrink-0">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} style={{ color: 'var(--text3)' }}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12" />
                          </svg>
                        </div>
                        <span className="flex-1 text-[12px] font-medium overflow-hidden whitespace-nowrap text-ellipsis">{f.name}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Skills Panel */}
            {activeTab === 'skills' && (
              <div className="flex flex-col overflow-hidden flex-1">
                <div className="pd-panel-header px-3.5 pb-2 pt-3 border-b border-border flex-shrink-0">
                  <span className="text-[12px] font-semibold text-text3 uppercase tracking-[0.06em]">Skills</span>
                </div>
                <div className="flex-1 overflow-y-auto p-2">
                  <div className="text-[11px] text-text3 px-2 pb-2 leading-relaxed">
                    Toggle skills to enable or disable them for this project.
                  </div>
                  {projectSkills.map((skill) => (
                    <div
                      key={skill.id}
                      className="skill-item flex items-center gap-2 px-2.5 py-2 rounded-[8px] cursor-pointer hover:bg-bg-3 transition-colors mb-1"
                      onClick={() => toggleSkill(skill.id)}
                    >
                      <div className="flex-1">
                        <div className="text-[12px] font-semibold mb-0.5">{skill.name}</div>
                        <div className="text-[11px] text-text3 leading-relaxed">{skill.description}</div>
                      </div>
                      <div className={`toggle ${skill.enabled ? 'on' : ''}`} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Memory Panel */}
            {activeTab === 'mem' && (
              <div className="flex flex-col overflow-hidden flex-1">
                <div className="pd-panel-header flex items-center justify-between px-3.5 pb-2 pt-3 border-b border-border flex-shrink-0">
                  <span className="text-[12px] font-semibold text-text3 uppercase tracking-[0.06em]">Memory</span>
                  <button className="w-6 h-6 rounded-[6px] flex items-center justify-center text-text3 hover:bg-bg-3 hover:text-text transition-colors" onClick={addProjectMemory} title="Add memory note">
                    <IconPlus />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-2">
                  <div className="text-[11px] text-text3 px-2 pb-2 leading-relaxed">
                    Retrai uses these notes as context in project conversations.
                  </div>
                  {projectMemories.length === 0 && (
                    <div className="text-[12px] text-text3 text-center py-4">No memory notes yet</div>
                  )}
                  {projectMemories.map((mem) => (
                    <div key={mem.id} className="px-2.5 py-2 text-[12px] text-text2 border-l-2 border-accent mb-2">
                      {mem.content}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Knowledge Base Panel */}
            {activeTab === 'knowledge' && (
              <div className="flex flex-col overflow-hidden flex-1">
                <div className="pd-panel-header flex items-center justify-between px-3.5 pb-2 pt-3 border-b border-border flex-shrink-0">
                  <span className="text-[12px] font-semibold text-text3 uppercase tracking-[0.06em]">Knowledge Base</span>
                  <label className="w-6 h-6 rounded-[6px] flex items-center justify-center text-text3 hover:bg-bg-3 hover:text-text transition-colors cursor-pointer" title="Upload document">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                    </svg>
                    <input
                      type="file"
                      accept=".pdf,.docx,.doc,.txt,.md,.json,.csv,.xml,.html,.yaml,.yml"
                      multiple
                      className="hidden"
                      onChange={(e) => handleKnowledgeUpload(e.target.files)}
                      disabled={uploadingKnowledge}
                    />
                  </label>
                </div>
                <div className="px-3 pt-2 pb-1 border-b border-border flex-shrink-0">
                  <div className="relative">
                    <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text3" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                    </svg>
                    <input
                      className="w-full bg-bg-3 border border-border rounded-[6px] pl-8 pr-2.5 py-1.5 text-[12px] text-text placeholder-text3/50 outline-none focus:border-border2 transition-colors"
                      placeholder="Search documents..."
                      value={knowledgeSearch}
                      onChange={(e) => setKnowledgeSearch(e.target.value)}
                    />
                    {knowledgeSearch && (
                      <button className="absolute right-2 top-1/2 -translate-y-1/2 text-text3 hover:text-text" onClick={() => setKnowledgeSearch('')}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-2">
                  {uploadingKnowledge && (
                    <div className="flex items-center justify-center py-3">
                      <div className="flex items-center gap-1.5 text-[11px] text-accent">
                        <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" />
                        <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.2s' }} />
                        <span className="w-1.5 h-1.5 rounded-full bg-accent animate-blink" style={{ animationDelay: '0.4s' }} />
                        <span>Uploading & extracting...</span>
                      </div>
                    </div>
                  )}
                  {!uploadingKnowledge && filteredKnowledgeDocs.length === 0 && (
                    <div className="text-center py-6 text-text3 text-[12px]">
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.2} className="mx-auto mb-2" style={{ color: 'var(--bg4)' }}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25" />
                      </svg>
                      <p className="mb-0.5">{knowledgeSearch ? 'No matching documents' : 'No knowledge documents yet'}</p>
                      <span className="text-[11px]">Upload PDF, Word, or text files for the AI to reference</span>
                    </div>
                  )}
                  {filteredKnowledgeDocs.map((doc) => (
                    <div key={doc.id} className="group flex items-start gap-2 px-2.5 py-2 rounded-[8px] hover:bg-bg-3 transition-colors mb-1">
                      <div className="w-7 h-7 rounded-[6px] bg-accent-bg flex items-center justify-center flex-shrink-0">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} style={{ color: 'var(--accent)' }}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[12px] font-medium truncate">{doc.filename}</div>
                        <div className="text-[10px] text-text3 mt-0.5 flex items-center gap-2">
                          <span className="uppercase">.{doc.fileType}</span>
                          <span>{(doc.fileSize / 1024).toFixed(1)} KB</span>
                        </div>
                        {doc.summary && (
                          <div className="text-[10px] text-text3/70 mt-1 leading-relaxed line-clamp-2">
                            {doc.summary}
                          </div>
                        )}
                      </div>
                      <button
                        className="flex-shrink-0 p-1 rounded-[4px] text-text3 opacity-0 group-hover:opacity-100 hover:bg-[rgba(239,68,68,0.1)] hover:text-[#f87171] transition-all"
                        onClick={() => handleDeleteKnowledgeDocument(doc.id)}
                        title="Remove from knowledge base"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Instructions Panel */}
            {activeTab === 'instructions' && (
              <div className="flex flex-col overflow-hidden flex-1">
                <div className="pd-panel-header px-3.5 pb-2 pt-3 border-b border-border flex-shrink-0">
                  <span className="text-[12px] font-semibold text-text3 uppercase tracking-[0.06em]">Instructions</span>
                </div>
                <div className="flex-1 overflow-y-auto p-3">
                  <div className="text-[11px] text-text3 mb-3 leading-relaxed">
                    Custom instructions tell the AI how to behave in this project's conversations.
                  </div>
                  <textarea
                    className="w-full min-h-[140px] resize-y bg-bg-3 border border-border rounded-[8px] px-3 py-2.5 text-[13px] text-text leading-relaxed outline-none transition-colors focus:border-accent mb-3"
                    placeholder="e.g. Always respond in Spanish. Use a professional tone. Prefer TypeScript over JavaScript."
                    value={instructionsText}
                    onChange={(e) => {
                      setInstructionsText(e.target.value);
                      setEditingInstructions(true);
                    }}
                  />
                  {editingInstructions && (
                    <div className="flex gap-2">
                      <button
                        className="flex-1 px-3 py-1.5 rounded-[8px] text-white text-[13px] font-semibold bg-accent hover:bg-accent2 transition-colors"
                        onClick={handleSaveInstructions}
                      >
                        Save Instructions
                      </button>
                      <button
                        className="px-3 py-1.5 rounded-[8px] text-text2 text-[13px] font-medium border border-border bg-bg-3 hover:bg-bg-4 hover:text-text transition-colors"
                        onClick={() => {
                          setInstructionsText(selectedProject?.instructions || '');
                          setEditingInstructions(false);
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  {!editingInstructions && !instructionsText && (
                    <div className="text-center py-6 text-text3 text-[12px]">
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.2} className="mx-auto mb-2" style={{ color: 'var(--bg4)' }}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 0 0 1.5-.189m-1.5.189a6.01 6.01 0 0 1-1.5-.189m3.75 7.478a12.06 12.06 0 0 1-4.5 0m3.75 2.383a14.406 14.406 0 0 1-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 1 0-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
                      </svg>
                      <p className="mb-0.5">No instructions set</p>
                      <span>Add custom instructions for this project</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Projects list view
  return (
    <div className="view active flex-1 overflow-hidden" id="projects-view">
      <div className="p-8 overflow-y-auto flex-1">
        <div className="view-header flex items-center justify-between mb-6">
          <div className="view-title text-[22px] font-bold tracking-tight">Projects</div>
          <div className="view-actions flex gap-2">
            <button className="btn-primary flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] text-white font-semibold text-[13px] bg-accent hover:bg-accent2 transition-colors" onClick={() => setShowNewModal(true)}>
              <IconPlus />
              New project
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="search-bar flex items-center gap-2 px-3 py-2 mb-5 rounded-[8px] border border-border bg-bg-2 transition-colors focus-within:border-border2">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="text-text3 flex-shrink-0">
            <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
          </svg>
          <input
            placeholder="Search projects…"
            className="flex-1 text-[13px] text-text bg-transparent"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Grid */}
        <div className="projects-grid grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3.5">
          {filteredProjects.length === 0 && (
            <div className="project-empty col-span-full text-center py-12 text-text3">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.2} className="mx-auto mb-3" style={{ color: 'var(--bg4)' }}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
              </svg>
              <p className="text-[14px] mb-1 text-text2">No projects yet</p>
              <span className="text-[12px]">Create your first project to organize your work</span>
            </div>
          )}
          {filteredProjects.map((project) => (
            <div
              key={project.id}
              className="group/card project-card bg-bg-2 border border-border rounded-[12px] p-4.5 cursor-pointer hover:bg-bg-3 hover:border-border2 hover:-translate-y-0.5 transition-all"
              onClick={() => {
                setMenuOpenId(null);
                handleSelectProject(project);
              }}
            >
              <div className="project-card-header flex items-start justify-between mb-2.5">
                <div className="w-9 h-9 rounded-[9px] bg-accent-bg flex items-center justify-center">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} style={{ color: 'var(--accent)' }}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
                  </svg>
                </div>
                {/* 3-dot menu */}
                <div className="relative" ref={menuRef}>
                  <button
                    className="w-7 h-7 rounded-[7px] flex items-center justify-center text-text3 hover:bg-bg-4 hover:text-text transition-colors opacity-0 group-hover/card:opacity-100"
                    onClick={(e) => { e.stopPropagation(); setMenuOpenId(menuOpenId === project.id ? null : project.id); }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                      <circle cx="12" cy="5" r="2" />
                      <circle cx="12" cy="12" r="2" />
                      <circle cx="12" cy="19" r="2" />
                    </svg>
                  </button>
                  {menuOpenId === project.id && (
                    <div className="absolute right-0 top-8 z-50 w-40 bg-bg-2 border border-border rounded-[10px] shadow-xl py-1 overflow-hidden">
                      <button
                        className="w-full flex items-center gap-2 px-3 py-2 text-[13px] text-text hover:bg-bg-3 transition-colors"
                        onClick={(e) => { e.stopPropagation(); handleRename(project.id, project.name); }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10" />
                        </svg>
                        Rename
                      </button>
                      <button
                        className="w-full flex items-center gap-2 px-3 py-2 text-[13px] text-danger hover:bg-bg-3 transition-colors"
                        onClick={(e) => { e.stopPropagation(); handleDeleteProject(project.id); }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                        </svg>
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
              {/* Inline rename input */}
              {renamingProject === project.id ? (
                <div className="mb-2" onClick={(e) => e.stopPropagation()}>
                  <input
                    className="w-full text-[14px] font-semibold bg-bg-3 border border-border2 rounded-[6px] px-2 py-1 text-text outline-none"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRenameSave(project.id);
                      if (e.key === 'Escape') setRenamingProject(null);
                    }}
                    autoFocus
                  />
                </div>
              ) : (
                <div className="project-card-name text-[14px] font-semibold text-text mb-1">{project.name}</div>
              )}
              <div className="project-card-desc text-[12px] text-text3 leading-relaxed mb-3 line-clamp-2">{project.description}</div>
              <div className="project-card-footer flex items-center justify-between text-[11px] text-text3">
                <span className="flex items-center gap-1">
                  {project.sessionCount || 0} chats · {project.fileCount || 0} files
                </span>
                <span>{formatDate(project.updatedAt)}</span>
              </div>
            </div>
          ))}
        </div>

        {/* New Project Modal */}
        {showNewModal && (
          <div className="modal-overlay open" onClick={(e) => { if (e.target === e.currentTarget) setShowNewModal(false); }}>
            <div className="modal">
              <div className="modal-title">New Project</div>
              <div className="modal-subtitle">Organize your chats, files, and skills in one place.</div>
              <div className="modal-field">
                <label className="modal-label">Project Name</label>
                <input className="modal-input" placeholder="e.g. Research Assistant" value={newName} onChange={(e) => setNewName(e.target.value)} />
              </div>
              <div className="modal-field">
                <label className="modal-label">Description</label>
                <textarea className="modal-input modal-textarea" placeholder="What is this project about?" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
              </div>
              <div className="modal-actions">
                <button className="btn-secondary px-3.5 py-1.5 rounded-[8px] text-text2 font-medium text-[13px] border border-border bg-bg-3 hover:bg-bg-4 hover:text-text transition-colors" onClick={() => setShowNewModal(false)}>Cancel</button>
                <button className="btn-primary flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] text-white font-semibold text-[13px] bg-accent hover:bg-accent2 transition-colors" onClick={handleCreateProject}>
                  <IconPlus />
                  Create Project
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
