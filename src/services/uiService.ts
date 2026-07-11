/**
 * uiService.ts — Puter OS UI Windowing (puter.ui)
 *
 * Wraps puter.ui.createWindow() to create draggable, resizable OS-style
 * window containers inside the Puter cloud workspace.
 *
 * Reference: Puter.js v2 docs — puter.ui.createWindow() for dynamic
 * layout control, window dimensions, and resizing parameters.
 */

import { getPuter, isPuterReady } from './puter';
import { detectLocale, getHtmlDir, getTtsLanguageForLocale } from './localeDetector';

// ─── Types ───

export interface CreateWindowOptions {
  /** Window title (appears in title bar) */
  title?: string;
  /** Window width in pixels (default: 800) */
  width?: number;
  /** Window height in pixels (default: 600) */
  height?: number;
  /** X position on screen (default: centered) */
  x?: number;
  /** Y position on screen (default: centered) */
  y?: number;
  /** Whether the window is resizable (default: true) */
  resizable?: boolean;
  /** Whether the window is minimizable (default: true) */
  minimizable?: boolean;
  /** Whether the window is maximizable (default: true) */
  maximizable?: boolean;
  /** URL to load in the window (optional — if provided, creates an iframe-based window) */
  url?: string;
  /** HTML content to render in the window (alternative to url) */
  html?: string;
  /** Icon URL or emoji for the window title bar */
  icon?: string;
  /** CSS to inject into the window */
  css?: string;
  /** JS code to inject into the window */
  js?: string;
  /** Window background color (default: '#1a1a2e') */
  backgroundColor?: string;
}

export interface WindowHandle {
  /** The Puter window instance */
  window: any;
  /** Close the window programmatically */
  close: () => Promise<void>;
  /** Minimize the window */
  minimize: () => Promise<void>;
  /** Maximize the window */
  maximize: () => Promise<void>;
  /** Restore the window to its previous state */
  restore: () => Promise<void>;
  /** Set the window title */
  setTitle: (title: string) => Promise<void>;
  /** Resize the window */
  resize: (width: number, height: number) => Promise<void>;
  /** Move the window */
  move: (x: number, y: number) => Promise<void>;
  /** Check if the window is still open */
  isOpen: () => boolean;
}

// ─── Active Windows Tracker ───

const activeWindows = new Map<string, WindowHandle>();

/**
 * Check if Puter UI windowing is available.
 */
export function isUIWindowingAvailable(): boolean {
  try {
    return isPuterReady() && typeof getPuter().ui?.createWindow === 'function';
  } catch {
    return false;
  }
}

/**
 * Create a new Puter OS window.
 *
 * This uses puter.ui.createWindow() to spin up a draggable, resizable,
 * fully native OS window container inside the cloud workspace.
 *
 * @param options - Window configuration options
 * @returns WindowHandle for managing the window
 *
 * @example
 *   const win = await createWindow({
 *     title: 'Dashboard',
 *     width: 1024,
 *     height: 768,
 *     html: '<h1>Hello World</h1>',
 *   });
 */
export async function createWindow(
  options: CreateWindowOptions = {},
): Promise<WindowHandle> {
  const puter = getPuter();

  if (typeof puter.ui?.createWindow !== 'function') {
    throw new Error('puter.ui.createWindow is not available. Ensure Puter.js v2 is loaded.');
  }

  const {
    title = 'Retrai Window',
    width = 800,
    height = 600,
    x,
    y,
    resizable = true,
    minimizable = true,
    maximizable = true,
    url,
    html,
    icon,
    css,
    js,
    backgroundColor,
  } = options;

  // Build the window content
  const windowConfig: any = {
    title,
    width,
    height,
    resizable,
    minimizable,
    maximizable,
  };

  if (x !== undefined) windowConfig.x = x;
  if (y !== undefined) windowConfig.y = y;
  if (icon) windowConfig.icon = icon;
  if (backgroundColor) windowConfig.background_color = backgroundColor;

  // If HTML content is provided, create a full page
  if (html) {
    const fullHtml = buildWindowHtml(html, css, js);
    windowConfig.html = fullHtml;
  }

  if (url) {
    windowConfig.url = url;
  }

  // Create the window
  const win = await puter.ui.createWindow(windowConfig);

  // Generate a unique ID for this window
  const id = `win_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const handle: WindowHandle = {
    window: win,
    close: async () => {
      try {
        if (win.close) await win.close();
      } catch { /* ignore */ }
      activeWindows.delete(id);
    },
    minimize: async () => {
      if (win.minimize) await win.minimize();
    },
    maximize: async () => {
      if (win.maximize) await win.maximize();
    },
    restore: async () => {
      if (win.restore) await win.restore();
    },
    setTitle: async (newTitle: string) => {
      if (win.setTitle) await win.setTitle(newTitle);
    },
    resize: async (w: number, h: number) => {
      if (win.resize) await win.resize(w, h);
    },
    move: async (newX: number, newY: number) => {
      if (win.move) await win.move(newX, newY);
    },
    isOpen: () => {
      return activeWindows.has(id);
    },
  };

  activeWindows.set(id, handle);
  return handle;
}

/**
 * Close all active Puter windows.
 */
export async function closeAllWindows(): Promise<void> {
  const handles = Array.from(activeWindows.values());
  await Promise.allSettled(handles.map((h) => h.close()));
  activeWindows.clear();
}

/**
 * Get a count of active Puter windows.
 */
export function getActiveWindowCount(): number {
  return activeWindows.size;
}

/**
 * Get summaries of all active windows.
 */
export function getActiveWindowSummaries(): Array<{ id: string; isOpen: boolean }> {
  return Array.from(activeWindows.entries()).map(([id, handle]) => ({
    id,
    isOpen: handle.isOpen(),
  }));
}

// ─── Internal ───

/**
 * Build a complete HTML page from content, optional CSS, and optional JS.
 */
function buildWindowHtml(
  html: string,
  css?: string,
  js?: string,
): string {
  // Detect user locale for adapting UI strings dynamically
  const locale = detectLocale();
  const htmlLang = locale.languageTag;
  const htmlDir = getHtmlDir(locale);

  const styleTag = css
    ? `<style>${css}</style>`
    : `<style>
      body {
        margin: 0;
        font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
        background: #0f172a;
        color: #e2e8f0;
        padding: 16px;
      }
    </style>`;

  const scriptTag = js
    ? `<script>${js}<\/script>`
    : '';

  return `<!DOCTYPE html>
<html lang="${htmlLang}" dir="${htmlDir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${styleTag}
</head>
<body>
  ${html}
  ${scriptTag}
</body>
</html>`;
}

/**
 * Check if an image generation result is available (not empty/failed).
 */
export function isImageResultValid(result: any): boolean {
  if (!result) return false;
  if (result instanceof Blob) return result.size > 0;
  if (result instanceof HTMLImageElement) return !!result.src;
  if (typeof result === 'string') return result.startsWith('data:') || result.startsWith('http');
  if (result?.image) return true;
  if (result?.data) return true;
  return false;
}
