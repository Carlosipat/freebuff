/**
 * puterUI.ts — Puter Native UI Helpers
 *
 * Wraps puter.ui.* APIs for Puter-native desktop interactions:
 * - notify()     → Desktop notification (complement to toast)
 * - contextMenu() → Right-click context menus
 * - openFilePicker() / saveFilePicker() / directoryPicker() → Native file dialogs
 * - alert() / prompt() → Native dialog boxes
 * - setWindowTitle() → Update the Puter window title bar
 *
 * These APIs work when the app is running inside Puter's desktop environment
 * (puter.com) and gracefully fall back to browser-native equivalents when not.
 *
 * @see https://docs.puter.com/puter-ui/
 */

import { getPuter, isPuterReady } from './puter';

// ─── Readiness ───

/**
 * Check if Puter UI APIs are available.
 * Returns false in plain browser contexts (not running on puter.com).
 */
export function isPuterUIAvailable(): boolean {
  try {
    return isPuterReady() && typeof getPuter().ui === 'object' && getPuter().ui !== null;
  } catch {
    return false;
  }
}

// ─── Types ───

export interface NotifyOptions {
  title?: string;
  text?: string;
  icon?: string;
  timeout?: number;
  onClick?: () => void;
}

export interface ContextMenuItem {
  label?: string;
  icon?: string;
  disabled?: boolean;
  action?: () => void;
  items?: ContextMenuItem[];
}

export type ContextMenuDivider = '-';

export interface ContextMenuOptions {
  /** Menu items — use '-' (dash string) as a separator/divider */
  items: (ContextMenuItem | ContextMenuDivider)[];
  x?: number;
  y?: number;
}

export interface FilePickerResult {
  path: string;
  name: string;
  size?: number;
  type?: string;
}

export interface PickOptions {
  /** Accepted MIME types, e.g. ['image/*', 'text/plain'] */
  accept?: string[];
  /** Whether to allow multiple selection (default: false) */
  multiple?: boolean;
  /** Suggested file name for save pickers */
  suggestedName?: string;
}

// ─── puter.ui.setWindowSize() / setWindowPosition() — Window Controls ───

/**
 * Set the Puter window dimensions.
 */
export async function setWindowSize(width: number, height: number): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.setWindowSize({ width, height });
    } catch { /* ignore */ }
  }
}

/**
 * Set the Puter window position on the desktop.
 */
export async function setWindowPosition(x: number, y: number): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.setWindowPosition({ x, y });
    } catch { /* ignore */ }
  }
}

/**
 * Set the Puter window width.
 */
export async function setWindowWidth(width: number): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.setWindowWidth(width);
    } catch { /* ignore */ }
  }
}

/**
 * Set the Puter window height.
 */
export async function setWindowHeight(height: number): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.setWindowHeight(height);
    } catch { /* ignore */ }
  }
}

/**
 * Set the Puter window X position.
 */
export async function setWindowX(x: number): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.setWindowX(x);
    } catch { /* ignore */ }
  }
}

/**
 * Set the Puter window Y position.
 */
export async function setWindowY(y: number): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.setWindowY(y);
    } catch { /* ignore */ }
  }
}

// ─── puter.ui.showColorPicker() / showFontPicker() — Advanced Pickers ───

/**
 * Show a Puter-native color picker dialog.
 * Returns the selected hex color string (e.g. "#ff6600") or null if cancelled.
 */
export async function showColorPicker(): Promise<string | null> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      const result = await puter.ui.showColorPicker();
      return result?.value ?? result ?? null;
    } catch { /* fall through */ }
  }
  // Fallback: browser color input
  const hex = prompt('Enter a hex color (e.g., #ff6600):');
  return hex?.trim() || null;
}

/**
 * Show a Puter-native font picker dialog.
 * Returns the selected font name (e.g. "Arial") or null if cancelled.
 */
export async function showFontPicker(): Promise<string | null> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      const result = await puter.ui.showFontPicker();
      return result?.value ?? result?.fontName ?? result ?? null;
    } catch { /* fall through */ }
  }
  // Fallback: prompt
  return prompt('Enter a font name (e.g., Arial, Inter, monospace):')?.trim() || null;
}

// ─── puter.ui.socialShare() — Social Sharing ───

/**
 * Trigger the Puter-native social share interface.
 */
