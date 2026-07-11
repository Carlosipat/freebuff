/**
 * builtin/appConnectionTools.ts — Puter App Connection Tools
 *
 * AI-callable tools for inter-app communication via Puter.js AppConnection API.
 * Lets the AI launch other Puter apps, send messages between them, and close them.
 *
 * Tools:
 *   ui_launch_app     — Launch another Puter app and get a connection handle
 *   ui_post_message   — Send a message to a connected app
 *   ui_close_app      — Close a connected app
 *   ui_get_parent_app — Get the connection to the app that launched this one
 *   ui_list_apps      — List all active app connections
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getPuter } from '@/services/puter';
import * as appConnService from '@/services/appConnectionService';

// ════════════════════════════════════════════════════════════════════════════
//  UiLaunchAppTool — puter.ui.launchApp()
// ════════════════════════════════════════════════════════════════════════════

const UI_LAUNCH_APP_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    app_name: {
      type: 'string',
      description: 'The name/ID of the Puter app to launch (e.g., "retrai", "code-editor", "notes", "calculator", "child", or any installed app name).',
    },
    message: {
      type: 'string',
      description: 'Optional initial message to send to the launched app immediately after launch.',
    },
  },
  required: ['app_name'],
};

export class UiLaunchAppTool extends RetraiTool {
  readonly name = 'ui_launch_app';
  readonly description =
    'Launch another Puter app and establish a communication channel with it. ' +
    'Returns a connection ID that can be used with ui_post_message and ui_close_app. ' +
    'Use this when you need to delegate work to another app, open a specialized tool, ' +
    'or enable inter-app workflows. The launched app appears as a new window in Puter. ' +
    'If the target app uses the Puter.js SDK, you can send messages and receive responses. ' +
    'Example: launch a "traffic-light" app and send it color data, or launch "child" and send it instructions.';
  readonly schema = UI_LAUNCH_APP_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = true;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    const appName = String(input.app_name || '').trim();
    if (!appName) {
      return {
        success: false,
        output: '',
        error: 'app_name is required — specify the Puter app to launch (e.g., "code-editor", "child").',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const handle = await appConnService.launchApp(appName);
      const durationMs = Math.round(performance.now() - startTime);

      let output = [
        `✅ App "${appName}" launched successfully.`,
        `   Connection ID: ${handle.id}`,
        `   Uses SDK: ${handle.usesSDK ? 'Yes' : 'No (some features limited)'}`,
        '',
        `Use ui_post_message with connection_id="${handle.id}" to send messages.`,
        `Use ui_close_app with connection_id="${handle.id}" to close the app.`,
      ].join('\n');

      // If an initial message was provided, send it immediately
      if (input.message) {
        try {
          const sent = await appConnService.postMessage(handle.id, String(input.message));
          if (sent) {
            output += `\n\n📨 Initial message sent: "${String(input.message).slice(0, 100)}"`;
          } else {
            output += `\n\n⚠️ Could not send initial message (target may not use SDK or connection not ready).`;
          }
        } catch {
          output += `\n\n⚠️ Failed to send initial message.`;
        }
      }

      return {
        success: true,
        output,
        data: {
          connectionId: handle.id,
          appName: handle.appName,
          usesSDK: handle.usesSDK,
        },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to launch app "${appName}": ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiPostMessageTool — appConnection.postMessage()
// ════════════════════════════════════════════════════════════════════════════

const UI_POST_MESSAGE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    connection_id: {
      type: 'string',
      description: 'The connection ID returned from ui_launch_app or ui_get_parent_app.',
    },
    message: {
      type: 'string',
      description: 'The message to send. Can be any string or JSON string (will be parsed if valid JSON).',
    },
  },
  required: ['connection_id', 'message'],
};

export class UiPostMessageTool extends RetraiTool {
  readonly name = 'ui_post_message';
  readonly description =
    'Send a message to a connected app. The target app receives it via its AppConnection message handler. ' +
    'Messages can be plain text or JSON strings. If the message is valid JSON, it will be sent as a structured object. ' +
    'Use the connection_id returned from ui_launch_app or ui_get_parent_app. ' +
    'The target app must use the Puter.js SDK to receive messages.';
  readonly schema = UI_POST_MESSAGE_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = true;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    const connectionId = String(input.connection_id || '').trim();
    if (!connectionId) {
      return {
        success: false,
        output: '',
        error: 'connection_id is required — use the ID from ui_launch_app.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const messageStr = String(input.message || '').trim();
    if (!messageStr) {
      return {
        success: false,
        output: '',
        error: 'message is required — the content to send to the connected app.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const handle = appConnService.getHandle(connectionId);
    if (!handle) {
      return {
        success: false,
        output: '',
        error: `No active connection found with ID "${connectionId}". Use ui_launch_app to launch an app first, or ui_list_apps to see available connections.`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!handle.isOpen) {
      return {
        success: false,
        output: '',
        error: `Connection "${connectionId}" (${handle.appName}) is closed. Launch the app again with ui_launch_app.`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Parse as JSON if possible, otherwise send as plain string
    let payload: any = messageStr;
    try {
      payload = JSON.parse(messageStr);
    } catch {
      // Send as plain string — valid
    }

    try {
      const sent = await appConnService.postMessage(connectionId, payload);
      const durationMs = Math.round(performance.now() - startTime);

      if (!sent) {
        return {
          success: false,
          output: '',
          error: `Could not send message to "${handle.appName}". The app may not use the Puter.js SDK, or the connection may not be open.`,
          durationMs,
        };
      }

      return {
        success: true,
        output: `📨 Message sent to "${handle.appName}" (${connectionId}): "${messageStr.slice(0, 200)}"`,
        data: { connectionId, appName: handle.appName, sent: true },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to post message: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiCloseAppTool — appConnection.close()
// ════════════════════════════════════════════════════════════════════════════

const UI_CLOSE_APP_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    connection_id: {
      type: 'string',
      description: 'The connection ID of the app to close (from ui_launch_app or ui_list_apps).',
    },
  },
  required: ['connection_id'],
};

export class UiCloseAppTool extends RetraiTool {
  readonly name = 'ui_close_app';
  readonly description =
    'Close a connected app that was launched via ui_launch_app. ' +
    'Use the connection_id to specify which app to close. ' +
    'The app must have been launched by this Retrai instance. ' +
    'Use ui_list_apps to see all active connections with their IDs.';
  readonly schema = UI_CLOSE_APP_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = true;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    const connectionId = String(input.connection_id || '').trim();
    if (!connectionId) {
      return {
        success: false,
        output: '',
        error: 'connection_id is required — use the ID from ui_launch_app or ui_list_apps.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const handle = appConnService.getHandle(connectionId);
    if (!handle) {
      return {
        success: false,
        output: '',
        error: `No active connection found with ID "${connectionId}". Use ui_list_apps to see available connections.`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (!handle.isOpen) {
      return {
        success: false,
        output: '',
        error: `Connection "${connectionId}" (${handle.appName}) is already closed.`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const closed = await appConnService.closeApp(connectionId);
      const durationMs = Math.round(performance.now() - startTime);

      if (!closed) {
        return {
          success: false,
          output: '',
          error: `Failed to close "${handle.appName}". It may already be closed or you may not have permission.`,
          durationMs,
        };
      }

      return {
        success: true,
        output: `🗑️ App "${handle.appName}" (${connectionId}) closed successfully.`,
        data: { connectionId, appName: handle.appName, closed: true },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to close app: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiGetParentAppTool — puter.ui.parentApp()
// ════════════════════════════════════════════════════════════════════════════

const UI_GET_PARENT_APP_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class UiGetParentAppTool extends RetraiTool {
  readonly name = 'ui_get_parent_app';
  readonly description =
    'Check if this Retrai app was launched by another Puter app, and if so, get a connection to the parent. ' +
    'Returns the parent app connection details or indicates there is no parent. ' +
    'Use this when this Retrai instance is running as a child app that was launched by another app, ' +
    'and you need to communicate back to the parent via ui_post_message.';
  readonly schema = UI_GET_PARENT_APP_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const handle = await appConnService.getParentApp();
      const durationMs = Math.round(performance.now() - startTime);

      if (!handle) {
        return {
          success: true,
          output: 'No parent app found. This Retrai instance was not launched by another Puter app.',
          data: { hasParent: false },
          durationMs,
        };
      }

      return {
        success: true,
        output: [
          `📡 Parent app connection found:`,
          `   Connection ID: ${handle.id}`,
          `   Uses SDK: ${handle.usesSDK ? 'Yes' : 'No'}`,
          `   Connected since: ${new Date(handle.createdAt).toLocaleTimeString()}`,
          '',
          `Use ui_post_message with connection_id="${handle.id}" to send messages to the parent app.`,
          `The parent app can also send messages to Retrai, which you can handle.`,
        ].join('\n'),
        data: { hasParent: true, connectionId: handle.id, usesSDK: handle.usesSDK },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to get parent app: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiReadMessagesTool — read buffered messages from a connection
// ════════════════════════════════════════════════════════════════════════════

const UI_READ_MESSAGES_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    connection_id: {
      type: 'string',
      description: 'The connection ID to read messages from (from ui_launch_app, ui_get_parent_app, or ui_list_apps).',
    },
    clear: {
      type: 'string',
      description: 'If "false", keeps messages in the buffer after reading (default: "true", clears after reading).',
      enum: ['true', 'false'],
    },
  },
  required: ['connection_id'],
};

export class UiReadMessagesTool extends RetraiTool {
  readonly name = 'ui_read_messages';
  readonly description =
    'Read any messages that have been received from a connected app since the last time messages were read. ' +
    'Messages are buffered and returned as an array. By default the buffer is cleared after reading. ' +
    'Use this to receive responses after sending a message with ui_post_message, ' +
    'or to check if a child/parent app has sent any data. ' +
    'If no messages are available, returns an empty array.';
  readonly schema = UI_READ_MESSAGES_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    const connectionId = String(input.connection_id || '').trim();
    if (!connectionId) {
      return {
        success: false,
        output: '',
        error: 'connection_id is required — use the ID from ui_launch_app, ui_get_parent_app, or ui_list_apps.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const handle = appConnService.getHandle(connectionId);
    if (!handle) {
      return {
        success: false,
        output: '',
        error: `No active connection found with ID "${connectionId}".`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const clearBuffer = input.clear !== 'false';
    const messages = clearBuffer
      ? appConnService.readMessages(connectionId)
      : appConnService.peekMessages(connectionId);

    const durationMs = Math.round(performance.now() - startTime);

    if (messages.length === 0) {
      return {
        success: true,
        output: `No new messages from "${handle.appName}" (${connectionId}). Messages may not have arrived yet — try again later.`,
        data: { connectionId, messages: [], count: 0 },
        durationMs,
      };
    }

    const formatted = messages.map((msg: any, i: number) => {
      const str = typeof msg === 'object' ? JSON.stringify(msg, null, 2) : String(msg);
      const truncated = str.length > 2000 ? str.slice(0, 2000) + '\n... (truncated)' : str;
      return `[${i + 1}] ${truncated}`;
    }).join('\n\n');

    return {
      success: true,
      output: `📩 Received ${messages.length} message(s) from "${handle.appName}" (${connectionId}):\n\n${formatted}`,
      data: { connectionId, messages, count: messages.length },
      durationMs,
    };
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  UiListAppsTool — list active connections
// ════════════════════════════════════════════════════════════════════════════

const UI_LIST_APPS_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class UiListAppsTool extends RetraiTool {
  readonly name = 'ui_list_apps';
  readonly description =
    'List all active app connections managed by this Retrai session. ' +
    'Shows each connection\'s ID, app name, whether it uses the SDK, and whether it was launched or is the parent. ' +
    'Use this to find connection IDs for ui_post_message and ui_close_app.';
  readonly schema = UI_LIST_APPS_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    const connections = appConnService.listConnections();
    const durationMs = Math.round(performance.now() - startTime);

    if (connections.length === 0) {
      return {
        success: true,
        output: 'No active app connections. Use ui_launch_app to launch an app, or ui_get_parent_app to check for a parent.',
        data: { connections: [] },
        durationMs,
      };
    }

    const lines = connections.map((c, i) =>
      `  ${i + 1}. "${c.appName}" (ID: ${c.id})${c.isParent ? ' ← parent' : ''} | SDK: ${c.usesSDK ? '✅' : '❌'} | Open since: ${new Date(c.createdAt).toLocaleTimeString()}`
    );

    return {
      success: true,
      output: `Found ${connections.length} active connection(s):\n\n${lines.join('\n')}`,
      data: {
        connections: connections.map(c => ({
          connectionId: c.id,
          appName: c.appName,
          usesSDK: c.usesSDK,
          isParent: c.isParent,
        })),
      },
      durationMs,
    };
  }
}
