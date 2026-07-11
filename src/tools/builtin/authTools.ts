/**
 * builtin/authTools.ts — Puter Authentication Tools
 *
 * AI-callable tools for Puter authentication:
 *   auth_signin     — Sign in to Puter
 *   auth_signout    — Sign out of Puter
 *   auth_user_info  — Get current user info and sign-in status
 *
 * These wrap puter.auth.* APIs via authService.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { signIn, signOut, getUser, isSignedIn, getDisplayName, getEmail, getUid } from '@/services/authService';

// ════════════════════════════════════════════════════════════════════════════
//  AuthSignInTool — puter.auth.signIn()
// ════════════════════════════════════════════════════════════════════════════

const AUTH_SIGNIN_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class AuthSignInTool extends RetraiTool {
  readonly name = 'auth_signin';
  readonly description =
    'Sign in to Puter with your account. ' +
    'Opens the Puter authentication flow, which may redirect to a sign-in page or popup. ' +
    'Use this when the user needs to authenticate to access Puter features, ' +
    'create apps, deploy hosting, or use premium services. ' +
    'After sign-in, use auth_user_info to see the signed-in user details.';
  readonly schema = AUTH_SIGNIN_SCHEMA;
  readonly category = 'auth';
  readonly requiresConfirmation = true;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const user = await signIn();
      return {
        success: true,
        output: [
          '✅ Signed in successfully!',
          `  User:     ${user.name || user.username || user.email || user.uuid}`,
          `  Username: ${user.username || 'N/A'}`,
          `  UUID:     ${user.uuid}`,
          '',
          'You can now use Puter services that require authentication.',
        ].join('\n'),
        data: { signedIn: true, user: { uuid: user.uuid, username: user.username, name: user.name, email: user.email } },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to sign in: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  AuthSignOutTool — puter.auth.signOut()
// ════════════════════════════════════════════════════════════════════════════

const AUTH_SIGNOUT_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class AuthSignOutTool extends RetraiTool {
  readonly name = 'auth_signout';
  readonly description =
    'Sign out of Puter. ' +
    'Ends the current Puter session. The user will need to sign in again to access ' +
    'Puter services that require authentication. ' +
    'Use this when the user wants to switch accounts or end their session.';
  readonly schema = AUTH_SIGNOUT_SCHEMA;
  readonly category = 'auth';
  readonly requiresConfirmation = true;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      await signOut();
      return {
        success: true,
        output: '✅ Signed out successfully. The Puter session has ended.',
        data: { signedIn: false },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to sign out: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  AuthUserInfoTool — puter.auth.isSignedIn() + puter.auth.getUser()
// ════════════════════════════════════════════════════════════════════════════

const AUTH_USER_INFO_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
  required: [],
};

export class AuthUserInfoTool extends RetraiTool {
  readonly name = 'auth_user_info';
  readonly description =
    'Get information about the currently signed-in Puter user. ' +
    'Returns sign-in status, username, display name, email, and UUID. ' +
    'Use this to check if the user is authenticated and to get their details. ' +
    'If not signed in, recommends using auth_signin to authenticate.';
  readonly schema = AUTH_USER_INFO_SCHEMA;
  readonly category = 'auth';
  readonly requiresConfirmation = false;

  async execute(_input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const startTime = performance.now();

    try {
      const signedIn = isSignedIn();

      if (!signedIn) {
        return {
          success: true,
          output: '❌ Not signed in. Use auth_signin to sign in to Puter.',
          data: { signedIn: false },
          durationMs: Math.round(performance.now() - startTime),
        };
      }

      const user = await getUser();
      const uid = getUid();
      const name = getDisplayName();
      const email = getEmail();

      return {
        success: true,
        output: [
          '✅ Signed in to Puter',
          `  Display name: ${name}`,
          `  Username:     ${user?.username || 'N/A'}`,
          `  Email:        ${email || 'N/A'}`,
          `  UUID:         ${uid}`,
          `  User ID:      ${user?.id || 'N/A'}`,
        ].join('\n'),
        data: { signedIn: true, user: { uuid: uid, username: user?.username, name, email, id: user?.id } },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to get user info: ${err?.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}