export async function socialShare(data: { title?: string; text?: string; url?: string }): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.socialShare(data);
      return;
    } catch { /* fall through */ }
  }
  // Fallback: Web Share API
  if ('share' in navigator) {
    try {
      await (navigator as any).share(data);
    } catch { /* user cancelled */ }
  }
}

// ─── puter.ui.getLanguage() — Locale ───

/**
 * Get the current Puter desktop language/locale code (e.g. "en", "fa", "de").
 * Returns the locale string, or undefined if Puter UI is unavailable.
 */
export async function getLanguage(): Promise<string | undefined> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      return await puter.ui.getLanguage();
    } catch { /* fall through */ }
  }
  return navigator.language?.split('-')[0] || undefined;
}

// ─── puter.ui.exit() — Application Exit ───

/**
 * Exit the current Puter application.
 * Only works inside the Puter desktop environment.
 */
export async function exitApp(): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.exit();
    } catch { /* ignore */ }
  }
}

// ─── puter.ui.authenticateWithPuter() — Auth ───

/**
 * Open a Puter authentication dialog to sign in or sign up.
 * Only works inside the Puter desktop environment.
 */
export async function authenticateWithPuter(): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.authenticateWithPuter();
    } catch { /* ignore */ }
  }
}

// ─── puter.ui.notify() — Desktop Notification ───

/**
 * Show a Puter-native desktop notification.
 * Falls back to the browser Notification API if Puter UI is unavailable.
 *
 * @example
 *   await notify({ title: 'Download Ready', text: 'Your file has been saved.' });
 */
export async function notify(options: NotifyOptions): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.notify({
        title: options.title || 'Retrai',
        text: options.text || '',
        icon: options.icon,
        timeout: options.timeout,
        onClick: options.onClick,
      });
      return;
    } catch {
      // Fall through to browser notification
    }
  }

  // Fallback: browser Notification API
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(options.title || 'Retrai', {
        body: options.text || '',
        icon: options.icon || '/icon-192.png',
      });
    } else if ('Notification' in window && Notification.permission !== 'denied') {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        new Notification(options.title || 'Retrai', {
          body: options.text || '',
          icon: options.icon || '/icon-192.png',
        });
      }
    }
  } catch {
    // Silently fail — notifications are non-critical
  }
}

// ─── puter.ui.contextMenu() — Right-Click Context Menu ───

/**
 * Show a Puter-native context menu at the current cursor position (or specified position).
 * Falls back to the browser's native context menu if Puter UI is unavailable.
 *
 * @example
 *   element.addEventListener('contextmenu', (e) => {
 *     e.preventDefault();
 *     showContextMenu({
 *       items: [
 *         { label: '✏️ Rename', action: () => rename() },
 *         '-',
 *         { label: '🗑️ Delete', action: () => del() },
 *       ],
 *     });
 *   });
 */
export async function showContextMenu(options: ContextMenuOptions): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.contextMenu({
        items: options.items,
        x: options.x,
        y: options.y,
      });
      return;
    } catch {
      // Fall through
    }
  }

  // Fallback: do nothing — the browser will show its own context menu unless
  // the caller prevents default, which they should only do when Puter UI is available.
  console.debug('[puterUI] contextMenu unavailable in non-Puter environment');
}

// ─── puter.ui.showOpenFilePicker() — Open File Dialog ───

/**
 * Open a Puter-native file picker dialog.
 * Returns the selected file(s) with their Puter FS paths (no upload/download needed).
 * Falls back to a browser <input type="file"> if Puter UI is unavailable.
 *
 * @example
 *   const [file] = await showOpenFilePicker({ accept: ['image/*'] });
 *   if (file) {
 *     const blob = await puter.fs.read(file.path);
 *     // ... handle file
 *   }
 */
export async function showOpenFilePicker(options: PickOptions = {}): Promise<FilePickerResult[]> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      const result = await puter.ui.showOpenFilePicker({
        accept: options.accept?.join(',') || '*/*',
        multiple: options.multiple || false,
      });

      if (!result) return [];

      // Normalize to array
      const files = Array.isArray(result) ? result : [result];
      return files.map((f: any) => ({
        path: f.path || f.name || '',
        name: f.name || f.path?.split('/').pop() || 'file',
        size: f.size,
        type: f.type || '',
      }));
    } catch {
      // Fall through
    }
  }

  // Fallback: browser file input
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (options.accept?.length) input.accept = options.accept.join(',');
    input.multiple = options.multiple || false;

    input.onchange = async () => {
      const files = Array.from(input.files || []);
      const results: FilePickerResult[] = files.map(f => ({
        path: f.name, // Browser files don't have Puter paths
        name: f.name,
        size: f.size,
        type: f.type,
      }));
      resolve(results);
    };

    input.oncancel = () => resolve([]);
    input.click();
  });
}

