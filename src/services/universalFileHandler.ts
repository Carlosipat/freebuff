/**
 * universalFileHandler.ts — Universal File Handler
 *
 * Orchestrates file processing for ALL file types using correct Puter.js syntax.
 *
 * Pipeline:
 *   1. detectFileType()     — Auto-detect file category from name/MIME
 *   2. readAnyFile()        — Read/parse using the correct Puter.js API
 *   3. processFileWithAI()  — Route to AI processing (chat, OCR, STT, TTS, T2I)
 *   4. saveAndDeliver()     — Save result to Puter FS + return public URL
 *   5. handleFileRequest()  — Main entry point tying it all together
 *
 * Correct Puter.js syntax is used throughout:
 *   - puter.fs.read()       → Blob
 *   - puter.fs.write()      → with { overwrite: true }
 *   - puter.fs.getReadURL() → public download URL
 *   - puter.ai.img2txt()    → OCR (accepts Blob directly)
 *   - puter.ai.speech2txt() → transcription (accepts Blob directly)
 *   - puter.ai.txt2img()    → returns HTMLImageElement
 *   - puter.ai.txt2speech() → returns Audio object
 *   - puter.ai.chat()       → response.message.content
 *   - puter.kv.del()        → NOT .delete()
 *   - puter.ui.showOpenFilePicker() → returns FSItem with .read()
 *   - puter.ui.showSpinner() / hideSpinner()
 */

import { getUid } from '@/services/authService';
import {
  fsWriteUserFile,
  fsEnsureDirectory,
  fsGetReadURL,
} from '@/services/storageService';
import {
  img2txt,
  speechToText,
  generateImage,
  chatNonStreaming,
} from '@/services/aiService';
import { textToSpeech as ttsTextToSpeech, playAudioBlob } from '@/services/ttsService';
import { getPuter, isPuterReady } from '@/services/puter';

// ─── File Type Detection ──────────────────────────────────────────────────────

const FILE_CATEGORIES: Record<string, string[]> = {
  text:  ['txt', 'md', 'markdown', 'html', 'htm', 'css', 'js', 'ts', 'jsx', 'tsx',
          'py', 'java', 'c', 'cpp', 'cs', 'go', 'rs', 'php', 'rb', 'sh', 'bat',
          'xml', 'yaml', 'yml', 'toml', 'ini', 'env', 'gitignore', 'log', 'rtf',
          'vue', 'svelte', 'astro', 'dart', 'lua', 'r', 'pl', 'swift', 'kt',
          'scala', 'zig', 'nim', 'ex', 'exs', 'erl', 'hs', 'clj', 'fs', 'fsx',
          'gradle', 'makefile', 'dockerfile', 'cmake', 'prisma', 'graphql', 'gql',
          'proto', 'patch', 'diff', 'lock', 'tex', 'bib'],
  data:  ['json', 'csv', 'tsv', 'ndjson', 'jsonl'],
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'ico', 'tiff', 'tif', 'avif'],
  audio: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'weba', 'opus'],
  video: ['mp4', 'webm', 'mov', 'avi', 'mkv', 'ogv'],
  pdf:   ['pdf'],
};

const MIME_CATEGORIES: Record<string, string> = {
  'text/':                   'text',
  'application/json':        'data',
  'text/csv':                'data',
  'image/':                  'image',
  'audio/':                  'audio',
  'video/':                  'video',
  'application/pdf':         'pdf',
};

export interface FileTypeInfo {
  category: 'text' | 'data' | 'image' | 'audio' | 'video' | 'pdf' | 'unknown';
  ext: string;
  mimeType: string;
}

