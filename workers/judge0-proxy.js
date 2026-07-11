/**
 * Judge0 Proxy Worker — Puter Workers
 * =====================================
 *
 * Proxies code execution requests to a self-hosted Judge0 CE instance.
 * Holds the Judge0 auth token server-side so it never leaks to clients.
 *
 * ## Routes
 *   POST /api/submit              — Submit source code for execution
 *   GET  /api/status?token=...    — Poll for execution results
 *   GET  /api/health              — Health check
 *
 * ## Deployment
 * Deploy from the app (console/devtools):
 *   const source = await fetch('/workers/judge0-proxy.js').then(r => r.text());
 *   const { url } = await puter.workers.create('judge0-proxy', source);
 *   console.log('Worker live at:', url);
 *
 * Or via workerService.ts:
 *   import { deployWorker } from '@/services/workerService';
 *   import WORKER_SOURCE from '@/workers/judge0-proxy.js?raw';
 *   const { url } = await deployWorker('judge0-proxy', WORKER_SOURCE);
 *
 * ## Configuration (edit these before deploying):
 *   JUDGE0_BASE_URL  — Your self-hosted Judge0 instance URL
 *   JUDGE0_AUTH_TOKEN — Judge0 API auth token (if configured on your instance)
 *
 * ## Rate limiting
 *   Simple in-memory sliding-window limiter (per source IP).
 *   Default: 10 submissions / 60 seconds per IP.
 *   Resets when the Worker restarts.
 *
 *   ⚠️ Caveat: If Puter scales this Worker to multiple instances, each instance
 *      has its own in-memory rate limit map. The limit is per-instance, not global.
 *      This is acceptable for abuse protection — an attacker would need to
 *      discover and rotate through N instances to bypass it, which is significantly
 *      harder than hitting a single endpoint.
 *
 * ## Security (defense in depth)
 *   1. The Judge0 auth token lives ONLY in this Worker — never in the client bundle.
 *   2. Configure a firewall / security group on your Judge0 server to ONLY accept
 *      inbound connections from Puter's IP ranges (not the open internet).
 *      This prevents direct access even if the Worker URL is somehow discovered.
 *   3. Keep `X-Auth-Token` enabled on your Judge0 instance regardless — the Worker
 *      is the only thing that holds the token, so even if the network layer fails,
 *      the auth layer still blocks.
 */

// ════════════════════════════════════════════════════════════════
// !! EDIT THESE BEFORE DEPLOYING !!
// ════════════════════════════════════════════════════════════════
const JUDGE0_BASE_URL = 'http://localhost:2358';   // Your Judge0 server URL
const JUDGE0_AUTH_TOKEN = '';                       // Your Judge0 auth token (leave empty if not configured)
// ════════════════════════════════════════════════════════════════

const RATE_LIMIT_MAX = 10;           // max submissions per window
const RATE_LIMIT_WINDOW_MS = 60_000; // 60-second sliding window

// ─── Rate Limiter (in-memory, per source IP) ───
const rateLimitMap = new Map();

function checkRateLimit(ip) {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  let timestamps = rateLimitMap.get(ip);
  if (!timestamps) {
    timestamps = [];
    rateLimitMap.set(ip, timestamps);
  }

  // Purge entries outside the window
  const valid = timestamps.filter(t => t > windowStart);
  rateLimitMap.set(ip, valid);

  if (valid.length >= RATE_LIMIT_MAX) {
    const oldest = valid[0];
    const retryAfter = Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000);
    return { allowed: false, retryAfter };
  }

  valid.push(now);
  return { allowed: true };
}

// ─── IP Extraction Helper ───
function getClientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp;
  return 'unknown';
}

// ─── Judge0 Auth Headers ───
function authHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (JUDGE0_AUTH_TOKEN) {
    headers['X-Auth-Token'] = JUDGE0_AUTH_TOKEN;
  }
  return headers;
}

// ─── Health Check ───
router.get('/api/health', async () => {
  return {
    status: 'ok',
    timestamp: new Date().toISOString(),
  };
});

// ─── Submit Code ───
router.post('/api/submit', async (event) => {
  const clientIp = getClientIp(event.request);

  // Rate limit check
  const { allowed, retryAfter } = checkRateLimit(clientIp);
  if (!allowed) {
    return new Response(JSON.stringify({
      error: 'Rate limit exceeded',
      retry_after: retryAfter,
      message: 'Too many submissions. Try again later.',
    }), {
      status: 429,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': String(retryAfter),
      },
    });
  }

  // Parse request body
  const body = await event.request.json();
  const { source_code, language_id, stdin } = body;

  if (!source_code || !language_id) {
    return new Response(JSON.stringify({
      error: 'Missing required fields: source_code, language_id',
    }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Forward to Judge0 (wait=false → get token, client polls later)
  try {
    const judge0Res = await fetch(
      `${JUDGE0_BASE_URL}/submissions?base64_encoded=true&wait=false`,
      {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          source_code,
          language_id,
          stdin: stdin || '',
          compiler_options: '',
          command_line_arguments: '',
        }),
      },
    );

    const judge0Data = await judge0Res.json();

    if (!judge0Res.ok) {
      return new Response(JSON.stringify({
        error: 'Judge0 submission failed',
        status: judge0Res.status,
        detail: judge0Data,
      }), {
        status: judge0Res.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return { token: judge0Data.token };
  } catch (err) {
    return new Response(JSON.stringify({
      error: 'Failed to reach Judge0 server',
      detail: err.message || String(err),
    }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

// ─── Poll for Status / Results ───
router.get('/api/status', async (event) => {
  const url = new URL(event.request.url);
  const token = url.searchParams.get('token');

  if (!token) {
    return new Response(JSON.stringify({ error: 'Missing token parameter' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const judge0Res = await fetch(
      `${JUDGE0_BASE_URL}/submissions/${token}?base64_encoded=true&fields=stdout,stderr,status,exit_code,time,memory,compile_output,message,wall_time`,
      { headers: authHeaders() },
    );

    const judge0Data = await judge0Res.json();

    if (!judge0Res.ok) {
      return new Response(JSON.stringify({
        error: 'Judge0 status check failed',
        status: judge0Res.status,
        detail: judge0Data,
      }), {
        status: judge0Res.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Pass through the full Judge0 response (base64-encoded fields)
    return judge0Data;
  } catch (err) {
    return new Response(JSON.stringify({
      error: 'Failed to reach Judge0 server',
      detail: err.message || String(err),
    }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

// ─── 404 catch-all ───
router.all('/{path.+)', async () => {
  return new Response(JSON.stringify({ error: 'Not found' }), {
    status: 404,
    headers: { 'Content-Type': 'application/json' },
  });
});