// ─── puter.ui.showSaveFilePicker() — Save File Dialog ───

/**
 * Open a Puter-native save file dialog.
 * Returns the selected Puter FS path where the file should be saved.
 * Falls back to browser download if Puter UI is unavailable.
 *
 * @example
 *   const file = await showSaveFilePicker({ suggestedName: 'notes.md' });
 *   if (file) {
 *     await puter.fs.write(file.path, content);
 *   }
 */
export async function showSaveFilePicker(options: PickOptions = {}): Promise<FilePickerResult | null> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      const result = await puter.ui.showSaveFilePicker({
        suggestedName: options.suggestedName,
      });

      if (!result) return null;

      return {
        path: result.path || result.name || '',
        name: result.name || result.path?.split('/').pop() || 'file',
      };
    } catch {
      // Fall through
    }
  }

  // Fallback: trigger a download (can't pick save location in browser)
  return options.suggestedName
    ? { path: options.suggestedName, name: options.suggestedName }
    : null;
}

// ─── puter.ui.showDirectoryPicker() — Directory Picker ───

/**
 * Open a Puter-native directory picker dialog.
 * Returns the selected directory's Puter FS path.
 * Falls back to a prompt if Puter UI is unavailable.
 *
 * @example
 *   const dir = await showDirectoryPicker();
 *   if (dir) {
 *     const entries = await puter.fs.readdir(dir.path);
 *   }
 */
export async function showDirectoryPicker(): Promise<FilePickerResult | null> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      const result = await puter.ui.showDirectoryPicker();
      if (!result) return null;

      return {
        path: result.path || '',
        name: result.name || result.path?.split('/').pop() || 'folder',
      };
    } catch {
      // Fall through
    }
  }

  // Fallback: prompt for path
  const path = prompt('Enter a Puter FS path (e.g., workspace/projects):');
  if (!path) return null;
  return { path: path.trim(), name: path.trim().split('/').pop() || 'folder' };
}

// ─── puter.ui.alert() — Native Alert Dialog ───

/**
 * Show a Puter-native alert dialog.
 * Falls back to the browser's built-in alert().
 */
export async function showAlert(message: string, title?: string): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.alert({ title: title || 'Retrai', text: message });
      return;
    } catch {
      // Fall through
    }
  }
  alert(message);
}

// ─── puter.ui.prompt() — Native Prompt Dialog ───

/**
 * Show a Puter-native prompt dialog and return the user's input.
 * Falls back to the browser's built-in prompt().
 */
export async function showPrompt(message: string, defaultValue?: string, title?: string): Promise<string | null> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      const result = await puter.ui.prompt({ title: title || 'Retrai', text: message, value: defaultValue });
      return result?.value ?? null;
    } catch {
      // Fall through
    }
  }
  return prompt(message, defaultValue);
}

// ─── puter.ui.setWindowTitle() — Window Title ───

/**
 * Set the Puter window title bar text.
 * Only works when running inside Puter's desktop environment.
 */
export async function setWindowTitle(title: string): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.setWindowTitle(title);
    } catch {
      // Silently fail
    }
  }
}

// ─── puter.ui.setMenubar() — Application Menubar ───

/**
 * Set the Puter application menubar.
 * Call once on load. Use a plain '-' string as a divider between menu items.
 * Supports infinite nesting via `items` arrays for submenus.
 * Only works when running inside Puter's desktop environment.
 *
 * @example
 *   await setMenubar({
 *     items: [
 *       { label: 'File', items: [
 *         { label: 'New', action: () => newDoc() },
 *         { label: 'Open', action: () => openDoc() },
 *         '-',
 *         { label: 'Exit', action: () => puter.ui.exit() },
 *       ]},
 *       { label: 'Edit', items: [
 *         { label: 'Undo', action: () => undo() },
 *         { label: 'Redo', action: () => redo() },
 *       ]},
 *     ]
 *   });
 */
export interface MenubarMenu {
  label: string;
  items: (MenubarItem | '-')[];
}

export interface MenubarItem {
  label?: string;
  icon?: string;
  disabled?: boolean;
  action?: () => void;
  items?: (MenubarItem | '-')[];
}