export function detectFileType(filename: string, mimeType = ''): FileTypeInfo {
  const ext = filename.split('.').pop()?.toLowerCase().trim() || '';
  const mime = mimeType.toLowerCase();

  // Check by extension
  for (const [category, exts] of Object.entries(FILE_CATEGORIES)) {
    if (exts.includes(ext)) {
      return { category: category as FileTypeInfo['category'], ext, mimeType };
    }
  }

  // Fallback: check MIME type prefix
  for (const [prefix, category] of Object.entries(MIME_CATEGORIES)) {
    if (mime.startsWith(prefix) || mime === prefix) {
      return { category: category as FileTypeInfo['category'], ext, mimeType };
    }
  }

  return { category: 'unknown', ext, mimeType };
}

function getMimeForExt(ext: string): string {
  const map: Record<string, string> = {
    txt: 'text/plain', md: 'text/markdown', html: 'text/html',
    css: 'text/css', js: 'application/javascript', json: 'application/json',
    csv: 'text/csv', xml: 'application/xml', yaml: 'text/yaml',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
    svg: 'image/svg+xml', gif: 'image/gif', mp3: 'audio/mpeg', wav: 'audio/wav',
    pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm',
  };
  return map[ext] || 'application/octet-stream';
}

// ─── Result Types ─────────────────────────────────────────────────────────────

export interface ReadFileResult {
  /** Raw Blob of the file content */
  raw: Blob;
  /** Text content (for text/data/pdf files) */
  text?: string;
  /** Base64 data URL (for images) */
  dataUrl?: string;
  /** OCR text extracted from image */
  ocrText?: string;
  /** Transcript of audio file */
  transcript?: string;
  /** Parsed JSON data (for JSON files) */
  parsed?: unknown;
  category: FileTypeInfo['category'];
  ext: string;
}

export interface ProcessResult {
  resultText: string;
  resultBlob?: Blob;
  outputFilename: string;
  summary: string;
  /** True if output is a downloadable file */
  isFileOutput: boolean;
  /** True if output is an image element for inline display */
  isImageOutput?: boolean;
  /** HTMLImageElement for generated images */
  resultElement?: HTMLImageElement;
  /** Audio blob for generated speech */
  resultAudioBlob?: Blob;
  /** Transcript for audio files */
  transcript?: string;
  /** Note about output format */
  note?: string;
}

export interface DeliveryResult {
  delivered: 'chat' | 'file';
  text: string;
  savePath?: string;
  downloadUrl?: string;
  outputFilename?: string;
  summary?: string;
}

export interface FileRequestResult {
  success: boolean;
  chatResponse?: string;
  delivery?: DeliveryResult;
  processResult?: ProcessResult;
  fileData?: ReadFileResult;
  error?: string;
}

// ─── Part 2: Universal File Reader ───────────────────────────────────────────

/**
 * Convert a Blob to base64 data URL.
 */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read blob as data URL'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Read any file and return structured data based on its type.
 *
 * For files from Puter FS: pass the Blob from puter.fs.read()
 * For files from file picker: pass the FSItem (has .read() → Blob)
 * For local files: pass the File object
 */
