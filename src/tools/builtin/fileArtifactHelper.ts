/**
 * builtin/fileArtifactHelper.ts — File Artifact Saving Utility
 *
 * Shared helper for all file generation tools to save generated files
 * as artifacts in the persistent artifact index and dispatch the
 * artifact panel event for immediate display.
 *
 * Follows the same pattern as imageGenTool.ts.
 */

import { saveArtifact } from '@/services/artifactService';
import { getUid } from '@/services/authService';

/** Convert a Blob to a base64 data URL string */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to convert blob to base64'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Save a generated file as an artifact (both in the persistent artifact index
 * and by dispatching the artifact panel event for display).
 *
 * @param blob - The generated file blob
 * @param filename - The filename (e.g., "report.pdf")
 * @param language - Artifact language/type label (e.g., "pdf", "xlsx", "csv", "docx", "pptx", "zip")
 * @param sessionId - The current chat session ID
 * @returns The base64 data URL of the file (for potential further use)
 */
export async function saveGeneratedFileAsArtifact(
  blob: Blob,
  filename: string,
  language: string,
  sessionId: string,
): Promise<string | null> {
  try {
    const base64 = await blobToBase64(blob);

    const artifactPayload = {
      id: 'file-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      filename,
      language,
      code: base64,
      createdAt: Date.now(),
      type: 'file' as const,
    };

    // Dispatch event to show in artifact panel
    window.dispatchEvent(
      new CustomEvent('retrai-show-artifact-panel', {
        detail: {
          artifact: artifactPayload,
          sessionId,
        },
      }),
    );

    // Save to persistent artifact index
    const uid = getUid();
    if (uid) {
      saveArtifact(
        {
          language,
          code: base64,
          filename,
          sessionId,
        },
        uid,
      ).catch((err: unknown) => {
        console.warn(`[FileArtifactHelper] Failed to save artifact for ${filename}:`, err);
      });
    }

    return base64;
  } catch (err) {
    console.warn('[FileArtifactHelper] Failed to save artifact:', err);
    return null;
  }
}
