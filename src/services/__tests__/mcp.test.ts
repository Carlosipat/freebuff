import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SseMcpTransport } from '@/services/mcp';
import type { JsonRpcMessage } from '@/services/mcp';

// ─── Mock netFetch (use vi.hoisted to avoid hoisting issues with vi.mock) ───
const mockNetFetch = vi.hoisted(() => vi.fn());

vi.mock('@/services/networkingService', () => ({
  netFetch: mockNetFetch,
}));

// ─── Mock EventSource (not available in jsdom) ───
// Static flag to control whether the endpoint event fires
let _mockFireEndpoint = true;
// Optional custom endpoint URL override for the endpoint event data
let _mockEndpointUrl: string | null = null;

class MockEventSource {
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();
  readyState = 0;
  private listeners = new Map<string, Set<(event: any) => void>>();
  url: string;
  withCredentials = false;

  constructor(url: string, _eventSourceInitDict?: EventSourceInit) {
    this.url = url;

    // Simulate async connection
    setTimeout(() => {
      // Only fire 'endpoint' event if the static flag allows it
      if (_mockFireEndpoint) {
        // If a custom endpoint URL is set, use it instead of the SSE URL
        const endpointData = _mockEndpointUrl ?? url;
        const endpointHandlers = this.listeners.get('endpoint');
        if (endpointHandlers) {
          endpointHandlers.forEach((h) => h({ data: endpointData }));
        }
      }
      // Call onopen
      if (this.onopen) this.onopen();
    }, 0);
  }

  addEventListener(event: string, handler: (event: any) => void) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(handler);
  }

  removeEventListener(event: string, handler: (event: any) => void) {
    this.listeners.get(event)?.delete(handler);
  }

  dispatchEvent(_event: Event): boolean {
    return true;
  }
}