export async function readAnyFile(
  source: Blob | File | { read(): Promise<Blob> },
  filename: string,
  mimeType?: string,
): Promise<ReadFileResult> {
  // Resolve to a Blob
  let blob: Blob;
  if (source instanceof Blob) {
    blob = source;
  } else if (typeof (source as any).read === 'function') {
    // FSItem from puter.ui.showOpenFilePicker() — call .read() → Blob ✅
    blob = await (source as { read(): Promise<Blob> }).read();
  } else {
    throw new Error('Unsupported file source');
  }

  const { category, ext } = detectFileType(filename, mimeType);

  switch (category) {
    case 'text': {
      const text = await blob.text();
      return { raw: blob, text, category, ext };
    }

    case 'data': {
      const text = await blob.text();
      let parsed: unknown = null;
      if (ext === 'json' || ext === 'jsonl' || ext === 'ndjson') {
        try { parsed = JSON.parse(text); } catch { /* not valid JSON */ }
      }
      return { raw: blob, text, parsed, category, ext };
    }

    case 'image': {
      const dataUrl = await blobToDataUrl(blob);
      // OCR via puter.ai.img2txt — accepts Blob directly ✅
      let ocrText: string | null = null;
      try {
        ocrText = await img2txt(blob); // ✅ Blob directly per Puter docs
      } catch {
        ocrText = null;
      }
      return { raw: blob, dataUrl, ocrText: ocrText || undefined, category, ext };
    }

    case 'audio': {
      // Transcribe via puter.ai.speech2txt — accepts Blob directly ✅
      let transcript: string | null = null;
      try {
        transcript = await speechToText(blob); // ✅ Blob directly per Puter docs
      } catch (e: any) {
        transcript = `[Transcription failed: ${e.message}]`;
      }
      return { raw: blob, transcript: transcript || undefined, category, ext };
    }

    case 'video': {
      const sizeMB = (blob.size / 1024 / 1024).toFixed(2);
      const text = `[Video file: ${filename}. Size: ${sizeMB} MB. AI can describe or script but cannot play/encode video in-browser.]`;
      return { raw: blob, text, category, ext };
    }

    case 'pdf': {
      const { extractTextFromPdf } = await import('@/services/fileExtractionService');
      let text = '';
      try {
        const result = await extractTextFromPdf(blob, filename);
        text = result.text;
      } catch {
        text = '[PDF text extraction failed — may be scanned/image-based PDF]';
      }
      return { raw: blob, text, category, ext };
    }

    default: {
      try {
        const text = await blob.text();
        if (text.length > 0 && !text.includes('\x00')) {
          return { raw: blob, text, category: 'text', ext };
        }
      } catch { /* not text */ }
      return {
        raw: blob,
        text: `[Binary file: ${filename}. Size: ${(blob.size / 1024).toFixed(1)} KB. Cannot parse as text.]`,
        category: 'unknown',
        ext,
      };
    }
  }
}

// ─── Part 3: AI File Processor ────────────────────────────────────────────────

const OUTPUT_DIR = 'retrai/outputs';

async function processTextFile(
  fileData: ReadFileResult,
  userInstruction: string,
  filename: string,
  model: string,
): Promise<ProcessResult> {
  const content = fileData.text || '';
  const truncated = content.slice(0, 200000);

  const isEditing = /edit|rewrite|translate|format|fix|convert|rename|replace|update|change|refactor/i.test(userInstruction);

  const messages = [
    {
      role: 'system' as const,
      content: `You are Retrai, an AI assistant by Plmns. You are processing a file.
File: "${filename}" | Type: ${fileData.ext.toUpperCase()}
Task: Follow the user's instruction exactly.
${isEditing ? 'IMPORTANT: When asked to edit/rewrite/translate/format the file, output ONLY the new file content — no explanation, no markdown fences, no preamble.' : 'Give a thorough response.'}`,
    },
    {
      role: 'user' as const,
      content: `File content:\n\`\`\`\n${truncated}\n\`\`\`\n\nInstruction: ${userInstruction}`,
    },
  ];

  const response = await chatNonStreaming(messages, { model, max_tokens: 8192 });
  const resultText = response;

  const outputFilename = isEditing
    ? `edited_${filename}`
    : `analysis_${filename.replace(/\.[^.]+$/, '')}.txt`;

  return {
    resultText,
    resultBlob: isEditing ? new Blob([resultText], { type: getMimeForExt(fileData.ext) }) : undefined,
    outputFilename,
    summary: isEditing ? `File edited and saved as ${outputFilename}` : 'Analysis complete',
    isFileOutput: isEditing,
  };
}

