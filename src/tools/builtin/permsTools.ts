/**
 * builtin/permsTools.ts — Puter Permissions Tools
 *
 * AI-callable tools for requesting user data and resource permissions
 * through the Puter Permissions API (puter.perms.*).
 *
 * Tools:
 *   perms_request — Request general or specific permissions
 *
 * Operations:
 *   general | email | read-desktop | write-desktop |
 *   read-documents | write-documents | read-pictures | write-pictures |
 *   read-videos | write-videos | read-apps | manage-apps |
 *   read-subdomains | manage-subdomains
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import {
  requestPermission,
  requestEmail,
  requestReadDesktop,
  requestWriteDesktop,
  requestReadDocuments,
  requestWriteDocuments,
  requestReadPictures,
  requestWritePictures,
  requestReadVideos,
  requestWriteVideos,
  requestReadApps,
  requestManageApps,
  requestReadSubdomains,
  requestManageSubdomains,
} from '@/services/puterPerms';

const PERMISSION_OPERATIONS = [
  'general',
  'email',
  'read-desktop',
  'write-desktop',
  'read-documents',
  'write-documents',
  'read-pictures',
  'write-pictures',
  'read-videos',
  'write-videos',
  'read-apps',
  'manage-apps',
  'read-subdomains',
  'manage-subdomains',
] as const;

type PermissionOperation = (typeof PERMISSION_OPERATIONS)[number];

const PERMS_REQUEST_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    operation: {
      type: 'string',
      description: `The permission to request. Options: ${PERMISSION_OPERATIONS.join(', ')}. Default: "email".`,
      enum: [...PERMISSION_OPERATIONS],
    },
    perm_string: {
      type: 'string',
      description: 'Custom permission string to request (only used when operation="general"). Example: "user:email", "fs:read:/Desktop".',
    },
  },
  required: [],
};

export class PermsRequestTool extends RetraiTool {
  readonly name = 'perms_request';
  readonly description =
    'Request access to user data and resources through the Puter Permissions API. ' +
    'When the user needs to grant access to their email, special folders (Desktop, Documents, Pictures, Videos), ' +
    'apps, or subdomains, use this tool. The user will be prompted to grant or deny the request. ' +
    'If already granted, returns the value immediately without prompting. ' +
    'Returns whether access was granted and the requested value/identifier. ' +
    'Use this when you need the user\'s email address, to read/write their Desktop/Documents/Pictures/Videos folders, ' +
    'to list or manage their Puter apps, or to read/manage their subdomains.';
  readonly schema = PERMS_REQUEST_SCHEMA;
  readonly category = 'ui';
  readonly requiresConfirmation = true;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    const operation = (String(input.operation || 'email').trim()) as PermissionOperation;

    if (!PERMISSION_OPERATIONS.includes(operation)) {
      return {
        success: false,
        output: '',
        error: `Invalid operation "${operation}". Valid operations: ${PERMISSION_OPERATIONS.join(', ')}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      let result: { granted: boolean; value: any; error?: string };

      switch (operation) {
        case 'general': {
          const permString = String(input.perm_string || '').trim();
          if (!permString) {
            return {
              success: false,
              output: '',
              error: 'perm_string is required when operation is "general". Provide a permission string like "user:email" or "fs:read:/Desktop".',
              durationMs: Math.round(performance.now() - startTime),
            };
          }
          result = await requestPermission(permString);
          break;
        }
        case 'email': result = await requestEmail(); break;
        case 'read-desktop': result = await requestReadDesktop(); break;
        case 'write-desktop': result = await requestWriteDesktop(); break;
        case 'read-documents': result = await requestReadDocuments(); break;
        case 'write-documents': result = await requestWriteDocuments(); break;
        case 'read-pictures': result = await requestReadPictures(); break;
        case 'write-pictures': result = await requestWritePictures(); break;
        case 'read-videos': result = await requestReadVideos(); break;
        case 'write-videos': result = await requestWriteVideos(); break;
        case 'read-apps': result = await requestReadApps(); break;
        case 'manage-apps': result = await requestManageApps(); break;
        case 'read-subdomains': result = await requestReadSubdomains(); break;
        case 'manage-subdomains': result = await requestManageSubdomains(); break;
        default:
          return {
            success: false,
            output: '',
            error: `Unknown operation: ${operation}`,
            durationMs: Math.round(performance.now() - startTime),
          };
      }

      const durationMs = Math.round(performance.now() - startTime);

      if (result.error) {
        return {
          success: false,
          output: '',
          error: `Permission request failed: ${result.error}`,
          durationMs,
        };
      }

      if (!result.granted) {
        const opLabels: Record<string, string> = {
          'general': 'permission',
          'email': 'email address',
          'read-desktop': 'Desktop folder read access',
          'write-desktop': 'Desktop folder write access',
          'read-documents': 'Documents folder read access',
          'write-documents': 'Documents folder write access',
          'read-pictures': 'Pictures folder read access',
          'write-pictures': 'Pictures folder write access',
          'read-videos': 'Videos folder read access',
          'write-videos': 'Videos folder write access',
          'read-apps': 'apps list read access',
          'manage-apps': 'apps manage access',
          'read-subdomains': 'subdomains read access',
          'manage-subdomains': 'subdomains manage access',
        };
        return {
          success: true,
          output: `❌ Permission denied: ${opLabels[operation] || operation} was not granted by the user.`,
          data: { operation, granted: false },
          durationMs,
        };
      }

      // Format the result value nicely
      let valueStr = '';
      const rawValue = result.value;
      if (rawValue === null || rawValue === undefined) {
        valueStr = '(granted, no value returned)';
      } else if (typeof rawValue === 'string') {
        valueStr = rawValue;
      } else if (typeof rawValue === 'object') {
        try {
          valueStr = JSON.stringify(rawValue, null, 2);
        } catch {
          valueStr = String(rawValue);
        }
      } else {
        valueStr = String(rawValue);
      }

      const successMsgs: Record<string, string> = {
        'email': `✅ Email access granted: ${valueStr}`,
        'read-desktop': `✅ Desktop folder read access granted.${valueStr !== '(granted, no value returned)' ? ` Path: ${valueStr}` : ''}`,
        'write-desktop': `✅ Desktop folder write access granted.`,
        'read-documents': `✅ Documents folder read access granted.${valueStr !== '(granted, no value returned)' ? ` Path: ${valueStr}` : ''}`,
        'write-documents': `✅ Documents folder write access granted.`,
        'read-pictures': `✅ Pictures folder read access granted.${valueStr !== '(granted, no value returned)' ? ` Path: ${valueStr}` : ''}`,
        'write-pictures': `✅ Pictures folder write access granted.`,
        'read-videos': `✅ Videos folder read access granted.${valueStr !== '(granted, no value returned)' ? ` Path: ${valueStr}` : ''}`,
        'write-videos': `✅ Videos folder write access granted.`,
        'read-apps': `✅ Apps read access granted.${valueStr !== '(granted, no value returned)' ? `\n\nApps: ${valueStr}` : ''}`,
        'manage-apps': `✅ Apps manage access granted.`,
        'read-subdomains': `✅ Subdomains read access granted.${valueStr !== '(granted, no value returned)' ? `\n\nSubdomains: ${valueStr}` : ''}`,
        'manage-subdomains': `✅ Subdomains manage access granted.`,
      };

      return {
        success: true,
        output: successMsgs[operation]
          ? successMsgs[operation]
          : valueStr
            ? `✅ Permission granted: ${valueStr}`
            : `✅ Permission granted for "${operation}".`,
        data: { operation, granted: true, value: rawValue },
        durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Permission request failed: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
