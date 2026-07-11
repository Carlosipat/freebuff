/**
 * builtin/uiPickerTools.ts — Puter File & Picker Dialog Tools
 *
 * AI-callable tools for Puter native file and selection dialogs:
 *   ui_open_file_picker    — Open a file picker dialog
 *   ui_save_file_picker    — Open a save file dialog
 *   ui_directory_picker    — Open a directory picker dialog
 *   ui_color_picker        — Show a color picker dialog
 *   ui_font_picker         — Show a font picker dialog
 *
 * These wrap puter.ui.showOpenFilePicker, showSaveFilePicker, showDirectoryPicker,
 * showColorPicker, and showFontPicker APIs with graceful fallbacks
 * for non-Puter environments.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { showOpenFilePicker, showSaveFilePicker, showDirectoryPicker, showColorPicker, showFontPicker, isPuterUIAvailable } from '@/services/puterUI';

// ════════════════════════════════════════════════════════════════════════════
//  UiOpenFilePickerTool — puter.ui.showOpenFilePicker()
// ════════════════════════════════════════════════════════════════════════════

const UI_OPEN_FILE_PICKER_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    accept: {
      type: 'string',
      description: 'Comma-separated list of accepted MIME types or file extensions (e.g. "image/*, .pdf, text/plain"). Default: "*/*".',
    },
    multiple: {
      type: 'string',
      description: 'Whether to allow selecting multiple files. "true" or "false" (default: "false").',
      enum: ['true', 'false'],
    },
  },
  required: [],
};

export class UiOpenFilePickerTool extends RetraiTool {
  readonly name = 'ui_open_file_picker';
  readonly description =
    'Open a native file picker dialog to select file(s) from the user\'s Puter cloud storage. ' +
    'Returns the selected file path(s) and name(s) that can be used with puter.fs operations. ' +
    'Use this when the user wants to select an existing file to work with. ' +
    'Supports optional accept filters (MIME types) and multi-file selection. ' +
    'In non-Puter environments, falls back to the browser file input dialog.';
  readonly schema = UI_OPEN_FILE_PICKER_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const accept = input.accept ? String(input.accept).split(',').map(s => s.trim()).filter(Boolean) : undefined;
      const multiple = input.multiple === 'true';

      const files = await showOpenFilePicker({ accept, multiple });

      if (files.length === 0) {
        return {
          success: true,
          output: 'User cancelled the file picker dialog. No file was selected.',
          data: { files: [], count: 0 },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const fileList = files.map(f => `  • ${f.name} (${f.path})${f.size ? ` — ${Math.round(f.size / 1024)} KB` : ''}`);
      return {
        success: true,
        output: [
          `Selected ${files.length} file(s):`,
          ...fileList,
          '',
          'Use the returned Puter FS paths to read, edit, or process these files.',
        ].join('\n'),
        data: { files, count: files.length },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to open file picker: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiSaveFilePickerTool — puter.ui.showSaveFilePicker()
// ════════════════════════════════════════════════════════════════════════════

const UI_SAVE_FILE_PICKER_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    suggested_name: {
      type: 'string',
      description: 'Suggested file name for the save dialog (e.g., "document.md", "image.png"). The user can change it.',
    },
  },
  required: [],
};

export class UiSaveFilePickerTool extends RetraiTool {
  readonly name = 'ui_save_file_picker';
  readonly description =
    'Open a native save file dialog to choose where to save a new file in Puter cloud storage. ' +
    'Returns the selected Puter FS path where the file should be saved. ' +
    'Use this before writing a file with file_write — it lets the user choose where to save. ' +
    'Provide a suggested_name to pre-fill the filename (the user can change it). ' +
    'In non-Puter environments, falls back to triggering a download.';
  readonly schema = UI_SAVE_FILE_PICKER_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const suggestedName = input.suggested_name ? String(input.suggested_name).trim() : undefined;
      const file = await showSaveFilePicker({ suggestedName });

      if (!file) {
        return {
          success: true,
          output: 'User cancelled the save file dialog. No save location was chosen.',
          data: { file: null, chosen: false },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      return {
        success: true,
        output: [
          `Save location chosen:`,
          `  Name: ${file.name}`,
          `  Path: ${file.path}`,
          '',
          'Use file_write with this path to save the content.',
        ].join('\n'),
        data: { file: { name: file.name, path: file.path }, chosen: true },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to open save file dialog: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiDirectoryPickerTool — puter.ui.showDirectoryPicker()
// ════════════════════════════════════════════════════════════════════════════

const UI_DIRECTORY_PICKER_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class UiDirectoryPickerTool extends RetraiTool {
  readonly name = 'ui_directory_picker';
  readonly description =
    'Open a native directory picker dialog to select a folder from the user\'s Puter cloud storage. ' +
    'Returns the selected directory path that can be used with file_list to browse contents, ' +
    'or with file_write to create files inside it. ' +
    'Use this when the user wants to work with an entire folder or project directory. ' +
    'In non-Puter environments, falls back to a text prompt for the path.';
  readonly schema = UI_DIRECTORY_PICKER_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const dir = await showDirectoryPicker();

      if (!dir) {
        return {
          success: true,
          output: 'User cancelled the directory picker dialog. No directory was selected.',
          data: { directory: null, chosen: false },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      return {
        success: true,
        output: [
          `Directory selected:`,
          `  Name: ${dir.name}`,
          `  Path: ${dir.path}`,
          '',
          'Use file_list with this path to browse contents, or file_write to create files inside it.',
        ].join('\n'),
        data: { directory: { name: dir.name, path: dir.path }, chosen: true },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to open directory picker: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiColorPickerTool — puter.ui.showColorPicker()
// ════════════════════════════════════════════════════════════════════════════

const UI_COLOR_PICKER_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class UiColorPickerTool extends RetraiTool {
  readonly name = 'ui_color_picker';
  readonly description =
    'Show a native color picker dialog and return the selected hex color value (e.g. "#ff6600"). ' +
    'Use this when customizing a theme, choosing a highlight color, or any scenario where the user ' +
    'needs to pick a color visually. Returns null if the user cancels. ' +
    'In non-Puter environments, falls back to a text prompt asking for a hex color.';
  readonly schema = UI_COLOR_PICKER_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const color = await showColorPicker();

      if (!color) {
        return {
          success: true,
          output: 'User cancelled the color picker. No color was selected.',
          data: { color: null, chosen: false },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      return {
        success: true,
        output: `Color selected: ${color}`,
        data: { color, chosen: true },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to show color picker: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiFontPickerTool — puter.ui.showFontPicker()
// ════════════════════════════════════════════════════════════════════════════

const UI_FONT_PICKER_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class UiFontPickerTool extends RetraiTool {
  readonly name = 'ui_font_picker';
  readonly description =
    'Show a native font picker dialog and return the selected font family name (e.g. "Arial", "Inter"). ' +
    'Use this when the user wants to choose a font for a document, design, or UI customization. ' +
    'Returns null if the user cancels. ' +
    'In non-Puter environments, falls back to a text prompt asking for a font name.';
  readonly schema = UI_FONT_PICKER_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const font = await showFontPicker();

      if (!font) {
        return {
          success: true,
          output: 'User cancelled the font picker. No font was selected.',
          data: { font: null, chosen: false },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      return {
        success: true,
        output: `Font selected: "${font}"`,
        data: { font, chosen: true },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to show font picker: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