async function processImageFile(
  fileData: ReadFileResult,
  userInstruction: string,
  filename: string,
  model: string,
): Promise<ProcessResult> {
  const { dataUrl, ocrText } = fileData;

  const isGenerating = /generate|create|make|draw|produce|design/i.test(userInstruction)
    && !/analyze|describe|ocr|extract|read/i.test(userInstruction);

  if (isGenerating) {
    // generateImage() returns a Blob (puter.ai.txt2img returns HTMLImageElement but wrapper extracts Blob)
    const imageBlob = await generateImage(userInstruction);

    const uid = getUid();
    const outputFilename = `generated_${Date.now()}.png`;
    if (uid) {
      const savePath = `${OUTPUT_DIR}/${outputFilename}`;
      await fsEnsureDirectory(OUTPUT_DIR);
      await fsWriteUserFile(uid, savePath, imageBlob, { overwrite: true }); // ✅ overwrite: true
    }

    return {
      resultText: `Generated image based on: "${userInstruction}"`,
      resultBlob: imageBlob,
      outputFilename,
      summary: 'New image generated',
      isImageOutput: true,
      isFileOutput: true,
    };
  }

  // Analyze / describe / extract text from image via AI vision
  const messages = [
    {
      role: 'system' as const,
      content: `You are Retrai, an AI assistant by Plmns. Analyze or process the image based on the user's instruction.
${ocrText ? `OCR text already extracted from image: """${ocrText}"""` : ''}
Follow the instruction precisely. Be specific and detailed.`,
    },
    {
      role: 'user' as const,
      content: [
        { type: 'image_url' as const, image_url: { url: dataUrl! } }, // ✅ base64 dataUrl works for vision
        { type: 'text' as const, text: userInstruction },
      ],
    },
  ];

  const response = await chatNonStreaming(messages, { model, max_tokens: 4096 });
  const resultText = response;

  const isExtracting = /extract|ocr|read text|transcribe|get text/i.test(userInstruction);
  const outputFilename = isExtracting
    ? `${filename.replace(/\.[^.]+$/, '')}_extracted.txt`
    : `${filename.replace(/\.[^.]+$/, '')}_analysis.txt`;

  return {
    resultText,
    resultBlob: new Blob([resultText], { type: 'text/plain' }),
    outputFilename,
    summary: isExtracting ? 'Text extracted from image' : 'Image analyzed',
    isFileOutput: true,
  };
}

