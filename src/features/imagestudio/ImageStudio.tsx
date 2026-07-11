/**
 * ImageStudio.tsx — Puter Image Studio
 *
 * Full image editing workspace:
 * - Upload/click-to-paste an image
 * - Analyze with AI (describe, critique, read text)
 * - Edit/transform with text prompts (image-to-image)
 * - Save results to puter.fs
 * - Compare before/after
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import { getPuter } from '@/services/puter';
import { getUid } from '@/services/authService';
import { generateImage } from '@/services/aiService';
import { fsWriteUserFile, fsEnsureDirectory } from '@/services/storageService';

// ─── Helpers ───

function fileToDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function dataURLToBlob(dataURL: string): Blob {
  const parts = dataURL.split(',');
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(parts[1]);
  const array = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    array[i] = binary.charCodeAt(i);
  }
  return new Blob([array], { type: mime });
}

function sanitizeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_\u4e00-\u9fff]/g, '_').slice(0, 60);
}

type AnalysisMode = 'describe' | 'critique' | 'ocr' | 'custom';

const ANALYSIS_PROMPTS: Record<AnalysisMode, string> = {
  describe: 'Describe what is in this image in detail. Include subject, style, colors, lighting, mood, and composition.',
  critique: 'Provide a constructive critique of this image. What works well? What could be improved? Consider composition, lighting, color palette, focus, and overall impact.',
  ocr: 'Extract and transcribe all text visible in this image. Return only the text content, no commentary.',
  custom: '',
};

interface ImageEntry {
  dataURL: string;
  name: string;
  savedPath?: string;
}

export function ImageStudio() {
  const { actions } = useApp();
  const uid = getUid();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  // Source image
  const [sourceImage, setSourceImage] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState('');

  // Analysis
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>('describe');
  const [customPrompt, setCustomPrompt] = useState('');
  const [analysisResult, setAnalysisResult] = useState('');
  const [analysisLoading, setAnalysisLoading] = useState(false);

  // Editing
  const [editPrompt, setEditPrompt] = useState('');
  const [editing, setEditing] = useState(false);
  const [editModel, setEditModel] = useState('gemini-2.5-flash-image-preview');

  // Results
  const [results, setResults] = useState<ImageEntry[]>([]);
  const [activeResult, setActiveResult] = useState<number | null>(null);

  // Drag state
  const [dragOver, setDragOver] = useState(false);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      results.forEach(r => {
        if (r.dataURL.startsWith('blob:')) URL.revokeObjectURL(r.dataURL);
      });
      if (sourceImage?.startsWith('blob:')) URL.revokeObjectURL(sourceImage);
    };
  }, []);

  const loadFile = useCallback(async (file: File) => {
    if (!file.type.startsWith('image/')) {
      actions.showToast('Please select an image file', 'error');
      return;
    }
    const dataURL = await fileToDataURL(file);
    setSourceImage(dataURL);
    setSourceName(file.name);
    setAnalysisResult('');
    setResults([]);
    setActiveResult(null);
  }, [actions]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    e.target.value = '';
  }, [loadFile]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadFile(file);
  }, [loadFile]);

  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    const file = e.clipboardData?.files?.[0];
    if (file?.type.startsWith('image/')) {
      loadFile(file);
    }
  }, [loadFile]);

  // ─── AI Analysis ───

  const runAnalysis = useCallback(async () => {
    if (!sourceImage) return;
    setAnalysisLoading(true);
    setAnalysisResult('');

    const prompt = analysisMode === 'custom'
      ? customPrompt
      : ANALYSIS_PROMPTS[analysisMode] || ANALYSIS_PROMPTS.describe;

    try {
      const puter = getPuter();
      // Use puter.ai.chat with multimodal content directly
      const resp = await puter.ai.chat([
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: sourceImage },
          ],
        },
      ], {
        model: 'claude-sonnet-4.6',
        stream: false,
      });

      const text = resp?.message?.content || resp?.text || resp?.content || JSON.stringify(resp);
      setAnalysisResult(text);
    } catch (err: any) {
      // Fallback: try img2txt if analysis failed
      try {
        const { imgToText } = await import('@/services/aiService');
        if (analysisMode === 'ocr') {
          const text = await imgToText(sourceImage);
          setAnalysisResult(text);
          return;
        }
        // For describe/critique, try with a simple prompt
        const fallbackResp = await getPuter().ai.chat([
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt + ' Be concise but thorough.' },
              { type: 'image_url', image_url: sourceImage },
            ],
          },
        ], {
          model: 'gemini-2.5-flash',
          stream: false,
        });
        const text = fallbackResp?.message?.content || fallbackResp?.text || '';
        setAnalysisResult(text || 'Analysis failed: ' + (err?.message || 'Unknown error'));
      } catch (fallbackErr: any) {
        setAnalysisResult('Analysis failed: ' + (fallbackErr?.message || err?.message || 'Unknown error'));
      }
    } finally {
      setAnalysisLoading(false);
    }
  }, [sourceImage, analysisMode, customPrompt]);

  // ─── Image-to-Image Editing ───

  const runEdit = useCallback(async () => {
    if (!sourceImage || !editPrompt.trim()) return;
    setEditing(true);

    try {
      const blob = await generateImage(editPrompt.trim(), {
        model: editModel,
        input_image: sourceImage,
        input_image_mime_type: sourceImage.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
      });

      const dataURL = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      const safeName = sanitizeName(editPrompt.slice(0, 30));
      const entry: ImageEntry = {
        dataURL,
        name: `edit_${Date.now()}_${safeName}.png`,
      };

      // Save to puter.fs
      if (uid) {
        try {
          const dir = 'retrai/imagestudio';
          await fsEnsureDirectory(dir);
          const filename = `${Date.now()}_${safeName}.png`;
          const path = `${dir}/${filename}`;
          await fsWriteUserFile(uid, path, blob);
          entry.savedPath = path;
          actions.showToast('Image saved to Puter FS', 'success');
        } catch {
          // Non-fatal
        }
      }

      setResults(prev => [...prev, entry]);
      setActiveResult(results.length);
      setEditPrompt('');
    } catch (err: any) {
      actions.showToast('Edit failed: ' + (err?.message || 'Unknown error'), 'error');
    } finally {
      setEditing(false);
    }
  }, [sourceImage, editPrompt, editModel, uid, actions, results.length]);

  // ─── Save result to puter.fs ───

  const handleSaveResult = useCallback(async (entry: ImageEntry, idx: number) => {
    if (!uid) {
      actions.showToast('Sign in to save images', 'error');
      return;
    }
    try {
      const dir = 'retrai/imagestudio';
      await fsEnsureDirectory(dir);
      const blob = dataURLToBlob(entry.dataURL);
      const path = `${dir}/${entry.name}`;
      await fsWriteUserFile(uid, path, blob);
      const updated = [...results];
      updated[idx] = { ...entry, savedPath: path };
      setResults(updated);
      actions.showToast('Image saved', 'success');
    } catch (err: any) {
      actions.showToast('Save failed: ' + (err?.message || 'Unknown error'), 'error');
    }
  }, [uid, results, actions]);

  // ─── Download result ───

  const handleDownload = useCallback((entry: ImageEntry) => {
    const a = document.createElement('a');
    a.href = entry.dataURL;
    a.download = entry.name;
    a.click();
  }, []);

  // ─── Clear all ───

  const handleClear = useCallback(() => {
    if (sourceImage?.startsWith('blob:')) URL.revokeObjectURL(sourceImage);
    setSourceImage(null);
    setSourceName('');
    setAnalysisResult('');
    setResults([]);
    setActiveResult(null);
    results.forEach(r => {
      if (r.dataURL.startsWith('blob:')) URL.revokeObjectURL(r.dataURL);
    });
  }, [sourceImage, results]);

  const availableModels = [
    { id: 'gemini-2.5-flash-image-preview', label: 'Gemini 2.5 Flash' },
    { id: 'gemini-2.5-pro-image-preview', label: 'Gemini 2.5 Pro' },
    { id: 'wan-2.6-image', label: 'Wan 2.6 Image' },
    { id: 'dall-e-3', label: 'DALL-E 3' },
  ];

  return (
    <div className="flex flex-col h-full overflow-hidden bg-bg" onPaste={handlePaste}>
      {/* Header */}
      <div className="px-6 py-4 border-b border-border flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-[10px] bg-accent/20 flex items-center justify-center text-[18px]">
            🎨
          </div>
          <div>
            <h1 className="text-[18px] font-bold">Image Studio</h1>
            <p className="text-[11px] text-text3">AI-powered image analysis & editing</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {sourceImage && (
            <button
              onClick={handleClear}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-[11px] font-medium border border-border text-text3 hover:bg-bg-3 hover:text-text transition-colors active:scale-[0.97]"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              </svg>
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left panel — Source + Controls */}
        <div className="flex-1 flex flex-col overflow-hidden border-r border-border">
          {/* Upload area / Source image */}
          <div
            ref={dropRef}
            className={`relative flex-shrink-0 ${sourceImage ? 'h-[280px]' : 'flex-1 flex'}`}
            onDragOver={e => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
          >
            {sourceImage ? (
              <div className="h-full flex items-center justify-center bg-bg-2/30 border-b border-border">
                <div className="relative group h-full p-3">
                  <img
                    src={sourceImage}
                    alt={sourceName}
                    className="h-full max-w-full object-contain rounded-[8px] border border-border"
                  />
                  <div className="absolute inset-0 flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity bg-black/20 rounded-[8px]">
                    <label className="cursor-pointer px-3 py-1.5 rounded-[6px] bg-bg/80 text-[11px] font-medium text-text hover:bg-bg transition-colors backdrop-blur-sm">
                      Replace
                      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileSelect} />
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className={`flex-1 flex flex-col items-center justify-center gap-3 m-4 rounded-[12px] border-2 border-dashed transition-colors cursor-pointer ${
                  dragOver
                    ? 'border-accent bg-accent/5'
                    : 'border-border2 hover:border-border hover:bg-bg-2/30'
                }`}
                onClick={() => fileInputRef.current?.click()}
              >
                <div className="text-[36px] opacity-50">🖼️</div>
                <div className="text-center">
                  <p className="text-[13px] font-medium text-text2">Drop an image here</p>
                  <p className="text-[11px] text-text3 mt-1">or click to browse · Ctrl+V to paste</p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileSelect}
                />
              </div>
            )}
          </div>

          {/* Tabs: Analysis | Edit */}
          {sourceImage && (
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* Sub-tabs */}
              <div className="flex border-b border-border shrink-0">
                <div className="flex">
                  <button
                    onClick={() => setAnalysisMode(analysisMode === 'custom' ? 'describe' : analysisMode)}
                    className={`px-4 py-2.5 text-[11px] font-medium border-b-2 transition-colors ${
                      analysisMode !== 'custom'
                        ? 'border-accent text-accent'
                        : 'border-transparent text-text3 hover:text-text2'
                    }`}
                  >
                    🔍 Analyze
                  </button>
                  <button
                    onClick={() => setAnalysisMode('custom')}
                    className={`px-4 py-2.5 text-[11px] font-medium border-b-2 transition-colors ${
                      analysisMode === 'custom'
                        ? 'border-accent text-accent'
                        : 'border-transparent text-text3 hover:text-text2'
                    }`}
                  >
                    ✏️ Edit Image
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4">
                {analysisMode === 'custom' ? (
                  /* ─── Edit Tab ─── */
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-medium text-text3 mb-1.5">
                        Describe how to edit/transform the image
                      </label>
                      <textarea
                        className="w-full bg-bg-2 border border-border2 rounded-[8px] px-3 py-2 text-[13px] text-text outline-none resize-none min-h-[72px] placeholder:text-text4"
                        placeholder="e.g., Turn this into a watercolor painting with soft pastel colors..."
                        value={editPrompt}
                        onChange={e => setEditPrompt(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && editPrompt.trim()) {
                            e.preventDefault();
                            runEdit();
                          }
                        }}
                      />
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex-1">
                        <label className="block text-[10px] font-medium text-text3 mb-1">Model</label>
                        <select
                          className="w-full bg-bg-2 border border-border2 rounded-[6px] px-2.5 py-1.5 text-[12px] text-text outline-none"
                          value={editModel}
                          onChange={e => setEditModel(e.target.value)}
                        >
                          {availableModels.map(m => (
                            <option key={m.id} value={m.id}>{m.label}</option>
                          ))}
                        </select>
                      </div>
                      <button
                        onClick={runEdit}
                        disabled={!editPrompt.trim() || editing}
                        className="self-end px-4 py-1.5 rounded-[6px] text-[12px] font-medium bg-accent text-white hover:bg-accent2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors active:scale-[0.97] flex items-center gap-1.5"
                      >
                        {editing ? (
                          <>
                            <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
                            </svg>
                            Generating...
                          </>
                        ) : (
                          <>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0 0 22.5 18.75V5.25A2.25 2.25 0 0 0 20.25 3H3.75A2.25 2.25 0 0 0 1.5 5.25v13.5A2.25 2.25 0 0 0 3.75 21Z" />
                            </svg>
                            Generate
                          </>
                        )}
                      </button>
                    </div>

                    {/* Quick style presets */}
                    <div>
                      <label className="block text-[10px] font-medium text-text3 mb-1.5">Quick Styles</label>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { label: 'Watercolor', prompt: 'Transform into a watercolor painting with soft flowing washes of color, delicate edges, and artistic brushstroke texture' },
                          { label: 'Oil Painting', prompt: 'Transform into an oil painting with rich textures, visible brushstrokes, deep colors, and a classical artistic feel' },
                          { label: 'Cyberpunk', prompt: 'Transform into a cyberpunk cityscape with neon lights, dark atmosphere, rain-slicked streets, and futuristic elements' },
                          { label: 'Sketch', prompt: 'Transform into a pencil sketch, black and white, hand-drawn artistic style with cross-hatching' },
                          { label: 'Cinematic', prompt: 'Transform into a cinematic film still with dramatic lighting, rich colors, film grain, and movie-like quality' },
                          { label: 'Anime', prompt: 'Transform into an anime style with cel-shading, expressive features, vibrant colors, and Japanese animation aesthetic' },
                        ].map(style => (
                          <button
                            key={style.label}
                            onClick={() => setEditPrompt(style.prompt)}
                            className={`px-2.5 py-1 rounded-[5px] text-[10px] font-medium border transition-colors ${
                              editPrompt === style.prompt
                                ? 'border-accent bg-accent/10 text-accent'
                                : 'border-border2 text-text3 hover:border-border hover:text-text2'
                            }`}
                          >
                            {style.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  /* ─── Analysis Tab ─── */
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {([
                        { id: 'describe', label: 'Describe', icon: '📝' },
                        { id: 'critique', label: 'Critique', icon: '💬' },
                        { id: 'ocr', label: 'Extract Text', icon: '🔤' },
                      ] as { id: AnalysisMode; label: string; icon: string }[]).map(mode => (
                        <button
                          key={mode.id}
                          onClick={() => setAnalysisMode(mode.id)}
                          className={`px-3 py-1.5 rounded-[6px] text-[11px] font-medium border transition-colors flex items-center gap-1.5 ${
                            analysisMode === mode.id
                              ? 'border-accent bg-accent/10 text-accent'
                              : 'border-border2 text-text3 hover:border-border hover:text-text2'
                          }`}
                        >
                          <span>{mode.icon}</span>
                          {mode.label}
                        </button>
                      ))}
                    </div>

                    <button
                      onClick={runAnalysis}
                      disabled={analysisLoading}
                      className="w-full px-3 py-2 rounded-[6px] text-[12px] font-medium bg-accent text-white hover:bg-accent2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors active:scale-[0.98] flex items-center justify-center gap-1.5"
                    >
                      {analysisLoading ? (
                        <>
                          <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
                          </svg>
                          Analyzing...
                        </>
                      ) : (
                        <>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09Z" />
                          </svg>
                          Analyze with AI
                        </>
                      )}
                    </button>

                    {analysisResult && (
                      <div className="bg-bg-2 border border-border2 rounded-[8px] p-3">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-text3">
                            {analysisMode === 'describe' ? 'Description' : analysisMode === 'critique' ? 'Critique' : 'Extracted Text'}
                          </span>
                          <button
                            onClick={() => { navigator.clipboard.writeText(analysisResult); actions.showToast('Copied', 'success'); }}
                            className="text-text3 hover:text-text transition-colors"
                            title="Copy"
                          >
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15.666 3.888A2.25 2.25 0 0 0 13.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 0 1-.75.75H9a.75.75 0 0 1-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 0 1-2.25 2.25H6.75A2.25 2.25 0 0 1 4.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 0 1 1.927-.184" />
                            </svg>
                          </button>
                        </div>
                        <p className="text-[12.5px] text-text2 leading-relaxed whitespace-pre-wrap">{analysisResult}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right panel — Results */}
        <div className="w-[380px] shrink-0 flex flex-col overflow-hidden bg-bg-2/30">
          <div className="px-4 py-3 border-b border-border shrink-0">
            <div className="flex items-center justify-between">
              <h2 className="text-[12px] font-semibold text-text2 flex items-center gap-2">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0 0 22.5 18.75V5.25A2.25 2.25 0 0 0 20.25 3H3.75A2.25 2.25 0 0 0 1.5 5.25v13.5A2.25 2.25 0 0 0 3.75 21Z" />
                </svg>
                Generated Results
              </h2>
              {results.length > 0 && (
                <span className="text-[10px] text-text3">{results.length} image{results.length !== 1 ? 's' : ''}</span>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {results.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center">
                <div className="text-[32px] opacity-30 mb-2">✨</div>
                <p className="text-[12px] text-text3">Generated images will appear here</p>
                <p className="text-[10px] text-text4 mt-1">Upload an image, enter an edit prompt, and click Generate</p>
              </div>
            ) : (
              results.map((entry, idx) => (
                <div
                  key={idx}
                  className={`rounded-[8px] border overflow-hidden transition-all ${
                    activeResult === idx
                      ? 'border-accent ring-1 ring-accent/30'
                      : 'border-border hover:border-border2'
                  }`}
                  onClick={() => setActiveResult(idx)}
                >
                  <div className="relative group">
                    <img
                      src={entry.dataURL}
                      alt={entry.name}
                      className="w-full h-[200px] object-contain bg-bg-3/50"
                    />
                    <div className="absolute inset-0 flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity bg-black/30">
                      <button
                        onClick={(e) => { e.stopPropagation(); handleSaveResult(entry, idx); }}
                        className="px-2.5 py-1.5 rounded-[5px] bg-bg/90 text-[10px] font-medium text-text hover:bg-bg backdrop-blur-sm transition-colors flex items-center gap-1"
                      >
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                        </svg>
                        Save
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDownload(entry); }}
                        className="px-2.5 py-1.5 rounded-[5px] bg-bg/90 text-[10px] font-medium text-text hover:bg-bg backdrop-blur-sm transition-colors flex items-center gap-1"
                      >
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 10.5v6m0 0-3-3m3 3 3-3m2.25 0h2.25A2.25 2.25 0 0 1 21 11.25v3a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 14.25v-3A2.25 2.25 0 0 1 5.25 9h2.25" />
                        </svg>
                        Download
                      </button>
                    </div>
                  </div>
                  <div className="px-2.5 py-1.5 flex items-center justify-between bg-bg-2">
                    <span className="text-[10px] text-text3 truncate flex-1">{entry.name}</span>
                    {entry.savedPath && (
                      <span className="text-[9px] text-emerald-400 shrink-0 ml-1" title={entry.savedPath}>💾</span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
