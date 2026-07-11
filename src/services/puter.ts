/**
 * puter.ts — Puter SDK initialization & app-scoped file access
 *
 * Provides initialization and helpers for saving/reading files through
 * Puter's app-scoped cloud storage. All files go under a RetraiUploads/
 * root in the app's own Puter storage space — no permission dialogs,
 * no user-visible shared folder prompts.
 *
 * puter.fs.write() / puter.fs.read() work without any permission prompts
 * because they write to the app's own scoped storage on the user's Puter
 * account, not the user's shared Documents/Pictures folders.
 */

// Puter SDK is loaded via script tag in index.html, available as a global
declare const puter: any;

let _ready = false;
let _readyPromise: Promise<void> | null = null;

// ─── App-Scoped Storage Root ───

/**
 * Root path under which all app file operations are scoped.
 * No permission prompts needed — puter.fs operations against
 * app-relative paths use the app's own storage space.
 */
export const APP_STORAGE_ROOT = 'RetraiUploads';

export async function initPuter(): Promise<void> {
  if (_ready) return;
  if (_readyPromise) return _readyPromise;

  _readyPromise = new Promise<void>((resolve, reject) => {
    // If puter is already loaded
    if (typeof puter !== 'undefined' && puter && puter.ai) {
      _ready = true;
      resolve();
      return;
    }

    let attempts = 0;
    const maxAttempts = 50;
    const check = setInterval(() => {
      attempts++;
      if (typeof puter !== 'undefined' && puter && puter.ai) {
        clearInterval(check);
        _ready = true;
        resolve();
      } else if (attempts >= maxAttempts) {
        clearInterval(check);
        reject(new Error('Puter SDK failed to load within timeout'));
      }
    }, 100);
  });

  return _readyPromise;
}

export function isPuterReady(): boolean {
  return _ready && typeof puter !== 'undefined' && puter !== null;
}

export function getPuter(): any {
  if (!isPuterReady()) throw new Error('Puter is not ready yet');
  return puter;
}

// ─── File Save Helpers (App-Scoped Storage) ───

/**
 * Save an uploaded file to app-scoped Puter storage under RetraiUploads/{sessionId}/.
 * No permission prompts — puter.fs.write against app paths uses the app's own
 * storage space tied to the user's Puter account.
 *
 * @param file      - The File object to save.
 * @param sessionId - Optional chat session ID for scoped storage. If omitted,
 *                    saves to RetraiUploads/ directly.
 * @returns The Puter FS path of the saved file.
 */
export async function saveUploadedFile(file: File, sessionId?: string): Promise<string> {
  const p = getPuter();
  const fileName = `${Date.now()}_${file.name}`;
  const sessionPath = sessionId ? `${APP_STORAGE_ROOT}/${sessionId}` : APP_STORAGE_ROOT;
  await p.fs.mkdir(sessionPath, { createMissingParents: true }).catch(() => {});
  const saved = await p.fs.write(`${sessionPath}/${fileName}`, file);
  return saved.path;
}

/**
 * Save an uploaded blob (e.g. resized/compressed image) to app-scoped Puter
 * storage under RetraiUploads/{sessionId}/. No permission prompts.
 *
 * @param blob      - The blob to save.
 * @param filename  - The original filename (used for safe naming).
 * @param sessionId - Optional chat session ID for scoped storage.
 * @returns The Puter FS path of the saved file.
 */
export async function saveUploadedBlob(blob: Blob, filename: string, sessionId?: string): Promise<string> {
  const p = getPuter();
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fileName = `${Date.now()}_${safeName}`;
  const sessionPath = sessionId ? `${APP_STORAGE_ROOT}/${sessionId}` : APP_STORAGE_ROOT;
  await p.fs.mkdir(sessionPath, { createMissingParents: true }).catch(() => {});
  const saved = await p.fs.write(`${sessionPath}/${fileName}`, blob);
  return saved.path;
}

