/**
 * builtin/uiNotificationTools.ts — Puter UI Notification Tools
 *
 * Wraps puter.ui.alert(), puter.ui.notify(), and puter.ui.prompt()
 * to let the AI display system notifications and dialogs in the Puter desktop.
 *
 * Tools:
 *   ui_alert   — Show a modal alert dialog with a message
 *   ui_notify  — Show a temporary notification toast
 *   ui_prompt  — Show a prompt dialog and return user input
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getPuter } from '@/services/puter';

// ════════════════════════════════════════════════════════════════════════════
//  UiAlertTool — puter.ui.alert()
// ════════════════════════════════════════════════════════════════════════════

const UI_ALERT_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    message: {
      type: 'string',
      description: 'The message to display in the alert dialog.',
    },
    title: {
      type: 'string',
      description: 'Optional title for the alert dialog (default: "Retrai").',
    },
    button: {
      type: 'string',
      description: 'Optional button label (default: "OK").',
    },
  },
  required: ['message'],
};

export class UiAlertTool extends RetraiTool {
  readonly name = 'ui_alert';
  readonly description =
    'Show a modal alert dialog to the user in the Puter desktop interface. ' +
    'Use this when you need to get the user\'s attention or display an important message ' +
    'that requires acknowledgment before continuing. The user must click a button to dismiss it.';
  readonly schema = UI_ALERT_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    if (!input.message) {
      return {
        success: false,
        output: '',
        error: 'Message is required for the alert dialog.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const puter = getPuter();
      await puter.ui.alert(String(input.message), {
        title: input.title ? String(input.title) : 'Retrai',
        button: input.button ? String(input.button) : 'OK',
      });

      return {
        success: true,
        output: `Alert displayed: "${String(input.message).slice(0, 100)}"`,
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to show alert: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiNotifyTool — puter.ui.notify()
// ════════════════════════════════════════════════════════════════════════════

const UI_NOTIFY_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    message: {
      type: 'string',
      description: 'The notification message to display.',
    },
    type: {
      type: 'string',
      description: 'Notification type: "info" (default), "success", "warning", or "error". Controls the icon and color.',
      enum: ['info', 'success', 'warning', 'error'],
    },
    title: {
      type: 'string',
      description: 'Optional notification title (default: "Retrai").',
    },
    timeout: {
      type: 'string',
      description: 'Auto-dismiss timeout in milliseconds (default: 5000). Set to "0" for persistent notifications.',
    },
  },
  required: ['message'],
};

export class UiNotifyTool extends RetraiTool {
  readonly name = 'ui_notify';
  readonly description =
    'Show a temporary notification toast in the Puter desktop interface. ' +
    'Use this to inform the user of task completion, status updates, or non-critical information. ' +
    'Notifications auto-dismiss after a few seconds. Supports info, success, warning, and error types.';
  readonly schema = UI_NOTIFY_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    if (!input.message) {
      return {
        success: false,
        output: '',
        error: 'Message is required for the notification.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const puter = getPuter();
      const type = String(input.type || 'info');
      const validTypes = ['info', 'success', 'warning', 'error'];
      const notifyType = validTypes.includes(type) ? type : 'info';
      const title = input.title ? String(input.title) : 'Retrai';

      await puter.ui.notify(String(input.message), {
        title,
        type: notifyType,
        timeout: input.timeout ? parseInt(String(input.timeout), 10) || 5000 : undefined,
      });

      const icon = notifyType === 'success' ? '✅' : notifyType === 'warning' ? '⚠️' : notifyType === 'error' ? '❌' : 'ℹ️';
      return {
        success: true,
        output: `${icon} ${notifyType} notification: "${String(input.message).slice(0, 100)}"`,
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to show notification: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiPromptTool — puter.ui.prompt()
// ════════════════════════════════════════════════════════════════════════════

const UI_PROMPT_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    message: {
      type: 'string',
      description: 'The prompt message/question to display to the user.',
    },
    title: {
      type: 'string',
      description: 'Optional title for the prompt dialog (default: "Retrai").',
    },
    default_value: {
      type: 'string',
      description: 'Optional default value pre-filled in the input field.',
    },
    placeholder: {
      type: 'string',
      description: 'Optional placeholder text for the input field.',
    },
  },
  required: ['message'],
};

export class UiPromptTool extends RetraiTool {
  readonly name = 'ui_prompt';
  readonly description =
    'Show a prompt dialog to collect user input via the Puter desktop interface. ' +
    'Use this when you need the user to provide text input — a value, answer, or confirmation. ' +
    'Returns the user\'s input as the result. If the user cancels, returns null.';
  readonly schema = UI_PROMPT_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    if (!input.message) {
      return {
        success: false,
        output: '',
        error: 'Message is required for the prompt dialog.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const puter = getPuter();
      const result = await puter.ui.prompt(String(input.message), {
        title: input.title ? String(input.title) : 'Retrai',
        defaultValue: input.default_value ? String(input.default_value) : undefined,
        placeholder: input.placeholder ? String(input.placeholder) : undefined,
      });

      if (result === null || result === undefined) {
        return {
          success: true,
          output: 'User cancelled the prompt dialog.',
          data: { value: null, cancelled: true },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const value = String(result);
      return {
        success: true,
        output: `User responded: "${value.slice(0, 200)}"`,
        data: { value, cancelled: false },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to show prompt: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
