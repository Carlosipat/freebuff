/**
 * builtin/remoteAgentTools.ts — Remote Agent Session Tools
 *
 * AI-callable tools for connecting to and commanding remote AI agents.
 * Supports WebSocket (direct browser connection) and SSH (via companion
 * shell server) transports.
 *
 * Tools:
 *   remote_connect    — Connect to a remote agent (WebSocket or SSH)
 *   remote_disconnect — Disconnect from a remote session
 *   remote_execute    — Execute a command on the remote agent
 *   remote_status     — Check remote session status
 *   remote_list       — List configured remote hosts
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import {
  addHostConfig,
  getHostConfigs,
  connectRemoteSession,
  disconnectRemoteSession,
  getRemoteSessions,
  getRemoteSession,
  getConnectedSessions,
  executeOnRemote,
  formatSession,
  formatSessionsSummary,
  loadHostConfigs,
} from '@/services/remoteSessionService';
import type { RemoteTransportType, RemoteAction } from '@/types';

// ─── Remote Connect Tool ───

type RemoteConnectInput = {
  transport: string;
  name: string;
  url?: string;
  host?: string;
  port?: number;
  ssh_key?: string;
  remote_dir?: string;
  description?: string;
};

type RemoteConnectOutput = {
  sessionId: string;
  hostId: string;
  transport: string;
  status: string;
};

const REMOTE_CONNECT_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    transport: {
      type: 'string',
      description: 'Transport protocol: "websocket" for direct WebSocket, "ssh" for SSH tunnel via shell server.',
      enum: ['websocket', 'ssh'],
    },
    name: {
      type: 'string',
      description: 'A human-readable name for this remote host (e.g., "Production Server", "Workstation", "Cloud VM").',
    },
    url: {
      type: 'string',
      description: 'WebSocket URL for websocket transport (e.g., "wss://agent.example.com/repl"). Required for websocket transport.',
    },
    host: {
      type: 'string',
      description: 'SSH host string for ssh transport (e.g., "user@192.168.1.100" or "user@hostname"). Required for ssh transport.',
    },
    port: {
      type: 'string',
      description: 'SSH port (default: 22). Only used for ssh transport.',
    },
    ssh_key: {
      type: 'string',
      description: 'Path to SSH private key on the local machine (e.g., "~/.ssh/id_rsa"). Only used for ssh transport.',
    },
    remote_dir: {
      type: 'string',
      description: 'Remote working directory for commands (default: "~"). Only used for ssh transport.',
    },
    description: {
      type: 'string',
      description: 'Optional description of what this remote host is used for.',
    },
  },
  required: ['transport', 'name'],
};

export class RemoteConnectTool extends RetraiTool<RemoteConnectInput, RemoteConnectOutput> {
  readonly name = 'remote_connect';
  readonly description =
    'Connect to a remote AI agent via WebSocket or SSH tunnel. WebSocket transport connects directly ' +
    'to a remote agent relay server. SSH transport uses the companion shell server to establish an SSH ' +
    'tunnel and execute commands on the remote machine. After connecting, use remote_execute to run commands ' +
    'and remote_status to check the session.';
  readonly schema = REMOTE_CONNECT_SCHEMA;
  readonly category = 'remote';
  readonly requiresConfirmation = true;

  async execute(
    input: RemoteConnectInput,
    context: ToolContext,
  ): Promise<ToolResult<RemoteConnectOutput>> {
    const startTime = performance.now();
    const transport = input.transport?.toLowerCase() as RemoteTransportType;

    if (!['websocket', 'ssh'].includes(transport)) {
      return {
        success: false,
        output: '',
        error: `Unsupported transport: "${input.transport}". Use "websocket" or "ssh".`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (transport === 'websocket' && !input.url) {
      return {
        success: false,
        output: '',
        error: 'WebSocket URL (url) is required for websocket transport.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (transport === 'ssh' && !input.host) {
      return {
        success: false,
        output: '',
        error: 'SSH host (host) is required for ssh transport (e.g., "user@hostname").',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      // Ensure host configs are loaded
      await loadHostConfigs();

      // Register the host configuration
      const hostConfig = addHostConfig({
        name: input.name || input.host || input.url || 'Remote Host',
        transport,
        wsUrl: input.url,
        sshHost: input.host,
        sshPort: input.port ? parseInt(String(input.port), 10) : undefined,
        sshKey: input.ssh_key,
        remoteDir: input.remote_dir,
        description: input.description,
      });

      context.notify?.(`Connecting to ${hostConfig.name} via ${transport}...`, 'info');

      // Connect to the remote session
      const session = await connectRemoteSession(hostConfig.id);

      context.notify?.(`Connected to ${hostConfig.name}`, 'success');

      const output = [
        `Connected to remote agent: ${session.config.name}`,
        `  Session ID: ${session.id}`,
        `  Transport: ${session.config.transport}`,
        `  Status: ${session.status}`,
        session.remoteInfo?.hostname ? `  Remote hostname: ${session.remoteInfo.hostname}` : '',
        session.remoteInfo?.platform ? `  Platform: ${session.remoteInfo.platform}` : '',
        '',
        'Use remote_execute to run commands on this remote agent.',
        'Use remote_status to check session health.',
        'Use remote_disconnect to disconnect when done.',
      ].filter(Boolean).join('\n');

      return {
        success: true,
        output,
        data: {
          sessionId: session.id,
          hostId: hostConfig.id,
          transport,
          status: session.status,
        },
        durationMs: Math.round(performance.now() - startTime),
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to connect: ${err.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ─── Remote Disconnect Tool ───

type RemoteDisconnectInput = {
  session_id?: string;
  all?: string;
};

type RemoteDisconnectOutput = {
  disconnected: string[];
};

const REMOTE_DISCONNECT_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    session_id: {
      type: 'string',
      description: 'Session ID to disconnect (from remote_connect output). If omitted and all=false, disconnects the most recent session.',
    },
    all: {
      type: 'string',
      description: 'Set to "true" to disconnect ALL active remote sessions.',
    },
  },
};

export class RemoteDisconnectTool extends RetraiTool<RemoteDisconnectInput, RemoteDisconnectOutput> {
  readonly name = 'remote_disconnect';
  readonly description =
    'Disconnect from a remote agent session. Specify a session ID to disconnect a specific session, ' +
    'or set all=true to disconnect all sessions.';
  readonly schema = REMOTE_DISCONNECT_SCHEMA;
  readonly category = 'remote';

  async execute(
    input: RemoteDisconnectInput,
    _context: ToolContext,
  ): Promise<ToolResult<RemoteDisconnectOutput>> {
    const startTime = performance.now();
    const disconnected: string[] = [];

    if (input.all === 'true' || input.all === 'yes' || input.all === '1') {
      // Disconnect all
      const sessions = getConnectedSessions();
      for (const session of sessions) {
        await disconnectRemoteSession(session.id);
        disconnected.push(session.config.name);
      }

      return {
        success: true,
        output: disconnected.length > 0
          ? `Disconnected ${disconnected.length} remote session(s): ${disconnected.join(', ')}`
          : 'No active remote sessions to disconnect.',
        data: { disconnected },
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Disconnect specific session
    const sessions = getRemoteSessions();
    let sessionId = input.session_id;

    if (!sessionId && sessions.length > 0) {
      // Default to the most recently connected session
      const connected = getConnectedSessions();
      sessionId = connected.length > 0 ? connected[connected.length - 1].id : sessions[sessions.length - 1].id;
    }

    if (!sessionId) {
      return {
        success: false,
        output: '',
        error: 'No remote sessions found. Connect first with remote_connect.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const session = getRemoteSession(sessionId);
    if (!session) {
      return {
        success: false,
        output: '',
        error: `Session "${sessionId}" not found.`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const name = session.config.name;
    await disconnectRemoteSession(sessionId);
    disconnected.push(name);

    return {
      success: true,
      output: `Disconnected from: ${name}`,
      data: { disconnected },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}

// ─── Remote Execute Tool ───

type RemoteExecuteInput = {
  command: string;
  session_id?: string;
  timeout?: number;
  type?: string;
};

type RemoteExecuteOutput = {
  output: string;
  success: boolean;
  error?: string;
  durationMs: number;
};

const REMOTE_EXECUTE_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    command: {
      type: 'string',
      description: 'The command or code to execute on the remote agent. For SSH transport: a shell command. For WebSocket transport: a JSON message or plain command.',
    },
    session_id: {
      type: 'string',
      description: 'Session ID to execute on (from remote_connect). Defaults to the most recently connected session.',
    },
    timeout: {
      type: 'string',
      description: 'Maximum execution time in milliseconds (e.g., "30000" for 30s). Default: 60000 (60s).',
    },
    type: {
      type: 'string',
      description: 'Type of action: "command", "code_execution", "file_read", "file_write". Default: "command".',
    },
  },
  required: ['command'],
};

export class RemoteExecuteTool extends RetraiTool<RemoteExecuteInput, RemoteExecuteOutput> {
  readonly name = 'remote_execute';
  readonly description =
    'Execute a command or operation on a connected remote agent. For SSH transport: runs a shell command ' +
    '(git, npm, python, etc.) on the remote machine. For WebSocket transport: sends a message to the ' +
    'remote agent relay. Use after remote_connect. Results include stdout, stderr, exit status, and timing.';
  readonly schema = REMOTE_EXECUTE_SCHEMA;
  readonly category = 'remote';
  readonly requiresConfirmation = true;

  async execute(
    input: RemoteExecuteInput,
    _context: ToolContext,
  ): Promise<ToolResult<RemoteExecuteOutput>> {
    const startTime = performance.now();

    if (!input.command?.trim()) {
      return {
        success: false,
        output: '',
        error: 'Command cannot be empty.',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // Find the target session
    const sessions = getRemoteSessions();
    let sessionId = input.session_id;

    if (!sessionId) {
      const connected = getConnectedSessions();
      if (connected.length === 0) {
        return {
          success: false,
          output: '',
          error: 'No active remote sessions. Connect first with remote_connect.',
          durationMs: Math.round(performance.now() - startTime),
        };
      }
      sessionId = connected[connected.length - 1].id;
    }

    const session = getRemoteSession(sessionId);
    if (!session) {
      return {
        success: false,
        output: '',
        error: `Session "${sessionId}" not found.`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    if (session.status !== 'connected') {
      return {
        success: false,
        output: '',
        error: `Session "${sessionId}" is not connected (status: ${session.status}). Reconnect first.`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    try {
      const action = await executeOnRemote(
        sessionId,
        input.command,
        {
          timeout: input.timeout ? parseInt(String(input.timeout), 10) : undefined,
          type: (input.type as RemoteAction['type']) || 'command',
        },
      );

      return {
        success: action.success,
        output: action.output || (action.success ? '(no output)' : ''),
        data: {
          output: action.output,
          success: action.success,
          error: action.error,
          durationMs: action.durationMs,
        },
        error: action.error,
        durationMs: action.durationMs,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Remote execution failed: ${err.message || String(err)}`,
        durationMs: Math.round(performance.now() - startTime),
      };
    }
  }
}

// ─── Remote Status Tool ───

type RemoteStatusInput = {
  session_id?: string;
};

type RemoteStatusOutput = {
  activeCount: number;
  sessions: string;
};

const REMOTE_STATUS_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    session_id: {
      type: 'string',
      description: 'Optional session ID to get detailed status for a specific session. Omit to list all sessions.',
    },
  },
};

export class RemoteStatusTool extends RetraiTool<RemoteStatusInput, RemoteStatusOutput> {
  readonly name = 'remote_status';
  readonly description =
    'Check the status of remote agent sessions. Shows all active sessions with connection status, ' +
    'transport type, and recent action history. Use this to verify connectivity before remote_execute.';
  readonly schema = REMOTE_STATUS_SCHEMA;
  readonly category = 'remote';

  async execute(
    input: RemoteStatusInput,
    _context: ToolContext,
  ): Promise<ToolResult<RemoteStatusOutput>> {
    const startTime = performance.now();

    // Check for a specific session
    if (input.session_id?.trim()) {
      const session = getRemoteSession(input.session_id);
      if (!session) {
        return {
          success: false,
          output: '',
          error: `Session "${input.session_id}" not found.`,
          durationMs: Math.round(performance.now() - startTime),
        };
      }
      return {
        success: true,
        output: formatSession(session),
        data: {
          activeCount: 1,
          sessions: formatSession(session),
        },
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    // List all sessions
    const allSessions = getRemoteSessions();
    if (allSessions.length === 0) {
      return {
        success: true,
        output: 'No remote sessions. Use remote_connect to create one.',
        data: { activeCount: 0, sessions: '' },
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const connected = getConnectedSessions();
    const summary = formatSessionsSummary() || '(no connected sessions)';

    const lines: string[] = [
      `Total sessions: ${allSessions.length}`,
      `Active (connected): ${connected.length}`,
      '',
      'Connected Sessions:',
      '━━━━━━━━━━━━━━━━━━━━━━━',
      summary,
      '',
      'All Sessions:',
      '━━━━━━━━━━━━━━━━━━━━━━━',
    ];

    for (const s of allSessions) {
      lines.push(`  ${s.id}: ${s.config.name} — ${s.status} (${s.config.transport})`);
    }

    return {
      success: true,
      output: lines.join('\n'),
      data: {
        activeCount: connected.length,
        sessions: summary,
      },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}

// ─── Remote List Tool ───

type RemoteListInput = Record<string, never>;

type RemoteListOutput = {
  hostCount: number;
  hosts: string;
};

const REMOTE_LIST_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {},
};

export class RemoteListTool extends RetraiTool<RemoteListInput, RemoteListOutput> {
  readonly name = 'remote_list';
  readonly description =
    'List all configured remote hosts. Shows saved WebSocket and SSH host configurations ' +
    'that can be used with remote_connect. Each host has a name, transport type, and address.';
  readonly schema = REMOTE_LIST_SCHEMA;
  readonly category = 'remote';

  async execute(
    _input: RemoteListInput,
    _context: ToolContext,
  ): Promise<ToolResult<RemoteListOutput>> {
    const startTime = performance.now();

    // Ensure configs are loaded from Puter FS
    await loadHostConfigs();

    const configs = getHostConfigs();
    if (configs.length === 0) {
      return {
        success: true,
        output: 'No remote hosts configured. Use remote_connect to add one.',
        data: { hostCount: 0, hosts: '' },
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const lines: string[] = ['Configured Remote Hosts:', '━━━━━━━━━━━━━━━━━━━━━━━━━'];
    for (const host of configs) {
      const address = host.transport === 'websocket' ? host.wsUrl : host.sshHost;
      const lastUsed = host.lastUsed ? ` (last used: ${new Date(host.lastUsed).toLocaleString()})` : '';
      lines.push('');
      lines.push(`  ID: ${host.id}`);
      lines.push(`  Name: ${host.name}`);
      lines.push(`  Transport: ${host.transport}`);
      lines.push(`  Address: ${address || '(not set)'}`);
      if (host.description) lines.push(`  Description: ${host.description}`);
      if (lastUsed) lines.push(`  ${lastUsed.trim()}`);
    }

    return {
      success: true,
      output: lines.join('\n'),
      data: {
        hostCount: configs.length,
        hosts: lines.join('\n'),
      },
      durationMs: Math.round(performance.now() - startTime),
    };
  }
}
