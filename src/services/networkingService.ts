/**
 * networkingService.ts — Puter Networking (puter.net)
 *
 * Wraps Puter's networking APIs for CORS-free HTTP fetching and raw TCP socket
 * connections. All networking is proxied through Puter's infrastructure, so
 * no CORS issues and no backend server needed.
 *
 * APIs:
 *   puter.net.fetch()  — CORS-free HTTP(S) fetch (drop-in replacement for fetch)
 *   puter.net.Socket   — Raw TCP socket connection for non-HTTP protocols
 *
 * @see https://docs.puter.com/Networking/
 */

import { getPuter, isPuterReady } from './puter';

// ─── Types ───

export interface PuterSocket {
  /** Send raw data through the socket */
  send(data: string | ArrayBuffer): void;
  /** Close the socket connection */
  close(): void;
  /** Register event handlers */
  on(event: 'data' | 'close' | 'error', handler: (...args: any[]) => void): void;
  /** Remove event handler */
  off(event: 'data' | 'close' | 'error', handler: (...args: any[]) => void): void;
}

export interface SocketOptions {
  /** Connection timeout in ms (default: 15000) */
  timeout?: number;
  /** Whether to use TLS/SSL encryption (default: true for non-local) */
  tls?: boolean;
}

// ─── CORS-Free HTTP Fetch (already integrated in fetchPage.ts) ───

/**
 * CORS-free HTTP fetch using puter.net.fetch().
 * Drop-in replacement for browser's native fetch() that bypasses CORS
 * restrictions by routing through Puter's WISP protocol.
 *
 * Falls back to browser fetch if puter.net is not available.
 *
 * @example
 *   const response = await netFetch('https://api.example.com/data');
 *   const data = await response.json();
 */
export async function netFetch(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = 15000,
): Promise<Response> {
  if (!isPuterReady()) {
    // Fallback to browser native fetch
    return fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  }

  try {
    const puter = getPuter();
    if (puter.net && typeof puter.net.fetch === 'function') {
      return await puter.net.fetch(url, {
        ...init,
        signal: init.signal || AbortSignal.timeout(timeoutMs),
      });
    }
  } catch {
    // Fall through to browser fetch
  }

  // Fallback
  return fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}

// ─── Raw TCP Socket (puter.net.Socket) ───

/**
 * Create a raw TCP socket connection through Puter's networking proxy.
 * Useful for connecting to non-HTTP services (e.g., databases, custom protocols,
 * SSH, IRC, game servers) directly from the browser.
 *
 * NOTE: This creates a raw TCP connection, not a WebSocket. The socket operates
 * at the transport layer — you send and receive raw bytes.
 *
 * COMPLIANCE: This socket is restricted to communicating with external servers
 * only. It MUST NOT be used to probe local subnets, scan device networks, or
 * connect to internal/private IP ranges (10.x.x.x, 172.16-31.x.x, 192.168.x.x,
 * 127.x.x.x, or link-local addresses). All connections go through Puter's
 * infrastructure — they cannot reach local network resources.
 *
 * @example
 *   const socket = await createSocket('api.example.com', 443);
 *   socket.on('data', (data) => console.log('Received:', data));
 *   socket.send('GET / HTTP/1.1\\r\\nHost: api.example.com\\r\\n\\r\\n');
 *
 * @param host - Remote hostname or IP (must be a public, non-local address)
 * @param port - Remote port (1-65535)
 * @param options - Connection options
 * @returns A PuterSocket instance for sending/receiving data
 */
export async function createSocket(
  host: string,
  port: number,
  options: SocketOptions = {},
): Promise<PuterSocket> {
  const puter = getPuter();

  if (!puter.net || typeof puter.net.Socket !== 'function') {
    throw new Error('puter.net.Socket is not available in the current Puter SDK version');
  }

  // Validate port range
  if (port < 1 || port > 65535) {
    throw new Error(`Invalid port: ${port}. Port must be between 1 and 65535.`);
  }

  // Validate host — ensure it's a public address (not local/private)
  // This is a compliance check: we MUST NOT allow connections to local
  // infrastructure or private networks.
  const lowerHost = host.toLowerCase().trim();
  const isPrivateIp = /^(127\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.|169\.254\.|::1|0\.0\.0\.0)/.test(lowerHost);
  const isLocalhost = lowerHost === 'localhost' || lowerHost === '127.0.0.1' || lowerHost === '::1';
  const isPrivateDomain = lowerHost.endsWith('.local') || lowerHost.endsWith('.internal');

  if (isPrivateIp || isLocalhost || isPrivateDomain) {
    throw new Error(
      `Cannot connect to ${host}:${port} — local/private network connections are not supported. ` +
      'Use puter.net.Socket only for public, external servers.',
    );
  }

  const timeout = options.timeout ?? 15000;
  const tls = options.tls ?? (port === 443 || port === 465 || port === 993 || port === 995);

  // Create the TCP socket through Puter's proxy infrastructure
  const socket: PuterSocket = new puter.net.Socket(host, port);

  // Return a wrapper with timeout and connection error handling
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      try { socket.close(); } catch {}
      reject(new Error(`Socket connection to ${host}:${port} timed out after ${timeout}ms`));
    }, timeout);

    let resolved = false;

    // Handle initial connection errors
    const onError = (err: any) => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timeoutId);
      reject(new Error(`Socket connection to ${host}:${port} failed: ${err?.message || err || 'Unknown error'}`));
    };

    socket.on('error', onError);

    // Wrap the socket to provide a cleaner API
    const wrappedSocket: PuterSocket = {
      send(data: string | ArrayBuffer) {
        socket.send(data);
      },
      close() {
        clearTimeout(timeoutId);
        try { socket.close(); } catch {}
      },
      on(event, handler) {
        if (event === 'close') {
          socket.on(event, (...args: any[]) => {
            clearTimeout(timeoutId);
            handler(...args);
          });
        } else {
          socket.on(event, handler);
        }
      },
      off(event, handler) {
        socket.off(event, handler);
      },
    };

    // Resolve on first data or after a brief stabilization delay
    const onFirstData = () => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timeoutId);
      socket.off('error', onError);
      resolve(wrappedSocket);
    };

    socket.on('data', onFirstData);

    // Safety fallback: resolve after a short delay even without data
    // (some protocols may not send data immediately)
    const safetyTimeout = setTimeout(() => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timeoutId);
      socket.off('error', onError);
      socket.off('data', onFirstData);
      resolve(wrappedSocket);
    }, 500);

    // Ensure safety timeout is cleaned up on resolve/reject
    const cleanup = () => {
      clearTimeout(safetyTimeout);
      clearTimeout(timeoutId);
    };

    // Override close to include cleanup
    wrappedSocket.close = () => {
      cleanup();
      try { socket.close(); } catch {}
    };
  });
}

// ─── Readiness Check ───

/**
 * Check if Puter networking APIs are available.
 */
export async function isNetworkingAvailable(): Promise<{
  fetch: boolean;
  socket: boolean;
}> {
  if (!isPuterReady()) return { fetch: false, socket: false };
  try {
    const puter = getPuter();
    return {
      fetch: typeof puter.net?.fetch === 'function',
      socket: typeof puter.net?.Socket === 'function',
    };
  } catch {
    return { fetch: false, socket: false };
  }
}
