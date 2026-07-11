/**
 * builtin/hostingTool.ts — Puter Static Site Hosting Tool
 *
 * Wraps the puter.hosting API to let the AI deploy, list, get, update,
 * and delete static sites on Puter's hosting platform ([name].puter.site).
 *
 * Tool name: hosting
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { getPuter } from '@/services/puter';

// ─── Input/Output types ───

export type HostingInput = {
  /** Operation to perform */
  action: 'create' | 'list' | 'get' | 'update' | 'delete';
  /** Subdomain name for the site (e.g., "my-app" → my-app.puter.site) */
  subdomain?: string;
  /** Path to the directory on Puter FS to deploy (for create/update) */
  path?: string;
};

export type HostingOutput = {
  action: string;
  subdomain?: string;
  url?: string;
  details?: any;
  sites?: any[];
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      description: 'Operation: "create" (deploy a new site), "list" (list all deployments), "get" (get deployment details), "update" (update deployment content), "delete" (remove a deployment).',
      enum: ['create', 'list', 'get', 'update', 'delete'],
    },
    subdomain: {
      type: 'string',
      description: 'Subdomain name — the site will be available at [name].puter.site. Required for create, get, update, delete. Example: "my-app" → my-app.puter.site.',
    },
    path: {
      type: 'string',
      description: 'Path to the deployed directory on Puter FS (relative to Puter drive root). Required for create and update. Example: "myproject/dist" or "my-site".',
    },
  },
  required: ['action'],
};

// ─── Tool ───

export class HostingTool extends RetraiTool<HostingInput, HostingOutput> {
  readonly name = 'hosting';
  readonly description =
    'Deploy and manage static websites on Puter hosting ([name].puter.site). ' +
    'Use "create" to deploy a directory from your Puter drive as a live website. ' +
    'Use "list" to see all your deployed sites. Use "get" to check deployment details. ' +
    'Use "update" to redeploy with new content. Use "delete" to remove a site. ' +
    'The deployed site is a static site available at https://[subdomain].puter.site/. ' +
    'Example: hosting with action=create, subdomain="my-app", path="myproject/dist" ' +
    'will deploy the dist/ directory to https://my-app.puter.site/.';
  readonly schema = SCHEMA;
  readonly category = 'hosting';
  readonly requiresConfirmation = true;

  async execute(
    input: HostingInput,
    context: ToolContext,
  ): Promise<ToolResult<HostingOutput>> {
    const startTime = performance.now();

    if (!input.action) {
      return {
        success: false,
        output: '',
        error: 'Action is required: create, list, get, update, or delete.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Validate subdomain for create/get/update/delete
    if (input.action !== 'list' && !input.subdomain) {
      return {
        success: false,
        output: '',
        error: 'subdomain is required for this action (e.g., "my-app" → my-app.puter.site).',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Validate path for create/update
    if ((input.action === 'create' || input.action === 'update') && !input.path) {
      return {
        success: false,
        output: '',
        error: 'path is required — the directory on Puter FS to deploy (e.g., "myproject/dist").',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const puter = getPuter();

      let result: any;
      let output: string;
      let data: HostingOutput;

      switch (input.action) {
        case 'create': {
          context.notify?.(`🚀 Deploying site "${input.subdomain}" from "${input.path}"...`, 'info');
          result = await puter.hosting.create(input.subdomain, input.path);
          const url = `https://${input.subdomain}.puter.site/`;
          output = [
            `✅ Site deployed successfully!`,
            `   URL: ${url}`,
            `   Subdomain: ${input.subdomain}`,
            `   Source: ${input.path}`,
            '',
            `Your site is live at ${url}`,
          ].join('\n');
          data = { action: 'create', subdomain: input.subdomain, url };
          context.notify?.(`✅ Site live at ${url}`, 'success');
          break;
        }

        case 'list': {
          result = await puter.hosting.list();
          const sites = result || [];
          if (sites.length === 0) {
            output = 'No hosting deployments found. Create one with action=create.';
          } else {
            const lines = sites.map((s: any, i: number) =>
              `  ${i + 1}. ${s.subdomain} → https://${s.subdomain}.puter.site/  (source: ${s.path || 'N/A'})`
            );
            output = `Found ${sites.length} deployment(s):\n\n${lines.join('\n')}`;
          }
          data = { action: 'list', sites };
          break;
        }

        case 'get': {
          result = await puter.hosting.get(input.subdomain);
          if (!result) {
            output = `No deployment found for "${input.subdomain}".`;
            data = { action: 'get', subdomain: input.subdomain };
          } else {
            output = [
              `📋 Deployment details for "${input.subdomain}":`,
              `   URL: https://${input.subdomain}.puter.site/`,
              `   Source path: ${result.path || 'N/A'}`,
              `   Created: ${result.createdAt || 'N/A'}`,
              result.state ? `   State: ${result.state}` : '',
            ].filter(Boolean).join('\n');
            data = { action: 'get', subdomain: input.subdomain, details: result };
          }
          break;
        }

        case 'update': {
          context.notify?.(`🔄 Updating site "${input.subdomain}" from "${input.path}"...`, 'info');
          result = await puter.hosting.update(input.subdomain, input.path);
          output = [
            `✅ Site "${input.subdomain}" updated successfully!`,
            `   URL: https://${input.subdomain}.puter.site/`,
            `   New source: ${input.path}`,
          ].join('\n');
          data = { action: 'update', subdomain: input.subdomain, url: `https://${input.subdomain}.puter.site/` };
          context.notify?.(`✅ Site "${input.subdomain}" updated`, 'success');
          break;
        }

        case 'delete': {
          context.notify?.(`🗑️ Deleting site "${input.subdomain}"...`, 'info');
          result = await puter.hosting.delete(input.subdomain);
          output = `✅ Site "${input.subdomain}" deleted successfully. It is no longer available at https://${input.subdomain}.puter.site/.`;
          data = { action: 'delete', subdomain: input.subdomain };
          context.notify?.(`🗑️ Site "${input.subdomain}" deleted`, 'info');
          break;
        }

        default:
          return {
            success: false,
            output: '',
            error: `Invalid action: "${input.action}". Must be create, list, get, update, or delete.`,
            durationMs: Math.round(performance.now() - startTime),
          };
      }

      return {
        success: true,
        output,
        data,
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Hosting operation failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }

  canExecute(input: HostingInput): { allowed: boolean; reason?: string } {
    if (input.action === 'delete') {
      return { allowed: true, reason: 'Deleting a site is irreversible.' };
    }
    return { allowed: true };
  }
}
