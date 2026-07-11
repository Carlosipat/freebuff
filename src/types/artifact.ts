/** Supported artifact types for the viewer panel */
export type ArtifactType =
  | 'html'
  | 'react'
  | 'markdown'
  | 'svg'
  | 'code'
  | 'json'
  | 'csv'
  | 'diff'
  | 'image'
  | 'file';

// ─── Diff Format Types (Claude Code-style) ───

/** A single line in a diff hunk */
export interface DiffLine {
  type: 'added' | 'removed' | 'context';
  content: string;
}

/** A hunk (group of consecutive changed lines) within a diff */
export interface DiffHunk {
  lines: DiffLine[];
}

/** A complete diff artifact parsed from an AI response */
export interface DiffArtifact {
  type: 'diff';
  filePath: string;
  hunks: DiffHunk[];
}

/** An artifact extracted from an AI response, ready for rendering */
export interface Artifact {
  id: string;
  type: ArtifactType;
  title: string;
  content: string;
  language?: string;
  createdAt: number;
  conversationId: string;
  messageId: string;
}

/** View mode for the artifact panel */
export type ArtifactViewMode = 'preview' | 'code';

/** A detected artifact candidate before saving */
export interface DetectedArtifact {
  type: ArtifactType;
  title: string;
  content: string;
  language?: string;
}
