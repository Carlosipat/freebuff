/**
 * builtin/uiDesktopTools.ts — Puter Desktop System Integration Tools
 *
 * AI-callable tools for Puter desktop environment operations:
 *   ui_set_menubar          — Customize the application menubar
 *   ui_show_spinner         — Show a loading spinner overlay
 *   ui_hide_spinner         — Hide the loading spinner overlay
 *   ui_social_share         — Trigger the social share interface
 *   ui_get_language         — Get the current desktop locale/language code
 *   ui_exit                 — Exit the application (confirmation required)
 *   ui_authenticate         — Open Puter authentication dialog
 *
 * These wrap puter.ui.* APIs and gracefully handle unavailability
 * in non-Puter environments.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import {
  setMenubar,
  showSpinner,
  hideSpinner,
  socialShare,
  getLanguage,
  exitApp,
  authenticateWithPuter,
  isPuterUIAvailable,
} from '@/services/puterUI';

// ════════════════════════════════════════════════════════════════════════════
//  UiSetMenubarTool — puter.ui.setMenubar()
// ════════════════════════════════════════════════════════════════════════════

const UI_SET_MENUBAR_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    menus: {
      type: 'string',
      description: 'JSON array of menu objects. Each menu has a "label" and "items" array. Items can have "label", "action" (string description), "icon", "disabled", and nested "items" for submenus. Use "-" string for dividers. Example: [{"label":"File","items":[{"label":"New","action":"create a new document"},{"label":"Exit","action":"exit app"}]}]',
    },
  },
  required: ['menus'],
};

export class UiSetMenubarTool extends RetraiTool {
  readonly name = 'ui_set_menubar';
  readonly description =
    'Set the Puter application menubar with custom menus and items. ' +
    'Use this to provide a native desktop menu experience. Each menu can have items with labels, ' +
    'actions (described as strings for logging), icons, and nested submenus. ' +
    'Use "-" as an item placeholder for a divider line. ' +
    'Only works inside the Puter desktop environment. ' +
    'Example: menus=\'[{"label":"File","items":[{"label":"New Document","action":"create new file"},{"label":"Exit","action":"exit the app"}]}]\'';
  readonly schema = UI_SET_MENUBAR_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    if (!isPuterUIAvailable()) {
      return {
        success: false,
        output: '',
        error: 'puter.ui is not available. Menubar customization requires Puter desktop.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!input.menus) {
      return {
        success: false,
        output: '',
        error: 'menus is required — provide a JSON array of menu objects with label and items.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    let parsedMenus: any[];
    try {
      parsedMenus = JSON.parse(String(input.menus));
      if (!Array.isArray(parsedMenus)) throw new Error('Must be an array');
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Invalid menus JSON: ${err?.message || 'Parse error'}. Example: [{"label":"File","items":[{"label":"New","action":"create"}]}]`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      await setMenubar({ items: parsedMenus });
      const menuCount = parsedMenus.length;
      const totalItems = parsedMenus.reduce((sum: number, m: any) => sum + (m.items?.length || 0), 0);
      return {
        success: true,
        output: `Menubar updated: ${menuCount} menu(s) with ${totalItems} total item(s).`,
        data: { menus: parsedMenus.map((m: any) => ({ label: m.label, itemCount: m.items?.length || 0 })) },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to set menubar: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiShowSpinnerTool — puter.ui.showSpinner()
// ════════════════════════════════════════════════════════════════════════════

const UI_SHOW_SPINNER_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    text: {
      type: 'string',
      description: 'Optional text to display alongside the spinner (e.g. "Processing...", "Downloading...").',
    },
  },
  required: [],
};

export class UiShowSpinnerTool extends RetraiTool {
  readonly name = 'ui_show_spinner';
  readonly description =
    'Show a Puter-native loading spinner overlay with optional text. ' +
    'Use this to indicate an ongoing operation (processing, downloading, computing). ' +
    'Remember to call ui_hide_spinner when the operation completes. ' +
    'Only works inside the Puter desktop environment — silently ignored elsewhere.';
  readonly schema = UI_SHOW_SPINNER_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    if (!isPuterUIAvailable()) {
      return {
        success: true,
        output: 'Puter UI not available — spinner would not display, but operation can still proceed.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const text = input.text ? String(input.text).trim() : undefined;
      await showSpinner(text);
      return {
        success: true,
        output: text ? `Spinner shown with text: "${text}"` : 'Spinner shown.',
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to show spinner: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiHideSpinnerTool — puter.ui.hideSpinner()
// ════════════════════════════════════════════════════════════════════════════

const UI_HIDE_SPINNER_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class UiHideSpinnerTool extends RetraiTool {
  readonly name = 'ui_hide_spinner';
  readonly description =
    'Hide the Puter-native loading spinner overlay that was shown with ui_show_spinner. ' +
    'Always call this after the operation completes to restore the normal UI. ' +
    'Only works inside the Puter desktop environment — silently ignored elsewhere.';
  readonly schema = UI_HIDE_SPINNER_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    if (!isPuterUIAvailable()) {
      return {
        success: true,
        output: 'Puter UI not available — nothing to hide.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      await hideSpinner();
      return {
        success: true,
        output: 'Spinner hidden.',
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to hide spinner: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiSocialShareTool — puter.ui.socialShare()
// ════════════════════════════════════════════════════════════════════════════

const UI_SOCIAL_SHARE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Optional share title (e.g. "Check this out!").',
    },
    text: {
      type: 'string',
      description: 'Optional share description or message text.',
    },
    url: {
      type: 'string',
      description: 'Optional URL to share (e.g. "https://example.com").',
    },
  },
  required: [],
};

export class UiSocialShareTool extends RetraiTool {
  readonly name = 'ui_social_share';
  readonly description =
    'Trigger the Puter-native social share interface to share content via system sharing, ' +
    'messaging apps, email, or social media. Provide a title, text description, and/or URL. ' +
    'At least one field should be provided for a meaningful share. ' +
    'In non-Puter environments, falls back to the browser Web Share API if available.';
  readonly schema = UI_SOCIAL_SHARE_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    const data: { title?: string; text?: string; url?: string } = {};
    if (input.title) data.title = String(input.title);
    if (input.text) data.text = String(input.text);
    if (input.url) data.url = String(input.url);

    if (!data.title && !data.text && !data.url) {
      return {
        success: false,
        output: '',
        error: 'Provide at least one of: title, text, or url — nothing meaningful to share.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      await socialShare(data);
      return {
        success: true,
        output: 'Share interface opened successfully.',
        data: { shared: data },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to share: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiGetLanguageTool — puter.ui.getLanguage()
// ════════════════════════════════════════════════════════════════════════════

const UI_GET_LANGUAGE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class UiGetLanguageTool extends RetraiTool {
  readonly name = 'ui_get_language';
  readonly description =
    'Get the current Puter desktop language/locale code (e.g. "en", "fa", "de", "zh"). ' +
    'Use this when you need to adapt content, display language-appropriate formatting, ' +
    'or respond in the user\'s preferred language. ' +
    'In non-Puter environments, returns the browser language setting.';
  readonly schema = UI_GET_LANGUAGE_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const locale = await getLanguage();
      return {
        success: true,
        output: locale
          ? `Desktop language: "${locale}"`
          : 'Could not determine the desktop language.',
        data: { locale: locale || null },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to get language: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiExitTool — puter.ui.exit() — requires confirmation!
// ════════════════════════════════════════════════════════════════════════════

const UI_EXIT_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class UiExitTool extends RetraiTool {
  readonly name = 'ui_exit';
  readonly description =
    'Exit the current Retrai application and close its window in the Puter desktop environment. ' +
    'This will terminate the app immediately. Only use when the user explicitly asks to ' +
    'close or exit the application. This tool requires user confirmation before executing.';
  readonly schema = UI_EXIT_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = true;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    if (!isPuterUIAvailable()) {
      return {
        success: false,
        output: '',
        error: 'puter.ui.exit() is only available inside the Puter desktop environment.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      await exitApp();
      return {
        success: true,
        output: 'Application exit triggered.',
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to exit app: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiAuthenticateTool — puter.ui.authenticateWithPuter()
// ════════════════════════════════════════════════════════════════════════════

const UI_AUTHENTICATE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class UiAuthenticateTool extends RetraiTool {
  readonly name = 'ui_authenticate';
  readonly description =
    'Open a Puter authentication dialog for the user to sign in or sign up. ' +
    'Use this when the user needs to authenticate with Puter (e.g., to access premium features, ' +
    'increase their quota, or link their account). ' +
    'Only works inside the Puter desktop environment.';
  readonly schema = UI_AUTHENTICATE_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    if (!isPuterUIAvailable()) {
      return {
        success: false,
        output: '',
        error: 'puter.ui.authenticateWithPuter() is only available inside the Puter desktop environment.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      await authenticateWithPuter();
      return {
        success: true,
        output: 'Authentication dialog opened.',
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to open authentication dialog: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
