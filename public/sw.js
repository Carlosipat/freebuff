const CACHE = 'retrai-v7';
const STATIC_CACHE = 'retrai-static-v6';

/**
 * Bump this version string whenever you make changes to the service worker
 * logic or caching strategy. The version is only used for logging — the
 * browser detects SW updates by byte-comparing the file.
 */
const SW_VERSION = '7';

const PRECACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
];

// Offline fallback HTML — shown when the user is offline and the page isn't cached
const OFFLINE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Offline — Retrai</title>
  <style>
    body {
      margin: 0;
      height: 100dvh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #1a1a1a;
      color: #ececec;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      text-align: center;
      padding: 24px;
    }
    .offline-card {
      max-width: 360px;
    }
    .offline-icon {
      font-size: 48px;
      margin-bottom: 16px;
    }
    h1 {
      font-size: 20px;
      margin-bottom: 8px;
    }
    p {
      color: #a8a8a8;
      font-size: 14px;
      line-height: 1.6;
      margin-bottom: 24px;
    }
    .retry-btn {
      background: #d97706;
      color: #fff;
      border: none;
      border-radius: 8px;
      padding: 10px 24px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    .retry-btn:hover {
      background: #b45309;
    }
    .retry-btn:active {
      transform: scale(0.97);
    }
  </style>
</head>
<body>
  <div class="offline-card">
    <div class="offline-icon">📡</div>
    <h1>No connection</h1>
    <p>You're offline. Some features may be unavailable until your connection is restored. Cached conversations are still accessible.</p>
    <button class="retry-btn" onclick="location.reload()">Try again</button>
  </div>
</body>
</html>`;

self.addEventListener('install', e => {
  e.waitUntil(
    Promise.all([
      caches.open(CACHE).then(cache => cache.addAll(PRECACHE)),
      caches.open(STATIC_CACHE).then(cache => {
        // Cache the offline page ourselves
        const response = new Response(OFFLINE_HTML, {
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
        return cache.put('/offline.html', response);
      }),
    ]).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE && k !== STATIC_CACHE).map(k => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // Never cache API calls, CDN scripts, dynamic services, or Vite dev server paths
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/chat') ||
    url.pathname.startsWith('/conversations') ||
    url.pathname.startsWith('/projects') ||
    url.pathname.startsWith('/tools') ||
    url.pathname.startsWith('/artifacts') ||
    url.pathname.startsWith('/settings') ||
    url.pathname.startsWith('/preview') ||
    url.pathname.startsWith('/files') ||
    url.pathname.startsWith('/node_modules/') ||
    url.hostname.includes('onrender.com') ||
    url.hostname.includes('groq.com') ||
    url.hostname.includes('openrouter.ai') ||
    url.hostname.includes('pollinations.ai') ||
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('puter.com') ||
    url.hostname.includes('js.puter.com') ||
    url.hostname.includes('cdnjs.cloudflare.com') ||
    url.hostname.includes('unpkg.com') ||
    url.hostname.includes('cdn.jsdelivr.net')
  ) {
    // Network-first for CDN assets (they change)
    if (url.hostname.includes('cdn')) {
      e.respondWith(
        fetch(e.request).catch(() => caches.match(e.request)),
      );
      return;
    }
    return;
  }

  // Non-GET requests — skip cache
  if (e.request.method !== 'GET') return;

  // HTML pages: network-first with offline fallback
  if (url.pathname === '/' || url.pathname.endsWith('.html')) {
    e.respondWith(
      fetch(e.request)
        .then(response => {
          const clone = response.clone();
          caches.open(CACHE).then(cache => cache.put(e.request, clone));
          return response;
        })
        .catch(() =>
          caches.match(e.request).then(cached =>
            cached || caches.match('/offline.html'),
          ),
        ),
    );
    return;
  }

  // Static assets: cache-first with offline fallback
  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached;
      return fetch(e.request)
        .then(response => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE).then(cache => cache.put(e.request, clone));
          }
          return response;
        })
        .catch(() => caches.match('/offline.html'));
    }),
  );
});