export interface MenubarOptions {
  items: MenubarMenu[];
}

export async function setMenubar(options: MenubarOptions): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.setMenubar({
        items: options.items,
      });
    } catch {
      // Silently fail — menubar is only relevant on puter.com
    }
  }
}

// ─── puter.ui.showSpinner() / hideSpinner() ───

/**
 * Show a Puter-native loading spinner overlay.
 */
export async function showSpinner(text?: string): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.showSpinner({ text: text || 'Loading...' });
    } catch { /* ignore */ }
  }
}

/**
 * Hide the Puter-native loading spinner overlay.
 */
export async function hideSpinner(): Promise<void> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      await puter.ui.hideSpinner();
    } catch { /* ignore */ }
  }
}

// ─── Event Types ───

/**
 * Represents an item passed to event handlers (onItemsOpened, onLaunchedWithItems).
 * Each item is typically a file or directory reference from the Puter filesystem.
 */
export interface OpenedItem {
  name: string;
  path: string;
  type?: string;
  size?: number;
  isDirectory?: boolean;
  [key: string]: unknown;
}

// ─── puter.ui.onItemsOpened() — Item Open Events ───

/**
 * Register a handler that fires when items (files/folders) are opened in the app.
 * Triggers on: drag-and-drop onto app, double-clicking an item, "Open With..." context menu.
 * NOT triggered by showOpenFilePicker().
 *
 * Returns an unsubscribe function to remove the handler.
 */
export function onItemsOpened(handler: (items: OpenedItem[]) => void): () => void {
  let unsubscribed = false;

  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      puter.ui.onItemsOpened((items: any) => {
        if (!unsubscribed) {
          const normalized = Array.isArray(items)
            ? items.map(normalizeOpenedItem)
            : [normalizeOpenedItem(items)];
          handler(normalized);
        }
      });
    } catch {
      console.warn('[puterUI] onItemsOpened unavailable');
    }
  }

  return () => { unsubscribed = true; };
}

/**
 * Normalize an opened item to a consistent OpenedItem shape.
 */
function normalizeOpenedItem(raw: any): OpenedItem {
  return {
    ...raw,
    name: raw.name || raw.path?.split('/').pop() || 'unknown',
    path: raw.path || raw.name || '',
    type: raw.type || raw.mimeType || '',
    size: raw.size || 0,
    isDirectory: raw.isDirectory || raw.is_dir || false,
  };
}

// ─── puter.ui.onLaunchedWithItems() — Launch-Time Items ───

/**
 * Register a callback that fires on launch if the app was opened with items
 * (via double-clicking an item or "Open With..." context menu).
 * The callback receives an array of opened items (files/directories).
 *
 * Returns an unsubscribe function to remove the callback.
 */
export function onLaunchedWithItems(handler: (items: OpenedItem[]) => void): () => void {
  let unsubscribed = false;

  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      puter.ui.onLaunchedWithItems((items: any) => {
        if (!unsubscribed) {
          const normalized = Array.isArray(items)
            ? items.map(normalizeOpenedItem)
            : [normalizeOpenedItem(items)];
          handler(normalized);
        }
      });
    } catch {
      console.warn('[puterUI] onLaunchedWithItems unavailable');
    }
  }

  return () => { unsubscribed = true; };
}

// ─── puter.ui.wasLaunchedWithItems() ───

/**
 * Check whether the app was launched to open one or more items.
 * Use this to determine whether to show an empty state or wait for items.
 * Returns false if Puter UI is unavailable.
 */
export async function wasLaunchedWithItems(): Promise<boolean> {
  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      return !!(await puter.ui.wasLaunchedWithItems());
    } catch {
      // Fall through
    }
  }
  return false;
}

// ─── puter.ui.onWindowClose() — Window Close Event ───

/**
 * Register a handler that fires when the window close button (X) is pressed.
 * NOT triggered when the app is closed programmatically via puter.exit().
 * The handler should call puter.exit() if the app should actually close after handling.
 *
 * Returns an unsubscribe function to remove the handler.
 */
export function onWindowClose(handler: () => void): () => void {
  let unsubscribed = false;

  if (isPuterUIAvailable()) {
    try {
      const puter = getPuter();
      puter.ui.onWindowClose(() => {
        if (!unsubscribed) {
          handler();
        }
      });
    } catch {
      console.warn('[puterUI] onWindowClose unavailable');
    }
  }

  return () => { unsubscribed = true; };
}
