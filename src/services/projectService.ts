/**
 * projectService.ts — Project persistence via Puter KV & FS
 *
 * Manages project CRUD operations, project-scoped sessions, and file storage.
 */

import { kvGet, kvSet, kvDel, fsWriteUserFile, fsListUserDirectory } from './storageService';
import { Keys } from './keys';
import { getUid } from './authService';
import type { Project, ProjectSession, ProjectFile } from '@/types';
import { generateId } from '@/utils/helpers';

function uid(): string {
  return getUid() || 'guest';
}

// ─── Project CRUD ───

/** Fetch all projects from KV index */
export async function loadProjects(): Promise<Project[]> {
  try {
    const key = 'retrai:projects:index:' + uid();
    const projects = await kvGet(key);
    return Array.isArray(projects) ? projects : [];
  } catch {
    return [];
  }
}

/** Save a project to the KV index (inserts or updates) */
export async function saveProject(project: Project): Promise<void> {
  const key = 'retrai:projects:index:' + uid();
  const projects = await loadProjects();
  const idx = projects.findIndex((p) => p.id === project.id);
  if (idx >= 0) {
    projects[idx] = project;
  } else {
    projects.unshift(project);
  }
  await kvSet(key, projects);
}

/** Create a new project and save to KV index */
export async function createProject(name: string, description: string): Promise<Project> {
  const project: Project = {
    id: generateId(),
    name: name.trim(),
    description: description.trim(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    sessionCount: 0,
    fileCount: 0,
  };
  await saveProject(project);
  return project;
}

/** Fetch a single project by ID */
export async function getProject(projectId: string): Promise<Project | null> {
  const projects = await loadProjects();
  return projects.find((p) => p.id === projectId) || null;
}

/** Update one or more fields on an existing project */
export async function updateProject(
  projectId: string,
  updates: Partial<Pick<Project, 'name' | 'description' | 'instructions' | 'skills'>>,
): Promise<Project> {
  const projects = await loadProjects();
  const idx = projects.findIndex((p) => p.id === projectId);
  if (idx < 0) throw new Error('Project not found: ' + projectId);

  projects[idx] = {
    ...projects[idx],
    ...updates,
    updatedAt: Date.now(),
  };
  await kvSet('retrai:projects:index:' + uid(), projects);
  return projects[idx];
}

/** Delete a project from KV index and remove all associated sessions */
export async function deleteProject(projectId: string): Promise<void> {
  // Remove from project index
  const key = 'retrai:projects:index:' + uid();
  const projects = await loadProjects();
  const filtered = projects.filter((p) => p.id !== projectId);
  await kvSet(key, filtered);

  // Remove associated sessions index
  try {
    await kvDel(Keys.projectSessions(projectId));
  } catch {
    /* ignore if no sessions exist */
  }
}

// ─── Project Sessions ───

/** Associate a session with a project */
export async function addSessionToProject(projectId: string, sessionId: string, title?: string): Promise<void> {
  const sessionsKey = Keys.projectSessions(projectId);
  let sessions: ProjectSession[] = [];
  try {
    const stored = await kvGet(sessionsKey);
    if (Array.isArray(stored)) sessions = stored;
  } catch {
    sessions = [];
  }

  sessions.push({
    id: sessionId,
    projectId,
    title: title || 'New conversation',
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  await kvSet(sessionsKey, sessions);

  // Update project session count
  const project = await getProject(projectId);
  if (project) {
    project.sessionCount = sessions.length;
    project.updatedAt = Date.now();
    await saveProject(project);
  }
}

/** Load all sessions associated with a project */
export async function loadProjectSessions(projectId: string): Promise<ProjectSession[]> {
  try {
    const stored = await kvGet(Keys.projectSessions(projectId));
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

/** Remove a session from a project */
export async function removeSessionFromProject(projectId: string, sessionId: string): Promise<void> {
  const sessionsKey = Keys.projectSessions(projectId);
  const sessions = await loadProjectSessions(projectId);
  const filtered = sessions.filter((s) => s.id !== sessionId);
  await kvSet(sessionsKey, filtered);
}

// ─── Project Files ───

/** Upload a file to the project's FS folder */
export async function addFileToProject(
  projectId: string,
  file: { name: string; content: string | Blob | ArrayBuffer },
): Promise<ProjectFile> {
  const filePath = `projects/${projectId}/${file.name}`;

  // Write file content via user-scoped path (fsWriteUserFile auto-creates parent dir)
  await fsWriteUserFile(uid(), filePath, file.content);

  const projectFile: ProjectFile = {
    name: file.name,
    path: filePath,
    size: typeof file.content === 'string' ? file.content.length : 0,
    type: typeof file.content === 'string' ? 'text/plain' : 'application/octet-stream',
    uploadedAt: Date.now(),
  };

  // Update project file count
  const project = await getProject(projectId);
  if (project) {
    project.fileCount = (project.fileCount || 0) + 1;
    project.updatedAt = Date.now();
    await saveProject(project);
  }

  return projectFile;
}

/** List all files in a project's FS folder */
export async function getProjectFiles(projectId: string): Promise<ProjectFile[]> {
  try {
    const projectDir = `projects/${projectId}`;
    const entries = await fsListUserDirectory(uid(), projectDir);
    const files: ProjectFile[] = [];

    for (const entry of entries) {
      if (entry.isDirectory) continue;
      files.push({
        name: entry.name || entry.path?.split('/').pop() || 'unknown',
        path: entry.path || entry.name,
        size: entry.size || entry.length || 0,
        type: entry.type || entry.mime || 'application/octet-stream',
        uploadedAt: entry.modifiedAt || entry.createdAt || Date.now(),
      });
    }

    return files;
  } catch {
    return [];
  }
}

// ─── Legacy / Backward Compat ───

/** @deprecated Use addSessionToProject instead */
export async function addSessionsToProject(projectId: string, sessionIds: string[]): Promise<void> {
  for (const sid of sessionIds) {
    await addSessionToProject(projectId, sid);
  }
}
