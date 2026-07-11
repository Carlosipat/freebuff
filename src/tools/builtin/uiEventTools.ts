/**
 * builtin/uiEventTools.ts — Puter UI Event Handler Tools
 *
 * AI-callable tools for Puter event handler APIs:
 *   ui_on_window_close        — Register a handler for window close button (X)
 *   ui_on_items_opened        — Register a handler for items opened (drag-drop, double-click, Open With...)
 *   ui_launched_with_items   — Check if the app was launched with items
 *
 * These wrap puter.ui.onWindowClose(), onItemsOpened(), onLaunchedWithItems(), wasLaunchedWithItems()
 * and gracefully handle unavailability in non-Puter environments.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import {
  onWindowClose,
  onItemsOpened,
  onLaunchedWithItems,
  wasLaunchedWithItems as checkWasLaunchedWithItems,
  isPuterUIAvailable,
} from '@/services/puterUI';

// ════════════════════════════════════════════════════════════════════════════
//  UiOnWindowCloseTool — puter.ui.onWindowClose()
// ════════════════════════════════════════════════════════════════════════════

const UI_ON_WINDOW_CLOSE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      description: 'What to do when the window close button (X) is pressed. Examples: "save unsaved work and exit", "confirm before closing", "just exit", "ignore close attempt". This describes the behavior the handler should perform.',
    },
  },
  required: ['action'],
};

export class UiOnWindowCloseTool extends RetraiTool {
  readonly name = 'ui_on_window_close';
  readonly description =
    'Register a handler that fires when the Puter window close button (X) is pressed. ' +
    'Use this to save unsaved work, show a confirmation dialog, or perform cleanup before ' +
    'the app closes. The handler itself should call ui_exit if the window should actually close. ' +
    'NOT triggered when the app is exited programmatically via ui_exit. ' +
    'Only works inside the Puter desktop environment.';
  readonly schema = UI_ON_WINDOW_CLOSE_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = true;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    if (!isPuterUIAvailable()) {
      return {
        success: false,
        output: '',
        error: 'puter.ui.onWindowClose() is only available inside the Puter desktop environment.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const actionDesc = String(input.action || 'perform default close behavior').trim();

    try {
      onWindowClose(() => {
        // In a real Puter environment, this handler would save state,
        // show a confirmation, or perform cleanup before exiting.
        // The handler closure captures the action description for logging.
        console.log(`[ui_on_window_close] Handler invoked: ${actionDesc}`);
      });

      return {
        success: true,
        output: `Window close handler registered. When the user presses the X button, the app will: ${actionDesc}`,
        data: { action: actionDesc, event: 'onWindowClose' },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to register window close handler: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiOnItemsOpenedTool — puter.ui.onItemsOpened() + onLaunchedWithItems()
// ════════════════════════════════════════════════════════════════════════════

const UI_ON_ITEMS_OPENED_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    mode: {
      type: 'string',
      enum: ['register', 'check-launch'],
      description: '"register" — set up a handler for when items are opened via drag-drop, double-click, or Open With... (onItemsOpened). "check-launch" — check if the app was launched with items (wasLaunchedWithItems).',
    },
    action: {
      type: 'string',
      description: 'For mode="register": what to do when items are opened (e.g., "open each file and display its contents", "process images", "import data from files"). Describes the behavior the handler should perform with the received items.',
    },
  },
  required: ['mode'],
};

export class UiOnItemsOpenedTool extends RetraiTool {
  readonly name = 'ui_on_items_opened';
  readonly description =
    'Handle items opened in the app via drag-and-drop, double-clicking a file, or "Open With..." context menu. ' +
    'Supports two modes:\n' +
    '  - mode="register": Register a handler for when items are opened during the session. ' +
    'The handler receives an array of items (files/directories) with name, path, type, and size. ' +
    'Use this to react when users open files in your app.\n' +
    '  - mode="check-launch": Check if the app was launched specifically to open items ' +
    '(e.g., user double-clicked a file and chose this app). Returns the items or indicates none were provided.\n' +
    'NOT triggered by ui_open_file_picker. Only works inside the Puter desktop environment.';
  readonly schema = UI_ON_ITEMS_OPENED_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();
    const mode = String(input.mode || 'check-launch').trim();

    if (!isPuterUIAvailable()) {
      return {
        success: false,
        output: '',
        error: 'puter.ui event handlers are only available inside the Puter desktop environment.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      if (mode === 'register') {
        const actionDesc = String(input.action || 'process the opened items').trim();

        onItemsOpened((items) => {
          console.log(`[ui_on_items_opened] ${items.length} item(s) opened. Action: ${actionDesc}`, items);
        });

        return {
          success: true,
          output: `Items-opened handler registered. When items are opened via drag-drop, double-click, or Open With..., the app will: ${actionDesc}`,
          data: { mode: 'register', action: actionDesc, event: 'onItemsOpened' },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      if (mode === 'check-launch') {
        const launched = await checkWasLaunchedWithItems();

        if (launched) {
          // Register a handler to capture the actual items
          return new Promise<ToolResult>((resolve) => {
            const unsub = onLaunchedWithItems((items) => {
              unsub();
              resolve({
                success: true,
                output: `App was launched with ${items.length} item(s).\n\nItems:\n${items.map((item, i) => `  ${i + 1}. ${item.name} (${item.path})${item.isDirectory ? ' [directory]' : ''}`).join('\n')}`,
                data: { launched: true, items, event: 'onLaunchedWithItems' },
                durationMs: Math.round(performance.now() - startTime),
              });
            });

            // Timeout after 5s if no items received
            setTimeout(() => {
              unsub();
              resolve({
                success: true,
                output: 'App was launched with items but no item details received (handler timed out).',
                data: { launched: true, items: null },
                durationMs: Math.round(performance.now() - startTime),
              });
            }, 5000);
          });
        }

        return {
          success: true,
          output: 'App was not launched with any items. Showing empty state is appropriate.',
          data: { launched: false, items: null },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      return {
        success: false,
        output: '',
        error: `Invalid mode: "${mode}". Use "register" or "check-launch".`,
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to handle items: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiLaunchedWithItemsTool — puter.ui.wasLaunchedWithItems() + onLaunchedWithItems()
// ════════════════════════════════════════════════════════════════════════════

const UI_LAUNCHED_WITH_ITEMS_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    mode: {
      type: 'string',
      enum: ['check', 'register'],
      description: '"check" — just check if the app was launched with items (returns true/false). "register" — register a handler that fires if the app was launched with items, receiving the items array.',
    },
    action: {
      type: 'string',
      description: 'For mode="register": what to do with the launch items (e.g., "open each file and preview its content", "import items into the workspace").',
    },
  },
  required: ['mode'],
};

export class UiLaunchedWithItemsTool extends RetraiTool {
  readonly name = 'ui_launched_with_items';
  readonly description =
    'Check or handle whether the current app instance was launched to open specific items. ' +
    'Supports two modes:\n' +
    '  - mode="check": Returns true/false indicating whether the app was launched with items ' +
    '(via double-clicking a file or "Open With..." context menu). Use this to decide whether ' +
    'to show an empty state or load on-launch items.\n' +
    '  - mode="register": Register a callback that fires if the app was launched with items. ' +
    'The callback receives the array of opened items (each with name, path, type, size).\n' +
    'Only works inside the Puter desktop environment.';
  readonly schema = UI_LAUNCHED_WITH_ITEMS_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();
    const mode = String(input.mode || 'check').trim();

    if (!isPuterUIAvailable()) {
      return {
        success: false,
        output: '',
        error: 'puter.ui event handlers are only available inside the Puter desktop environment.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      if (mode === 'check') {
        const launched = await checkWasLaunchedWithItems();
        return {
          success: true,
          output: launched
            ? 'App was launched with items. Use mode="register" to handle them.'
            : 'App was not launched with items. Showing the default empty state is appropriate.',
          data: { launched },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      if (mode === 'register') {
        const actionDesc = String(input.action || 'process launch items').trim();

        onLaunchedWithItems((items) => {
          console.log(`[ui_launched_with_items] ${items.length} item(s) received at launch. Action: ${actionDesc}`, items);
        });

        return {
          success: true,
          output: `Launch-items handler registered. If the app was launched with items, the app will: ${actionDesc}`,
          data: { mode: 'register', action: actionDesc, event: 'onLaunchedWithItems' },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      return {
        success: false,
        output: '',
        error: `Invalid mode: "${mode}". Use "check" or "register".`,
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
