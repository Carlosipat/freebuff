/**
 * LivePreviewRenderer.tsx — Universal Live Preview Renderer
 *
 * Delegates ALL file type rendering through the centralized previewEngine,
 * wrapping the result in a sandboxed iframe for consistent styling,
 * error handling, and advanced features (collapsible JSON trees,
 * sortable CSV tables, masked ENV values, 3D viewers, Mermaid diagrams,
 * Chart.js charts, syntax-highlighted code, and more).
 *
 * If the preview engine returns an error or the content is unavailable,
 * a fallback UI is displayed with the file type info.
 */

import { useMemo } from 'react';
import type { Artifact } from '@/types';
import { generatePreview, errorHTML } from '@/services/previewEngine';

interface LivePreviewProps {
  artifact: Artifact;
  /** Optional min height for the preview iframe */
  minHeight?: string;
}

/**
 * Renders an artifact using the universal preview engine.
 * All rendering goes through generatePreview() for consistency.
 */
export function LivePreview({ artifact, minHeight = '300px' }: LivePreviewProps) {

  const previewHtml = useMemo(() => {
    try {
      if (!artifact.code && !artifact.fsPath) {
        return errorHTML('No content available to preview.');
      }
      return generatePreview(
        artifact.code || '',
        artifact.filename || 'file.txt',
        artifact.language || artifact.type || '',
      );
    } catch (err: any) {
      return errorHTML(err?.message || 'Preview generation failed');
    }
  }, [artifact.code, artifact.filename, artifact.language, artifact.type]);

  const ext = artifact.filename?.split('.').pop()?.toLowerCase() || '';
  const isImage = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'ico', 'svg'].includes(ext);
  const isMedia = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'mp4', 'webm', 'ogv', 'avi', 'mov'].includes(ext);

  // Image and media files need a data URL or file path, not rendered HTML
  if ((isImage || isMedia) && artifact.fsPath) {
    return (
      <div className="flex items-center justify-center h-full bg-[#1a1a1a]">
        {isImage ? (
          <img
            src={artifact.fsPath}
            alt={artifact.filename || 'Preview'}
            className="max-w-full max-h-full object-contain p-4"
          />
        ) : (
          <div className="flex items-center justify-center p-6 w-full max-w-lg">
            {ext === 'mp3' || ext === 'wav' || ext === 'ogg' ? (
              <audio controls src={artifact.fsPath} className="w-full" />
            ) : (
              <video controls src={artifact.fsPath} className="max-w-full max-h-[70vh]" />
            )}
          </div>
        )}
      </div>
    );
  }

  // Fallback for images/media without fsPath
  if (isImage && artifact.code && artifact.code.startsWith('data:')) {
    return (
      <div className="flex items-center justify-center h-full bg-[#1a1a1a]">
        <img
          src={artifact.code}
          alt={artifact.filename || 'Preview'}
          className="max-w-full max-h-full object-contain p-4"
        />
      </div>
    );
  }

  // If the content is just raw inline data for media, show a placeholder
  if (isMedia && !artifact.fsPath) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-text3 p-6 bg-[#1a1a1a]">
        <div className="text-2xl">{ext === 'mp3' || ext === 'wav' || ext === 'ogg' ? '🎵' : '🎬'}</div>
        <p className="text-sm font-medium text-text2">{ext.toUpperCase()} File</p>
        <p className="text-xs text-text3 text-center max-w-xs">
          Media file content is stored on Puter FS. Open the file using the download or file system tools.
        </p>
      </div>
    );
  }

  return (
    <iframe
      srcDoc={previewHtml}
      className="w-full h-full border-0 bg-[#1a1a1a]"
      style={{ minHeight }}
      title={`Preview: ${artifact.filename || 'file'}`}
      sandbox="allow-scripts"
    />
  );
}