/**
 * Save a generated image blob to app-scoped storage under RetraiUploads/Generated/Images/.
 * No permission prompts — unlike the old implementation which required
 * Pictures folder access via requestWritePictures().
 *
 * @param blob   - The image blob.
 * @param prompt - Optional prompt used for a human-readable filename prefix.
 * @returns The Puter FS path of the saved image.
 */
export async function saveGeneratedImage(blob: Blob, prompt?: string): Promise<string> {
  const p = getPuter();
  const prefix = prompt
    ? prompt.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 30) + '_'
    : '';
  const fileName = `${Date.now()}_${prefix}generated.png`;
  const subDir = `${APP_STORAGE_ROOT}/Generated/Images`;
  await p.fs.mkdir(subDir, { createMissingParents: true }).catch(() => {});
  const saved = await p.fs.write(`${subDir}/${fileName}`, blob);
  return saved.path;
}

/**
 * Save a generated video blob to app-scoped storage under RetraiUploads/Generated/Videos/.
 *
 * @param blob   - The video blob.
 * @param prompt - Optional prompt used for a human-readable filename prefix.
 * @returns The Puter FS path of the saved video.
 */
export async function saveGeneratedVideo(blob: Blob, prompt?: string): Promise<string> {
  const p = getPuter();
  const prefix = prompt
    ? prompt.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 30) + '_'
    : '';
  const fileName = `${Date.now()}_${prefix}generated.mp4`;
  const subDir = `${APP_STORAGE_ROOT}/Generated/Videos`;
  await p.fs.mkdir(subDir, { createMissingParents: true }).catch(() => {});
  const saved = await p.fs.write(`${subDir}/${fileName}`, blob);
  return saved.path;
}

/**
 * Save a generated document (PDF, DOCX, XLSX, PPTX, etc.) to app-scoped
 * storage under RetraiUploads/Generated/Documents/.
 *
 * @param blob     - The document blob to save.
 * @param filename - The full filename including extension (e.g. "report.pdf").
 * @param prompt   - Optional description used as a filename prefix for readability.
 * @returns The Puter FS path of the saved file.
 */
