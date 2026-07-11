/**
 * Echo Worker — Puter Workers example template
 * ==============================================
 *
 * Deploy from frontend-react:
 *   import { deployWorker } from '@/services/workerService';
 *   const { url } = await deployWorker('echo', source);
 *
 * Then call it:
 *   fetch(`${url}/api/echo`, { method: 'POST', body: JSON.stringify({ hello: 'world' }) });
 *
 * router is a global provided by the Puter Workers runtime.
 */

// ─── Health / status ───
router.get('/api/health', async () => {
  return {
    status: 'ok',
    timestamp: new Date().toISOString(),
  };
});

// ─── Echo POST body ───
router.post('/api/echo', async (event) => {
  const body = await event.request.json();
  return {
    message: 'Echo reply',
    you_sent: body,
    timestamp: new Date().toISOString(),
  };
});

// ─── Reverse a string ───
router.get('/api/reverse', async (event) => {
  const url = new URL(event.request.url);
  const text = url.searchParams.get('text') || '';
  return {
    original: text,
    reversed: text.split('').reverse().join(''),
  };
});

// ─── 404 catch-all ───
router.all('/{path.+)', async () => {
  return new Response(JSON.stringify({ error: 'Not found' }), {
    status: 404,
    headers: { 'Content-Type': 'application/json' },
  });
});