describe('SseMcpTransport', () => {
  let originalEventSource: typeof globalThis.EventSource;

  beforeEach(() => {
    vi.clearAllMocks();
    originalEventSource = globalThis.EventSource;
    (globalThis as any).EventSource = MockEventSource;
    _mockFireEndpoint = true; // Reset to default
    _mockEndpointUrl = null; // Reset to default
  });

  afterEach(() => {
    globalThis.EventSource = originalEventSource;
  });

  describe('send() — external URL', () => {
    it('calls netFetch with the correct endpoint URL and POST options', async () => {
      mockNetFetch.mockRejectedValue(new Error('Network error'));

      const transport = new SseMcpTransport('https://mcp.example.com/sse');
      await transport.connect();

      const msg: JsonRpcMessage = { jsonrpc: '2.0', method: 'tools/list' };

      await expect(transport.send(msg)).rejects.toThrow('MCP SSE POST failed');

      expect(mockNetFetch).toHaveBeenCalledTimes(1);
      expect(mockNetFetch).toHaveBeenCalledWith(
        'https://mcp.example.com/sse',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      // Verify the body contains the correct JSON-RPC message
      const callArg = mockNetFetch.mock.calls[0][1];
      const parsedBody = JSON.parse(callArg.body);
      expect(parsedBody).toMatchObject({
        jsonrpc: '2.0',
        method: 'tools/list',
      });
      expect(parsedBody).toHaveProperty('id');
    });

    it('passes an abort signal from the controller in send()', async () => {
      mockNetFetch.mockRejectedValue(new Error('Network error'));

      const transport = new SseMcpTransport('https://mcp.example.com/sse');
      await transport.connect();

      const msg: JsonRpcMessage = { jsonrpc: '2.0', method: 'tools/list' };

      await expect(transport.send(msg)).rejects.toThrow();

      expect(mockNetFetch).toHaveBeenCalledTimes(1);
      // The netFetch call should include a signal (from abortController)
      const callArg = mockNetFetch.mock.calls[0][1];
      expect(callArg).toHaveProperty('signal');
      expect(callArg.signal).toBeInstanceOf(AbortSignal);
    });

    it('uses a custom postEndpoint when provided by the server via endpoint event', async () => {
      // Set a custom endpoint URL different from the SSE URL
      _mockEndpointUrl = 'https://api.mcp.example.com/messages';
      mockNetFetch.mockRejectedValue(new Error('Network error'));

      const transport = new SseMcpTransport('https://mcp.example.com/sse');
      await transport.connect();

      const msg: JsonRpcMessage = { jsonrpc: '2.0', method: 'tools/list' };
      await expect(transport.send(msg)).rejects.toThrow();

      // Should use the custom postEndpoint, not the original SSE URL
      expect(mockNetFetch).toHaveBeenCalledWith(
        'https://api.mcp.example.com/messages',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });
  });

  describe('notify() — external URL', () => {
    it('calls netFetch with the correct endpoint URL and POST options', async () => {
      mockNetFetch.mockResolvedValue(new Response(null, { status: 200 }));

      const transport = new SseMcpTransport('https://mcp.example.com/sse');
      await transport.connect();

      const msg: JsonRpcMessage = { jsonrpc: '2.0', method: 'notifications/initialized' };
      await transport.notify(msg);

      expect(mockNetFetch).toHaveBeenCalledTimes(1);
      expect(mockNetFetch).toHaveBeenCalledWith(
        'https://mcp.example.com/sse',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      // Verify the body contains the correct JSON-RPC notification
      const callArg = mockNetFetch.mock.calls[0][1];
      const parsedBody = JSON.parse(callArg.body);
      expect(parsedBody).toMatchObject({
        jsonrpc: '2.0',
        method: 'notifications/initialized',
      });
    });

    it('does not throw when netFetch fails (fire-and-forget)', async () => {
      mockNetFetch.mockRejectedValue(new Error('Network error'));

      const transport = new SseMcpTransport('https://mcp.example.com/sse');
      await transport.connect();

      const msg: JsonRpcMessage = { jsonrpc: '2.0', method: 'notifications/initialized' };

      // notify() should not throw — it swallows errors
      await expect(transport.notify(msg)).resolves.toBeUndefined();
    });
  });

  describe('connect()', () => {
    it('connects successfully with a valid SSE URL', async () => {
      mockNetFetch.mockRejectedValue(new Error('Network error'));

      const transport = new SseMcpTransport('https://mcp.example.com/sse');
      await transport.connect();

      expect(transport.isConnected()).toBe(true);
    });

    it('uses the SSE URL as the default postEndpoint when not provided by server', async () => {
      // Disable the endpoint event so postEndpoint is never set by the server
      _mockFireEndpoint = false;
      mockNetFetch.mockRejectedValue(new Error('Network error'));

      const transport = new SseMcpTransport('https://mcp.example.com/sse');
      await transport.connect();

      const msg: JsonRpcMessage = { jsonrpc: '2.0', method: 'tools/list' };
      await expect(transport.send(msg)).rejects.toThrow();

      // Should fall back to the original SSE URL for POST
      expect(mockNetFetch).toHaveBeenCalledWith(
        'https://mcp.example.com/sse',
        expect.any(Object),
      );
    });
  });

  describe('close()', () => {
    it('closes the connection and EventSource', async () => {
      mockNetFetch.mockRejectedValue(new Error('Network error'));

      const transport = new SseMcpTransport('https://mcp.example.com/sse');
      await transport.connect();

      // The EventSource mock's close is a vi.fn()
      const esCloseSpy = (transport as any).eventSource?.close;

      await transport.close();

      expect(transport.isConnected()).toBe(false);
      expect(esCloseSpy).toHaveBeenCalled();
    });

    it('rejects pending requests on close', async () => {
      mockNetFetch.mockRejectedValue(new Error('Network error'));

      const transport = new SseMcpTransport('https://mcp.example.com/sse');
      await transport.connect();

      // Send a message — this will add a pending request
      const msg: JsonRpcMessage = { jsonrpc: '2.0', method: 'tools/list' };
      const sendPromise = transport.send(msg);

      // Immediately close — this should reject the pending request
      await transport.close();

      await expect(sendPromise).rejects.toThrow('MCP transport closed');
    });
  });
});
