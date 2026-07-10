// Pet Paradise - Service Worker (stale-while-revalidate, v1.1.0)
// Strategy:
//   /api/*                   -> network-only, never cache
//   .html / navigate         -> network-first, fallback to cache
//   .js / .mjs (code)        -> network-first, fallback to cache  (v1.7.2: 代码更新即时生效，修音效缓存旧 app.js)
//   static media (css/img/font/audio) -> cache-first, ~1y
// Bumping CACHE_VERSION on deploy purges every prior cache in activate.
const CACHE_VERSION = 'pp-v1.17-2026-06-03-redo-creature-anims';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const HTML_CACHE = `${CACHE_VERSION}-html`;
const STATIC_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000; // 1 year
const CRITICAL_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/app.js',
  '/animal-theme.css',
];
// 代码（JS）走 network-first：先网络拿最新，离线/失败再回退缓存。
// 这样部署新版后用户能立刻拿到新 app.js（含音效逻辑），不再被旧缓存卡住。
const CODE_EXT_RE = /\.(?:js|mjs|css)(?:\?.*)?$/i;
// 静态媒体（css/图片/音频/字体）仍 cache-first，~1y——内容稳定、强缓存收益大。
const STATIC_EXT_RE = /\.(?:png|jpg|jpeg|gif|svg|webp|avif|ogg|mp3|wav|woff2?|ttf|otf|ico)(?:\?.*)?$/i;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(STATIC_CACHE);
      // best-effort: don't fail install if a single asset 404s
      await Promise.all(CRITICAL_ASSETS.map(async (url) => {
        try { await cache.add(new Request(url, { cache: 'reload' })); } catch (_) {}
      }));
    } catch (_) {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys
        .filter(k => k !== STATIC_CACHE && k !== HTML_CACHE)
        .map(k => caches.delete(k)));
    } catch (_) {}
    try { await self.clients.claim(); } catch (_) {}
  })());
});

function isNavigationRequest(req) {
  return req.mode === 'navigate' || (req.method === 'GET' && req.headers.get('accept')?.includes('text/html'));
}

async function networkFirstHtml(req) {
  const cache = await caches.open(HTML_CACHE);
  try {
    const fresh = await fetch(req);
    if (fresh && fresh.ok) cache.put(req, fresh.clone()).catch(() => {});
    return fresh;
  } catch (_) {
    const cached = await cache.match(req) || await cache.match('/index.html') || await caches.match('/index.html');
    if (cached) return cached;
    return new Response('Offline', { status: 503, statusText: 'Offline' });
  }
}

// network-first for code (.js/.mjs): always try network first so新版 app.js/admin.js 即时生效；
// 网络失败（离线）才回退到 STATIC_CACHE 里的旧副本。成功时顺手更新缓存做离线兜底。
async function networkFirstCode(req) {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const fresh = await fetch(req, { cache: 'no-store' });
    if (fresh && fresh.ok && req.method === 'GET') {
      cache.put(req, fresh.clone()).catch(() => {});
    }
    return fresh;
  } catch (_) {
    const cached = await cache.match(req);
    if (cached) return cached;
    return new Response('', { status: 504, statusText: 'Gateway Timeout' });
  }
}

async function cacheFirstStatic(req) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(req);
  if (cached) {
    // honor maxAge: if the cached entry is older than 1y, refresh in background
    const dateHeader = cached.headers.get('date');
    const ageMs = dateHeader ? (Date.now() - Date.parse(dateHeader)) : 0;
    if (ageMs < STATIC_MAX_AGE_MS) return cached;
  }
  try {
    const fresh = await fetch(req);
    if (fresh && fresh.ok && (req.method === 'GET')) {
      cache.put(req, fresh.clone()).catch(() => {});
    }
    return fresh;
  } catch (_) {
    if (cached) return cached;
    return new Response('', { status: 504, statusText: 'Gateway Timeout' });
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // POST/PUT/DELETE: passthrough
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (url.origin !== self.location.origin) return; // cross-origin: passthrough

  // /api/* -> never cache
  if (url.pathname.startsWith('/api/')) return;

  // navigation / HTML -> network-first
  if (isNavigationRequest(req) || url.pathname.endsWith('.html')) {
    event.respondWith(networkFirstHtml(req));
    return;
  }

  // code (.js/.mjs) -> network-first（修音效：旧 app.js 缓存不再卡住新版）
  if (CODE_EXT_RE.test(url.pathname)) {
    event.respondWith(networkFirstCode(req));
    return;
  }

  // static media (css/img/font/audio) -> cache-first
  if (STATIC_EXT_RE.test(url.pathname)) {
    event.respondWith(cacheFirstStatic(req));
    return;
  }

  // everything else: passthrough
});
