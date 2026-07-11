/**
 * builtin/uiWindowTools.ts — Puter Window Management Tools
 *
 * AI-callable tools for controlling Puter desktop window properties:
 *   ui_set_window_title   — Set the window title bar text
 *   ui_set_window_size    — Set window dimensions (width, height)
 *   ui_set_window_position — Set window position on desktop (x, y)
 *
 * These use puter.ui.setWindow* APIs and gracefully handle
 * unavailability (non-Puter environments).
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import {
  setWindowTitle,
  setWindowSize,
  setWindowPosition,
  setWindowWidth,
  setWindowHeight,
  setWindowX,
  setWindowY,
} from '@/services/puterUI';
import { isPuterUIAvailable } from '@/services/puterUI';

// ════════════════════════════════════════════════════════════════════════════
//  UiSetWindowTitleTool — puter.ui.setWindowTitle()
// ════════════════════════════════════════════════════════════════════════════

const UI_SET_WINDOW_TITLE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'The new window title to display in the title bar.',
    },
  },
  required: ['title'],
};

export class UiSetWindowTitleTool extends RetraiTool {
  readonly name = 'ui_set_window_title';
  readonly description =
    'Set the Puter desktop window title bar text. ' +
    'Use this to update the window title dynamically — for example, to reflect the current document name, ' +
    'task status, or active conversation. Only works inside the Puter desktop environment. ' +
    'Non-Puter environments silently ignore this call.';
  readonly schema = UI_SET_WINDOW_TITLE_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    if (!isPuterUIAvailable()) {
      return {
        success: false,
        output: '',
        error: 'puter.ui is not available in this environment. Window title control requires Puter desktop.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const title = String(input.title || '').trim();
    if (!title) {
      return {
        success: false,
        output: '',
        error: 'title is required — the text to display in the window title bar.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      await setWindowTitle(title);
      return {
        success: true,
        output: `Window title set to: "${title}"`,
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to set window title: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiSetWindowSizeTool — puter.ui.setWindowSize() / setWindowWidth / setWindowHeight
// ════════════════════════════════════════════════════════════════════════════

const UI_SET_WINDOW_SIZE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    width: {
      type: 'string',
      description: 'Window width in pixels. Provide a number as a string (e.g. "800", "1024").',
    },
    height: {
      type: 'string',
      description: 'Window height in pixels. Provide a number as a string (e.g. "600", "768").',
    },
  },
  required: [],
};

export class UiSetWindowSizeTool extends RetraiTool {
  readonly name = 'ui_set_window_size';
  readonly description =
    'Set the Puter window dimensions (width and/or height) in pixels. ' +
    'If only width is provided, sets only the width. If only height is provided, sets only the height. ' +
    'If both are provided, sets both dimensions. ' +
    'Only works inside the Puter desktop environment.';
  readonly schema = UI_SET_WINDOW_SIZE_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    if (!isPuterUIAvailable()) {
      return {
        success: false,
        output: '',
        error: 'puter.ui is not available. Window size control requires Puter desktop.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const width = input.width ? parseInt(String(input.width), 10) : NaN;
    const height = input.height ? parseInt(String(input.height), 10) : NaN;

    if (isNaN(width) && isNaN(height)) {
      return {
        success: false,
        output: '',
        error: 'Provide at least one of: width (pixels), height (pixels). Example: width="800", height="600".',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const changes: string[] = [];

    try {
      if (!isNaN(width) && !isNaN(height)) {
        await setWindowSize(width, height);
        changes.push(`width: ${width}, height: ${height}`);
      } else if (!isNaN(width)) {
        await setWindowWidth(width);
        changes.push(`width: ${width}`);
      } else if (!isNaN(height)) {
        await setWindowHeight(height);
        changes.push(`height: ${height}`);
      }

      return {
        success: true,
        output: `Window size updated: ${changes.join(', ')}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to set window size: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiSetWindowPositionTool — puter.ui.setWindowPosition() / setWindowX / setWindowY
// ════════════════════════════════════════════════════════════════════════════

const UI_SET_WINDOW_POSITION_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    x: {
      type: 'string',
      description: 'Horizontal position in pixels from the left edge of the desktop. Provide a number as a string.',
    },
    y: {
      type: 'string',
      description: 'Vertical position in pixels from the top edge of the desktop. Provide a number as a string.',
    },
  },
  required: [],
};

export class UiSetWindowPositionTool extends RetraiTool {
  readonly name = 'ui_set_window_position';
  readonly description =
    'Set the Puter window position on the desktop (x and/or y coordinates). ' +
    'If only x is provided, sets only the horizontal position. ' +
    'If only y is provided, sets only the vertical position. ' +
    'If both are provided, sets both coordinates. ' +
    'Only works inside the Puter desktop environment.';
  readonly schema = UI_SET_WINDOW_POSITION_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    if (!isPuterUIAvailable()) {
      return {
        success: false,
        output: '',
        error: 'puter.ui is not available. Window position control requires Puter desktop.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const x = input.x ? parseInt(String(input.x), 10) : NaN;
    const y = input.y ? parseInt(String(input.y), 10) : NaN;

    if (isNaN(x) && isNaN(y)) {
      return {
        success: false,
        output: '',
        error: 'Provide at least one of: x (pixels from left), y (pixels from top). Example: x="100", y="50".',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const changes: string[] = [];

    try {
      if (!isNaN(x) && !isNaN(y)) {
        await setWindowPosition(x, y);
        changes.push(`x: ${x}, y: ${y}`);
      } else if (!isNaN(x)) {
        await setWindowX(x);
        changes.push(`x: ${x}`);
      } else if (!isNaN(y)) {
        await setWindowY(y);
        changes.push(`y: ${y}`);
      }

      return {
        success: true,
        output: `Window position updated: ${changes.join(', ')}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to set window position: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