export async function saveGeneratedDocument(blob: Blob, filename: string, prompt?: string): Promise<string> {
  const p = getPuter();
  const prefix = prompt
    ? prompt.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 30) + '_'
    : '';
  const safeFilename = `${Date.now()}_${prefix}${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const subDir = `${APP_STORAGE_ROOT}/Generated/Documents`;
  await p.fs.mkdir(subDir, { createMissingParents: true }).catch(() => {});
  const saved = await p.fs.write(`${subDir}/${safeFilename}`, blob);
  return saved.path;
}

// ─── AI File Reading ───

/**
 * Read an uploaded file from Puter FS and return it in a format the AI can consume.
 *
 * - Text files  (.txt, .json, .csv, .md, etc.) → returns the plain text string
 * - Image files (.png, .jpg, .gif, .webp)      → returns the raw Blob (puter.ai.chat accepts images directly)
 * - PDF         → throws (needs rasterization first)
 * - Other       → throws as unsupported
 *
 * @param filePath - The Puter FS path of the uploaded file.
 * @param mimeType - The MIME type of the file (e.g. "text/plain", "image/png", "application/pdf").
 * @returns The file content as a string (text) or Blob (image).
 */
export async function readUploadedFileForAI(filePath: string, mimeType: string): Promise<string | Blob> {
  const p = getPuter();
  const blob = await p.fs.read(filePath);

  if (mimeType.startsWith('text/') || mimeType === 'application/json' || mimeType === 'text/csv') {
    return await blob.text();
  }

  if (mimeType.startsWith('image/')) {
    return blob; // puter.ai.chat accepts image Blobs directly
  }

  if (mimeType === 'application/pdf') {
    const pdfjsLib = await import('pdfjs-dist');
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    }
    const arrayBuffer = await blob.arrayBuffer();
    const doc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pageTexts: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map((item: any) => item.str).join(' ');
      pageTexts.push(`--- Page ${i} ---\n${pageText}`);
    }
    let fullText = pageTexts.join('\n\n');
    if (fullText.length > 150000) {
      fullText = fullText.slice(0, 150000) + '\n\n[... TRUNCATED: PDF text exceeded 150,000 character limit]';
    }
    return fullText;
  }

  throw new Error(`Unsupported file type for AI reading: ${mimeType}`);
}

/**
 * A result entry for a single file in a batch read operation.
 */
export interface BatchFileResult {
  filePath: string;
  mimeType: string;
  /** The text content of text-based files. */
  text?: string;
  /** The raw Blob of image files. */
  imageBlob?: Blob;
  /** Error message if the file could not be read. */
  error?: string;
}

/**
 * Read multiple uploaded files from Puter FS in parallel and return their
 * contents in a structured batch result.  Each file is read independently —
 * a failure in one file does not affect the others.
 */
export async function readUploadedFilesForAI(
  files: { filePath: string; mimeType: string }[],
): Promise<BatchFileResult[]> {
  const results = await Promise.allSettled(
    files.map(async ({ filePath, mimeType }) => {
      try {
        const result = await readUploadedFileForAI(filePath, mimeType);
        if (typeof result === 'string') {
          return { filePath, mimeType, text: result } satisfies BatchFileResult;
        }
        return { filePath, mimeType, imageBlob: result } satisfies BatchFileResult;
      } catch (err: any) {
        return {
          filePath,
          mimeType,
          error: err?.message || String(err),
        } satisfies BatchFileResult;
      }
    }),
  );

  return results.map((r) => {
    if (r.status === 'fulfilled') return r.value;
    return {
      filePath: 'unknown',
      mimeType: 'unknown',
      error: r.reason?.message || String(r.reason),
    } satisfies BatchFileResult;
  });
}

/**
 * Build a single combined text prompt from a batch of file results.
 * Text files are inlined; image files are noted by filename.
 */
export function formatBatchFileResults(results: BatchFileResult[]): string {
  const parts: string[] = [];

  for (const r of results) {
    if (r.error) {
      parts.push(`[${r.filePath}]: ERROR — ${r.error}`);
    } else if (r.text !== undefined) {
      const label = r.filePath.split('/').pop() || r.filePath;
      parts.push(`=== ${label} ===`);
      parts.push(r.text);
      parts.push('');
    } else if (r.imageBlob) {
      const label = r.filePath.split('/').pop() || r.filePath;
      parts.push(`[Image: ${label}] — content passed as image blob to the chat API`);
    }
  }

  return parts.join('\n');
}

/**
 * Full upload-and-analyze pipeline:
 *   1. Saves the uploaded file to app-scoped Puter storage
 *   2. Reads it back in an AI-consumable format
 *   3. Feeds the content to puter.ai.chat() alongside the user's prompt
 *
 * @param file       - The File object from the upload.
 * @param userPrompt - The user's question or instruction about the file.
 * @param sessionId  - Optional session ID for scoped storage.
 * @returns An object with the saved Puter FS path and the AI response.
 */
export async function handleFileUploadAndAnalyze(file: File, userPrompt: string, sessionId?: string): Promise<{ savedPath: string; response: any }> {
  const p = getPuter();

  // 1. Save to app-scoped Puter storage
  const savedPath = await saveUploadedFile(file, sessionId);

  // 2. Read it back for the AI
  const content = await readUploadedFileForAI(savedPath, file.type);

  // 3. Feed to AI — text vs image have different call shapes
  let response;
  if (typeof content === 'string') {
    response = await p.ai.chat(`${userPrompt}\n\nFile content:\n${content}`);
  } else {
    response = await p.ai.chat(userPrompt, content); // image blob as second arg
  }

  return { savedPath, response };
}

/**
 * Batch upload-and-analyze pipeline:
 *   1. Saves ALL uploaded files in parallel to app-scoped Puter storage
 *   2. Reads them all back in parallel via readUploadedFilesForAI
 *   3. Combines text content via formatBatchFileResults
 *   4. Feeds everything to puter.ai.chat()
 *
 * @param files      - The File objects from the upload.
 * @param userPrompt - The user's question or instruction about the files.
 * @param sessionId  - Optional session ID for scoped storage.
 * @returns An object with all saved paths and the AI response.
 */
export async function handleBatchFileUploadAndAnalyze(
  files: File[],
  userPrompt: string,
  sessionId?: string,
): Promise<{ savedPaths: string[]; response: any }> {
  const p = getPuter();

  // 1. Save all files in parallel to app-scoped storage
  const savedPaths = await Promise.all(files.map((f) => saveUploadedFile(f, sessionId)));

  // 2. Read them all back in parallel
  const batchInput = files.map((f, i) => ({
    filePath: savedPaths[i],
    mimeType: f.type,
  }));
  const results = await readUploadedFilesForAI(batchInput);

  // 3. Format text content using existing helper, collect image blobs separately
  const combinedText = formatBatchFileResults(results);
  const imageBlobs = results
    .filter((r): r is BatchFileResult & { imageBlob: Blob } => r.imageBlob !== undefined)
    .map((r) => r.imageBlob!);

  // 4. Feed to AI — text + images
  let response;
  if (imageBlobs.length === 0) {
    // Text only
    response = await p.ai.chat(`${userPrompt}\n\nUploaded files:\n${combinedText}`);
  } else if (imageBlobs.length === 1) {
    // Single image: pass as second arg
    response = await p.ai.chat(
      `${userPrompt}\n\nUploaded files:\n${combinedText}`,
      imageBlobs[0],
    );
  } else {
    // Multiple images: pass each as a separate argument after the prompt
    response = await p.ai.chat(
      `${userPrompt}\n\nUploaded files:\n${combinedText}`,
      ...imageBlobs,
    );
  }

  return { savedPaths, response };
}

// ─── ZIP Extraction & Re-packing (for project-zip read/edit flow) ───

/**
 * File extensions that should be extracted as text from ZIP archives.
 * Binary files (images, audio, video, compiled binaries) are skipped.
 */
const ZIP_TEXT_EXTS = new Set([
  'txt', 'md', 'markdown', 'csv', 'json', 'xml', 'yaml', 'yml',
  'html', 'htm', 'css', 'scss', 'less',
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs',
  'py', 'go', 'rs', 'java', 'c', 'cpp', 'h', 'hpp', 'rb', 'php',
  'swift', 'kt', 'scala', 'dart', 'lua', 'r', 'pl', 'sh', 'bash', 'zsh',
  'sql', 'vue', 'svelte', 'astro',
  'log', 'env', 'cfg', 'ini', 'conf', 'config', 'toml',
  'bat', 'ps1', 'cmd', 'gradle', 'makefile', 'dockerfile', 'cmake',
  'zig', 'nim', 'ex', 'exs', 'erl', 'hs', 'clj', 'cljs', 'fs', 'fsx',
  'diff', 'patch', 'svg', 'tex', 'rst', 'asciidoc', 'adoc',
  'yaml', 'yml', 'json', 'xml',
]);

/** Directories to skip when extracting ZIP archives */
const ZIP_SKIP_DIRS = new Set(['node_modules', '.git', '__pycache__', '.venv', 'venv', 'dist', 'build', '.next']);

/** Maximum per-file size (bytes) to extract — larger files are indexed as skipped */
const ZIP_MAX_FILE_SIZE = 500 * 1024; // 500KB

/**
 * Check if an internal path is a zip-slip attack (resolves outside the extraction root).
 */
function isZipSlip(internalPath: string): boolean {
  const normalized = internalPath.replace(/\\/g, '/');
  // Reject paths containing parent-dir traversal
  if (normalized.includes('..')) return true;
  // Reject absolute paths
  if (normalized.startsWith('/')) return true;
  // Reject paths that start with a drive letter (Windows)
  if (/^[a-zA-Z]:[\/\\]/.test(normalized)) return true;
  return false;
}

/**
 * Check if an internal path should be skipped (node_modules, .git, binaries, etc.)
 */
function shouldSkipZipEntry(relPath: string, entry: any): { skip: boolean; reason?: string } {
  const normalized = relPath.replace(/\\/g, '/');
  const parts = normalized.split('/');

  // Skip if any path component is in the skip list
  for (const part of parts) {
    if (ZIP_SKIP_DIRS.has(part)) {
      return { skip: true, reason: `skipped directory: ${part}` };
    }
  }

  // Skip hidden files/dirs (starting with .) except .env and similar configs
  for (const part of parts) {
    if (part.startsWith('.') && part !== '.env' && part !== '.env.example') {
      return { skip: true, reason: `hidden: ${part}` };
    }
  }

  return { skip: false };
}

/**
 * Check if a file is likely binary by inspecting the first few bytes.
 * Reads the first 8192 bytes and checks for null bytes.
 */
async function isBinaryContent(content: ArrayBuffer | string): Promise<boolean> {
  if (typeof content === 'string') {
    // Already string — check for null chars
    return content.slice(0, 8192).includes('\0');
  }
  const view = new Uint8Array(content.slice(0, 8192));
  return view.includes(0);
}

/**
 * Extract a ZIP archive to app-scoped Puter storage under RetraiUploads/{sessionId}/.
 * No permission prompts needed.
 *
 * Pipeline:
 *   1. Reads the ZIP via JSZip
 *   2. For each internal file (with zip-slip guard):
 *      - Skips node_modules/, .git/, binaries, hidden dirs
 *      - Writes to {extractedRoot}/{internalPath}
 *   3. Writes a __file_index.json at the root listing all extracted paths
 *
 * @param file         - The original File object (used with JSZip)
 * @param sessionId    - The current chat session ID (for subdirectory naming)
 * @param zipPuterPath - The saved path of the raw ZIP on Puter FS
 * @returns The extracted root path and the file index
 */
export async function extractZipToPuterFS(
  file: File,
  sessionId: string,
  zipPuterPath: string,
): Promise<{ extractedRoot: string; fileIndex: Array<{ path: string; size: number; type: 'file' | 'dir'; skipped?: boolean }> }> {
  const p = getPuter();

  // Derive the base name from the zip filename (strip .zip)
  const zipBaseName = file.name.replace(/\.zip$/i, '').replace(/[^a-zA-Z0-9._-]/g, '_');
  const extractedRoot = `${APP_STORAGE_ROOT}/${sessionId}/${zipBaseName}_extracted`;

  // Ensure the extracted root exists
  await p.fs.mkdir(extractedRoot, { createMissingParents: true }).catch(() => {});

  // Read the ZIP via JSZip
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(file);

  const fileIndex: Array<{ path: string; size: number; type: 'file' | 'dir'; skipped?: boolean }> = [];

  // Process all entries
  const writePromises: Promise<void>[] = [];

  for (const [relPath, entry] of Object.entries(zip.files)) {
    // Zip-slip guard — reject completely (do not index)
    if (isZipSlip(relPath)) {
      console.warn(`[extractZip] Zip-slip detected and skipped: ${relPath}`);
      continue;
    }

    const targetPath = `${extractedRoot}/${relPath.replace(/\\/g, '/')}`;

    if (entry.dir) {
      // Create directory on Puter FS
      writePromises.push(
        p.fs.mkdir(targetPath, { createMissingParents: true })
          .then(() => {
            fileIndex.push({ path: relPath, size: 0, type: 'dir' });
          })
          .catch(() => {}),
      );
    } else {
      const ext = relPath.split('.').pop()?.toLowerCase() || '';
      const uncompressedSize = (entry as any)._data?.uncompressedSize || 0;

      // Check if this entry should be skipped (dir/pattern, size cap, or binary)
      const skipCheck = shouldSkipZipEntry(relPath, entry);
      const isOversize = uncompressedSize > ZIP_MAX_FILE_SIZE;
      const isBinaryExt = !ZIP_TEXT_EXTS.has(ext);

      if (skipCheck.skip || isOversize || isBinaryExt) {
        // Index with skipped: true so the AI knows the file exists but can't read it
        fileIndex.push({
          path: relPath,
          size: uncompressedSize || 0,
          type: 'file',
          skipped: true,
        });
        continue;
      }

      // Read text content and check if it's actually binary
      writePromises.push(
        (async () => {
          try {
            const content = await entry.async('string');
            const isBin = await isBinaryContent(content);
            if (isBin) {
              // Binary despite text extension — index as skipped
              fileIndex.push({ path: relPath, size: content.length, type: 'file', skipped: true });
              return;
            }
            // Write to Puter FS
            await p.fs.write(targetPath, content);
            fileIndex.push({ path: relPath, size: content.length, type: 'file' });
          } catch {
            // Entry failed to read — index as skipped
            fileIndex.push({ path: relPath, size: 0, type: 'file', skipped: true });
          }
        })(),
      );
    }
  }

  // Wait for all writes to complete
  await Promise.allSettled(writePromises);

  // Write the file index to Puter FS
  const indexPath = `${extractedRoot}/__file_index.json`;
  await p.fs.write(indexPath, JSON.stringify(fileIndex, null, 2));

  return { extractedRoot, fileIndex };
}

/**
 * Rebuild the file index for an extracted folder by walking Puter FS live.
 * Used on retry to get the current state of the extracted folder, not a
 * cached snapshot from upload time.
 *
 * @param extractedRoot - The Puter FS path of the extracted folder
 * @returns A fresh file index array reflecting the current disk state
 */
export async function rebuildFileIndex(
  extractedRoot: string,
): Promise<Array<{ path: string; size: number; type: 'file' | 'dir'; skipped?: boolean }>> {
  const p = getPuter();
  const index: Array<{ path: string; size: number; type: 'file' | 'dir'; skipped?: boolean }> = [];

  async function walkDir(dirPath: string, relativeTo: string): Promise<void> {
    let items: any[];
    try {
      const result = await p.fs.readdir(dirPath);
      items = Array.isArray(result) ? result : (result?.entries || []);
    } catch {
      return;
    }

    for (const item of items) {
      const itemName = item.name || item.filename;
      if (!itemName) continue;
      // Skip the file index itself
      if (itemName === '__file_index.json') continue;

      const isDir = item.is_dir || item.isDirectory || item.isDir;
      const itemPath = `${dirPath}/${itemName}`;
      const relPath = itemPath.startsWith(relativeTo)
        ? itemPath.slice(relativeTo.length).replace(/^\/+/, '')
        : itemName;

      if (isDir) {
        index.push({ path: relPath, size: 0, type: 'dir' });
        await walkDir(itemPath, relativeTo);
      } else {
        const size = item.size ?? 0;
        index.push({ path: relPath, size, type: 'file' });
      }
    }
  }

  await walkDir(extractedRoot, extractedRoot);
  return index;
}

/**
 * Re-pack an extracted folder back into a ZIP archive on Puter FS.
 *
 * Walks the extracted folder (skipping __file_index.json), rebuilds the
 * archive with JSZip, and overwrites the original ZIP file.
 *
 * @param extractedRoot  - The Puter FS path of the extracted folder
 * @param outputZipPath  - The Puter FS path of the ZIP to write/overwrite
 * @returns The path of the updated ZIP file
 */
export async function rezipExtractedFolder(
  extractedRoot: string,
  outputZipPath: string,
): Promise<string> {
  const p = getPuter();
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();

  // Read all files from the extracted folder (recursive via puter.fs.readdir)
  async function walkDir(dirPath: string, relativeTo: string): Promise<void> {
    let items: any[];
    try {
      const result = await p.fs.readdir(dirPath);
      // readdir may return an array directly or { entries }
      items = Array.isArray(result) ? result : (result?.entries || []);
    } catch {
      return;
    }

    for (const item of items) {
      const itemName = item.name || item.filename;
      if (!itemName) continue;
      const isDir = item.is_dir || item.isDirectory || item.isDir;
      const itemPath = `${dirPath}/${itemName}`;
      const relPath = itemPath.startsWith(relativeTo)
        ? itemPath.slice(relativeTo.length).replace(/^\/+/, '')
        : itemName;

      // Skip the file index
      if (relPath === '__file_index.json') continue;

      if (isDir) {
        zip.folder(relPath);
        await walkDir(itemPath, relativeTo);
      } else {
        try {
          const blob = await p.fs.read(itemPath);
          zip.file(relPath, blob);
        } catch {
          // Skip files that can't be read
        }
      }
    }
  }

  await walkDir(extractedRoot, extractedRoot);

  // Generate the zip blob
  const zipBlob = await zip.generateAsync({ type: 'blob' });

  // Overwrite the original ZIP on Puter FS
  const saved = await p.fs.write(outputZipPath, zipBlob);
  return saved.path || outputZipPath;
}

/**
 * Shared helper: build ChatAttachment[] for the AI payload from a list of
 * attachment-like objects. Used by both sendText (from component state) and
 * retryLastMessage (from persisted attachmentRefs in message history).
 *
 * For zip attachments, also populates a zipContext map keyed by zip name →
 * { extractedRoot, zipPuterPath } for the response interceptor.
 */
export async function buildChatAttachments(
  attachments: Array<{
    kind: string;
    name: string;
    size: number;
    file?: File;
    puterPath?: string;
    base64?: string;
    extractedRoot?: string;
    fileIndex?: Array<{ path: string; size: number; type: string; skipped?: boolean }>;
  }>,
  batchByPath: Map<string, BatchFileResult>,
): Promise<{
  chatAttachments: { name: string; type: 'image' | 'text'; content: string }[];
  zipContext: Map<string, { extractedRoot: string; zipPuterPath: string }>;
}> {
  const result: { name: string; type: 'image' | 'text'; content: string }[] = [];
  const zipContext = new Map<string, { extractedRoot: string; zipPuterPath: string }>();

  for (const att of attachments) {
    if (att.kind === 'image') {
      const batchHit = att.puterPath ? batchByPath.get(att.puterPath) : undefined;
      if (batchHit?.imageBlob) {
        const { fileToBase64 } = await import('@/lib/puter.upload');
        const base64 = await fileToBase64(batchHit.imageBlob, att.name);
        result.push({ name: att.name, type: 'image', content: base64 });
      } else if (att.puterPath) {
        result.push({ name: att.name, type: 'image', content: `puter_path::${att.puterPath}` });
      } else if (att.base64) {
        result.push({ name: att.name, type: 'image', content: att.base64 });
      } else if (att.file) {
        try {
          const { fileToBase64 } = await import('@/lib/puter.upload');
          const base64 = await fileToBase64(att.file, att.name);
          result.push({ name: att.name, type: 'image', content: base64 });
        } catch {
          // Unable to generate base64 — image cannot be included
        }
      }
    } else if (att.kind === 'text' || att.kind === 'code') {
      const batchHit = att.puterPath ? batchByPath.get(att.puterPath) : undefined;
      if (batchHit?.text) continue;
      if (att.file) {
        try {
          const textContent = await att.file.text();
          const truncated = textContent.length > 100000
            ? textContent.slice(0, 100000) + '\n\n... [truncated at 100K chars]'
            : textContent;
          result.push({ name: att.name, type: 'text', content: `\`\`\`${att.name}\n${truncated}\n\`\`\`` });
        } catch {
          result.push({ name: att.name, type: 'text', content: `[File: ${att.name}]` });
        }
      }
    } else if (att.kind === 'pdf') {
      let pdfContent = `[PDF: ${att.name} — ${att.size > 1024 ? Math.round(att.size / 1024) + ' KB' : att.size + ' B'}]`;
      if (att.file && att.file.size <= 1 * 1024 * 1024) {
        try {
          const pdfjsLib = await import('pdfjs-dist');
          if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
          }
          const arrayBuffer = await att.file.arrayBuffer();
          const doc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
          const pageTexts: string[] = [];
          for (let i = 1; i <= doc.numPages; i++) {
            const page = await doc.getPage(i);
            const textContent = await page.getTextContent();
            const pageText = textContent.items.map((item: any) => item.str).join(' ');
            pageTexts.push(`--- Page ${i} ---\n${pageText}`);
          }
          let fullText = pageTexts.join('\n\n');
          const truncated = fullText.length > 150000
            ? fullText.slice(0, 150000) + '\n\n[... TRUNCATED: PDF text exceeded 150,000 character limit]'
            : fullText;
          if (truncated.length > 10) {
            pdfContent += `\n\nExtracted text preview:\n\`\`\`\n${truncated}\n\`\`\``;
          }
        } catch { /* ignore - fall through to metadata-only display */ }
      }
      if (att.puterPath) {
        pdfContent += `\n\n[Puter FS: ${att.puterPath}]`;
      }
      result.push({ name: att.name, type: 'text', content: pdfContent });
    } else if (att.kind === 'zip' && att.extractedRoot) {
      // Use the provided fileIndex (for sendText) or rebuild fallback (for retry)
      const fileIndexEntries = att.fileIndex || [];
      const fileEntries = fileIndexEntries.filter(e => e.type === 'file');
      const dirEntries = fileIndexEntries.filter(e => e.type === 'dir');

      const treeLines: string[] = [];
      if (dirEntries.length > 0) {
        treeLines.push('Directories:');
        for (const d of dirEntries) treeLines.push(`  ${d.path}/`);
        treeLines.push('');
      }
      if (fileEntries.length > 0) {
        treeLines.push(`Files (${fileEntries.length} total):`);
        for (const f of fileEntries) {
          const sizeStr = f.size > 1024 ? Math.round(f.size / 1024) + ' KB' : f.size + ' B';
          treeLines.push(`  ${f.path}  (${sizeStr})`);
        }
      }

      const zipContent = [
        `=== ZIP PROJECT: ${att.name} ===`,
        'This project archive has been extracted to Puter Cloud for file-level access.',
        '',
        'Extracted File Structure:',
        ...treeLines,
        '',
        '=== ZIP INTERACTION PROTOCOL ===',
        'When you need to see the contents of a file, respond with ONLY this JSON',
        '(no surrounding text, no markdown):',
        '{"action":"read","path":"relative/path/to/file.js"}',
        '',
        'When you need to edit/replace a file, respond with ONLY this JSON:',
        '{"action":"edit","path":"relative/path/to/file.js","content":"<full new file content>"}',
        '',
        'When you want to reply normally (analyze, summarize, etc.), respond with',
        'plain text — do NOT wrap it in JSON.',
        'The system will detect your intent automatically and execute file actions.',
        '=== END ZIP INTERACTION PROTOCOL ===',
      ].join('\n');

      result.push({ name: att.name, type: 'text', content: zipContent });

      zipContext.set(att.puterPath || att.name, {
        extractedRoot: att.extractedRoot,
        zipPuterPath: att.puterPath || '',
      });
    } else {
      // Other / fallback — try reading as text or show metadata
      if (att.file && att.file.size <= 1 * 1024 * 1024) {
        try {
          const content = await att.file.text();
          const puterNote = att.puterPath ? `\n\n[Puter FS: ${att.puterPath}]` : '';
          if (content.length > 10 && !content.includes('\0')) {
            result.push({
              name: att.name,
              type: 'text',
              content: `\`\`\`${att.name}\n${content.slice(0, 100_000)}${content.length > 100_000 ? '\n... [truncated]' : ''}\n\`\`\`` + puterNote,
            });
            continue;
          }
        } catch { /* ignore */ }
      }
      const puterNote = att.puterPath ? ` [Puter FS: ${att.puterPath}]` : '';
      result.push({
        name: att.name,
        type: 'text',
        content: `[File: ${att.name} — ${att.size > 1024 * 1024 ? (att.size / (1024 * 1024)).toFixed(1) + ' MB' : Math.round(att.size / 1024) + ' KB'}]${puterNote}`,
      });
    }
  }

  return { chatAttachments: result, zipContext };
}
