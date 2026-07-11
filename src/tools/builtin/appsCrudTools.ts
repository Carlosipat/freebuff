/**
 * builtin/appsCrudTools.ts — Puter Apps CRUD Tools
 *
 * AI-callable tools for managing Puter apps:
 *   apps_create  — Create a new application
 *   apps_list    — List all applications
 *   apps_delete  — Delete an application
 *   apps_update  — Update application settings
 *
 * These complement the existing app_info tool (get, users).
 * Together they cover the full puter.apps API.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getPuter } from '@/services/puter';

// ════════════════════════════════════════════════════════════════════════════
//  AppsListTool — puter.apps.list()
// ════════════════════════════════════════════════════════════════════════════

const APPS_LIST_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

// ════════════════════════════════════════════════════════════════════════════
//  AppsCreateTool — puter.apps.create()
// ════════════════════════════════════════════════════════════════════════════

const APPS_CREATE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    name: {
      type: 'string',
      description: 'The name for the new application. Must be unique across Puter. Use lowercase letters, numbers, and hyphens.',
    },
    title: {
      type: 'string',
      description: 'Human-readable display title for the app.',
    },
    description: {
      type: 'string',
      description: 'A short description of what the app does.',
    },
    icon: {
      type: 'string',
      description: 'Icon URL or data URL for the app icon.',
    },
    index_url: {
      type: 'string',
      description: 'The URL the app loads when launched. Must start with http:// or https://.',
    },
    maximize_on_start: {
      type: 'string',
      description: 'Set to "true" to maximize the app window on launch.',
      enum: ['true', 'false'],
    },
    background: {
      type: 'string',
      description: 'Set to "true" if the app runs in the background.',
      enum: ['true', 'false'],
    },
    filetype_associations: {
      type: 'string',
      description: 'Comma-separated file type associations (e.g. ".txt, image/png, .pdf").',
    },
    dedupe_name: {
      type: 'string',
      description: 'Set to "true" to auto-deduplicate the name if collision occurs.',
      enum: ['true', 'false'],
    },
  },
  required: ['name'],
};

export class AppsCreateTool extends RetraiTool {
  readonly name = 'apps_create';
  readonly description =
    'Create a new Puter application. ' +
    'Requires a unique app name (lowercase, hyphens allowed). ' +
    'Optionally set title, description, icon, index URL, window behavior, ' +
    'background mode, and file type associations. ' +
    'Use apps_list to see existing apps and avoid naming conflicts. ' +
    'This tool requires user confirmation before executing.';
  readonly schema = APPS_CREATE_SCHEMA;
  readonly category = 'apps';
  readonly requiresConfirmation = true;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();
    const name = String(input.name || '').trim();

    if (!name) {
      return {
        success: false,
        output: '',
        error: 'name is required — the unique name for the new application.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const puter = getPuter();
      if (typeof puter.apps?.create !== 'function') {
        return {
          success: false,
          output: '',
          error: 'puter.apps.create() is not available.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const payload: Record<string, unknown> = { name };
      if (input.title) payload.title = String(input.title);
      if (input.description) payload.description = String(input.description);
      if (input.icon) payload.icon = String(input.icon);
      if (input.index_url) payload.index_url = String(input.index_url);
      if (input.maximize_on_start !== undefined) payload.maximize_on_start = input.maximize_on_start === 'true';
      if (input.background !== undefined) payload.background = input.background === 'true';
      if (input.filetype_associations) {
        const ftStr = String(input.filetype_associations);
        payload.filetype_associations = ftStr.split(',').map((s: string) => s.trim()).filter(Boolean);
      }
      if (input.dedupe_name !== undefined) payload.dedupe_name = input.dedupe_name === 'true';

      const app = await puter.apps.create(payload);

      return {
        success: true,
        output: [
          `✅ Application "${name}" created successfully!`,
          app.index_url ? `  URL: ${app.index_url}` : '',
          app.title ? `  Title: ${app.title}` : '',
          '',
          'Use app_info action="get" to see full details, or apps_update to modify settings.',
        ].filter(Boolean).join('\n'),
        data: { appName: name, app },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to create app "${name}": ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  AppsListTool — puter.apps.list()
// ════════════════════════════════════════════════════════════════════════════

export class AppsListTool extends RetraiTool {
  readonly name = 'apps_list';
  readonly description =
    'List all Puter applications created by the current user. ' +
    'Returns an array of app objects with name, title, description, icon, ' +
    'index URL, creation date, and other metadata for each app. ' +
    'Use this to get an overview of all apps, find an app name for use with app_info, ' +
    'apps_delete, or apps_update.';
  readonly schema = APPS_LIST_SCHEMA;
  readonly category = 'apps';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const puter = getPuter();
      if (typeof puter.apps?.list !== 'function') {
        return {
          success: false,
          output: '',
          error: 'puter.apps.list() is not available.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const apps = await puter.apps.list();
      if (!Array.isArray(apps) || apps.length === 0) {
        return {
          success: true,
          output: 'No applications found. Create one with app_info action="create".',
          data: { apps: [], count: 0 },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const lines = apps.map((app: any, i: number) => {
        const parts = [
          `${i + 1}. ${app.name}`,
          app.title && app.title !== app.name ? ` (${app.title})` : '',
          app.index_url ? ` — ${app.index_url}` : '',
        ];
        return parts.join('');
      });

      return {
        success: true,
        output: [
          `Applications (${apps.length} total):`,
          '',
          ...lines,
          '',
          'Use app_info action="get" to see details for a specific app.',
        ].join('\n'),
        data: { apps: apps.map((a: any) => ({ name: a.name, title: a.title, index_url: a.index_url })), count: apps.length },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to list apps: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  AppsDeleteTool — puter.apps.delete()
// ════════════════════════════════════════════════════════════════════════════

const APPS_DELETE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    app_name: {
      type: 'string',
      description: 'The name of the application to delete. Use apps_list to find available apps.',
    },
  },
  required: ['app_name'],
};

export class AppsDeleteTool extends RetraiTool {
  readonly name = 'apps_delete';
  readonly description =
    'Delete a Puter application permanently. ' +
    'This removes the app and all its associated data. This action CANNOT be undone. ' +
    'Use apps_list first to see available apps and confirm the exact app name. ' +
    'This tool requires user confirmation before executing.';
  readonly schema = APPS_DELETE_SCHEMA;
  readonly category = 'apps';
  readonly requiresConfirmation = true;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();
    const appName = String(input.app_name || '').trim();

    if (!appName) {
      return {
        success: false,
        output: '',
        error: 'app_name is required — the name of the app to delete.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const puter = getPuter();
      if (typeof puter.apps?.delete !== 'function') {
        return {
          success: false,
          output: '',
          error: 'puter.apps.delete() is not available.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      await puter.apps.delete(appName);

      return {
        success: true,
        output: `🗑️ Application "${appName}" has been deleted permanently.`,
        data: { appName, deleted: true },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to delete app "${appName}": ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  AppsUpdateTool — puter.apps.update()
// ════════════════════════════════════════════════════════════════════════════

const APPS_UPDATE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    app_name: {
      type: 'string',
      description: 'The name of the application to update. Use apps_list to find available apps.',
    },
    title: {
      type: 'string',
      description: 'New human-readable title for the app. Set to "" (empty string) to clear.',
    },
    description: {
      type: 'string',
      description: 'New description for the app. Set to "" to clear.',
    },
    icon: {
      type: 'string',
      description: 'New icon data URL or URL for the app. Set to "" to clear.',
    },
    index_url: {
      type: 'string',
      description: 'New index page URL. Must start with http:// or https://.',
    },
    maximize_on_start: {
      type: 'boolean',
      description: 'Whether to maximize on launch (true/false).',
    },
    background: {
      type: 'boolean',
      description: 'Whether the app runs in the background (true/false).',
    },
    filetype_associations: {
      type: 'string',
      description: 'Comma-separated file types (e.g. ".txt, image/png, .pdf"). Use "" to clear.',
    },
    dedupe_name: {
      type: 'boolean',
      description: 'Whether to auto-deduplicate the name if collision occurs.',
    },
  },
  required: ['app_name'],
};

export class AppsUpdateTool extends RetraiTool {
  readonly name = 'apps_update';
  readonly description =
    'Update settings for an existing Puter application. ' +
    'You can change the title, description, icon, index URL, maximize behavior, ' +
    'background mode, and file type associations. ' +
    'Use app_info action="get" to see current settings before updating. ' +
    'Only provide the fields you want to change — omitted fields stay unchanged.';
  readonly schema = APPS_UPDATE_SCHEMA;
  readonly category = 'apps';
  readonly requiresConfirmation = true;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();
    const appName = String(input.app_name || '').trim();

    if (!appName) {
      return {
        success: false,
        output: '',
        error: 'app_name is required — the name of the app to update.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const puter = getPuter();
      if (typeof puter.apps?.update !== 'function') {
        return {
          success: false,
          output: '',
          error: 'puter.apps.update() is not available.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      // Build the update payload — only include provided fields
      const payload: Record<string, unknown> = { name: appName };

      if (input.title !== undefined) payload.title = String(input.title);
      if (input.description !== undefined) payload.description = String(input.description);
      if (input.icon !== undefined) payload.icon = String(input.icon);
      if (input.index_url !== undefined) payload.index_url = String(input.index_url);
      if (input.maximize_on_start !== undefined) payload.maximize_on_start = Boolean(input.maximize_on_start);
      if (input.background !== undefined) payload.background = Boolean(input.background);
      if (input.filetype_associations !== undefined) {
        const ftStr = String(input.filetype_associations).trim();
        payload.filetype_associations = ftStr ? ftStr.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
      }
      if (input.dedupe_name !== undefined) payload.dedupe_name = Boolean(input.dedupe_name);

      await puter.apps.update(payload);

      const changedFields = Object.keys(payload).filter(k => k !== 'name').join(', ');

      return {
        success: true,
        output: `✅ Application "${appName}" updated. Changed fields: ${changedFields}`,
        data: { appName, updated: true, fields: Object.keys(payload).filter(k => k !== 'name') },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to update app "${appName}": ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