async function processAudioFile(
  fileData: ReadFileResult,
  userInstruction: string,
  filename: string,
  model: string,
): Promise<ProcessResult> {
  const { transcript, raw } = fileData;

  const isTTS = /convert.*speech|text.*speak|read.*aloud|narrate|generate.*audio|speak/i.test(userInstruction);

  if (isTTS && !transcript) {
    // Extract the text to speak from the instruction
    const textToSpeak = userInstruction
      .replace(/convert.*speech|text.*speak|read.*aloud|narrate|generate.*audio|speak/gi, '')
      .replace(/["""]/g, '')
      .trim();

    if (textToSpeak.length > 10) {
      // ttsTextToSpeech() returns a Blob (puter.ai.txt2speech returns HTMLAudioElement but wrapper extracts Blob)
      const audioBlob = await ttsTextToSpeech(textToSpeak.slice(0, 3000));
      return {
        resultText: `Audio generated for: "${textToSpeak.slice(0, 100)}..."`,
        resultAudioBlob: audioBlob,
        outputFilename: `speech_${Date.now()}.mp3`,
        summary: 'Text converted to speech',
        isFileOutput: false,
      };
    }
  }

  const messages = [
    {
      role: 'system' as const,
      content: `You are Retrai. You have been given an audio transcript.
Original file: "${filename}"
Transcript: """${transcript || 'No transcript available'}"""
Follow the user's instruction.`,
    },
    {
      role: 'user' as const,
      content: userInstruction,
    },
  ];

  const response = await chatNonStreaming(messages, { model, max_tokens: 4096 });
  const resultText = response;

  const outputFilename = `${filename.replace(/\.[^.]+$/, '')}_result.txt`;

  return {
    resultText,
    resultBlob: new Blob([resultText], { type: 'text/plain' }),
    outputFilename,
    summary: `Audio processed: ${filename}`,
    isFileOutput: true,
    transcript,
  };
}

async function processPdfFile(
  fileData: ReadFileResult,
  userInstruction: string,
  filename: string,
  model: string,
): Promise<ProcessResult> {
  const content = fileData.text || '';

  const messages = [
    {
      role: 'system' as const,
      content: `You are Retrai. You are processing text extracted from a PDF.
File: "${filename}"
Follow the instruction exactly. For edits, output ONLY the new content with no preamble.`,
    },
    {
      role: 'user' as const,
      content: `PDF content:\n${content.slice(0, 150000)}\n\nInstruction: ${userInstruction}`,
    },
  ];

  const response = await chatNonStreaming(messages, { model, max_tokens: 8192 });
  const resultText = response;

  const isEditing = /edit|rewrite|translate|format|fix|summarize|extract/i.test(userInstruction);
  const outputFilename = `${filename.replace('.pdf', '')}_result.txt`;

  return {
    resultText,
    resultBlob: new Blob([resultText], { type: 'text/plain' }),
    outputFilename,
    summary: `PDF processed: saved as ${outputFilename}`,
    isFileOutput: true,
    note: 'Note: Result saved as .txt. To re-create PDF, paste into a word processor.',
  };
}

async function processVideoFile(
  fileData: ReadFileResult,
  userInstruction: string,
  filename: string,
  model: string,
): Promise<ProcessResult> {
  const messages = [
    {
      role: 'system' as const,
      content: `You are Retrai. The user has a video file: "${filename}".
You cannot play or encode the video directly in-browser.
But you CAN: write scripts, descriptions, storyboards, captions, metadata, or anything text-based related to it.
Respond helpfully based on the user's instruction.`,
    },
    {
      role: 'user' as const,
      content: userInstruction,
    },
  ];

  const response = await chatNonStreaming(messages, { model, max_tokens: 4096 });
  const resultText = response;

  const outputFilename = `${filename.replace(/\.[^.]+$/, '')}_script.txt`;

  return {
    resultText,
    resultBlob: new Blob([resultText], { type: 'text/plain' }),
    outputFilename,
    summary: 'Video script/description generated',
    isFileOutput: true,
  };
}

async function processFileWithAI(
  fileData: ReadFileResult,
  userInstruction: string,
  filename: string,
  model: string,
): Promise<ProcessResult> {
  const { category } = fileData;

  switch (category) {
    case 'text':
    case 'data':
      return await processTextFile(fileData, userInstruction, filename, model);
    case 'image':
      return await processImageFile(fileData, userInstruction, filename, model);
    case 'audio':
      return await processAudioFile(fileData, userInstruction, filename, model);
    case 'pdf':
      return await processPdfFile(fileData, userInstruction, filename, model);
    case 'video':
      return await processVideoFile(fileData, userInstruction, filename, model);
    default:
      return {
        resultText: `Cannot process file type: ${fileData.ext}`,
        outputFilename: filename,
        summary: 'Unsupported file type',
        isFileOutput: false,
      };
  }
}

// ─── Part 4: File Writer & Delivery ───────────────────────────────────────────

/**
 * Save processed result to Puter cloud and return download URL.
 * Uses puter.fs.write() with { overwrite: true } ✅
 * Uses puter.fs.getReadURL() for public download link ✅
 */
async function saveAndDeliver(
  processResult: ProcessResult,
  _conversationId: string,
): Promise<DeliveryResult> {
  const uid = getUid();
  if (!uid || uid === 'guest') {
    return {
      delivered: 'chat',
      text: processResult.resultText,
    };
  }

  const { resultBlob, outputFilename, isFileOutput } = processResult;

  if (!isFileOutput || !resultBlob) {
    return {
      delivered: 'chat',
      text: processResult.resultText,
    };
  }

  // Ensure output directory exists via puter.fs.mkdir() ✅
  await fsEnsureDirectory(OUTPUT_DIR);

  // Save to Puter FS via puter.fs.write() with overwrite: true ✅
  const savePath = `${OUTPUT_DIR}/${outputFilename}`;
  await fsWriteUserFile(uid, savePath, resultBlob, { overwrite: true }); // ✅ correct

  // Get public download URL via puter.fs.getReadURL() ✅
  const downloadUrl = await fsGetReadURL(`users/${uid}/${savePath}`);

  return {
    delivered: 'file',
    savePath,
    downloadUrl,
    outputFilename,
    text: processResult.resultText,
    summary: processResult.summary,
  };
}

// ─── Part 5: Main Orchestration ───────────────────────────────────────────────

/**
 * Main entry point: process a file with AI based on user instruction.
 *
 * 1. Reads the file using the correct API
 * 2. Processes with AI based on file type
 * 3. Saves result to Puter FS
 * 4. Returns chat-ready response with download link
 */
export async function handleFileRequest(
  userMessage: string,
  attachment: Blob | File | { read(): Promise<Blob>; name: string },
  filename: string,
  mimeType: string | undefined,
  model: string,
  conversationId: string,
): Promise<FileRequestResult> {
  const puter = isPuterReady() ? getPuter() : null;
  try {
    puter?.ui.showSpinner(); // ✅ puter.ui.showSpinner()
  } catch { /* non-Puter environment */ }

  try {
    const { category } = detectFileType(filename, mimeType);
    const fileData = await readAnyFile(attachment, filename, mimeType);
    const processResult = await processFileWithAI(fileData, userMessage, filename, model);
    const delivery = await saveAndDeliver(processResult, conversationId);

    let chatResponse = '';

    if (delivery.delivered === 'file' && delivery.downloadUrl) {
      const preview = processResult.resultText.length > 500
        ? processResult.resultText.slice(0, 500) + '\n\n...(output truncated — see file)'
        : processResult.resultText;

      chatResponse = `**${processResult.summary}**\n\n${preview}\n\n📥 **[Download ${delivery.outputFilename}](${delivery.downloadUrl})**`;
      if (processResult.note) chatResponse += `\n\n> ${processResult.note}`;
    } else {
      chatResponse = processResult.resultText;
    }

    if (processResult.isImageOutput && processResult.resultBlob) {
      const dataUrl = await blobToDataUrl(processResult.resultBlob);
      chatResponse = `🎨 ${processResult.resultText}\n\n![Generated image](${dataUrl})`;
    }

    if (processResult.resultAudioBlob) {
      playAudioBlob(processResult.resultAudioBlob).done.catch(() => {});
      chatResponse = `🔊 ${processResult.resultText} _(playing now)_`;
    }

    return {
      success: true,
      chatResponse,
      delivery,
      processResult,
      fileData,
    };
  } catch (err: any) {
    return {
      success: false,
      error: `File processing failed: ${err?.message || 'Unknown error'}`,
      chatResponse: `❌ File processing failed: ${err?.message || 'Unknown error'}`,
    };
  } finally {
    try {
      puter?.ui.hideSpinner(); // ✅ puter.ui.hideSpinner()
    } catch { /* non-Puter environment */ }
  }
}

// ─── Part 6: Puter File Picker Helper ─────────────────────────────────────────

/**
 * Open Puter's native file picker and return the selected file.
 * Must be called from a user action (click handler) for showOpenFilePicker to work ✅
 */
export async function pickFileFromPuter(): Promise<{ file: Blob; name: string } | null> {
  try {
    const puter = getPuter();
    // puter.ui.showOpenFilePicker({ multiple, accept }) → returns FSItem(s) ✅
    const result = await puter.ui.showOpenFilePicker({
      multiple: false,
      accept: '*/*',
    });
    if (!result) return null;

    const fsItem = Array.isArray(result) ? result[0] : result;
    const name = fsItem.name || 'unnamed_file';

    // FSItem.read() returns a Blob ✅
    const blob = await fsItem.read();
    return { file: blob, name };
  } catch {
    return null;
  }
}

export { detectFileType as detectKind };
