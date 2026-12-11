// Pradeep Classes Management — Progressive Web App Service Worker
// Security policy: ONLY cache public static shell assets.
// NEVER cache supabase.co API calls, auth tokens, or authenticated student/finance data.
const CACHE_NAME = 'pradeep-classes-static-v4';

// Static public shell assets ONLY
const STATIC_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/theme-init.js',
  '/pwa-init.js',
  '/logo.png',
  '/logo.webp',
  '/og-cover.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/favicon.svg',
  '/robots.txt'
];

function isSensitiveOrApiRequest(url, request) {
  if (request.method !== 'GET') return true;
  if (request.headers && request.headers.has('authorization')) return true;

  const hostname = url.hostname.toLowerCase();
  const pathname = url.pathname.toLowerCase();

  if (
    hostname === 'supabase.co' ||
    hostname.endsWith('.supabase.co') ||
    hostname.endsWith('.supabase.in')
  ) {
    return true;
  }

  if (
    pathname.startsWith('/rest/v1/') ||
    pathname.startsWith('/auth/v1/') ||
    pathname.startsWith('/storage/v1/') ||
    pathname.startsWith('/functions/v1/') ||
    pathname.startsWith('/realtime/v1/') ||
    pathname.startsWith('/api/')
  ) {
    return true;
  }

  return false;
}

async function clearAllCaches() {
  const keys = await caches.keys();
  await Promise.all(keys.map((key) => caches.delete(key)));
}

// 1. Install Event — Pre-cache public static shell only
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_SHELL).catch((err) => {
        console.warn('[PWA SW] Pre-caching static assets failed:', err);
      });
    })
  );
});

// 2. Activate Event — Purge all legacy caches (including v2 caches that may contain API data)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              return caches.delete(key);
            }
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

// 3. Message Event — Purge caches immediately on user sign-out
self.addEventListener('message', (event) => {
  if (event.data && (event.data.type === 'SIGN_OUT' || event.data.type === 'CLEAR_USER_CACHES')) {
    event.waitUntil(
      clearAllCaches().then(() => {
        return caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_SHELL).catch(() => {}));
      })
    );
  }
});

// 4. Fetch Event — Strictly bypass Cache Storage for all API/Supabase traffic
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Skip non-HTTP(S) schemes (browser extensions, etc.)
  if (!url.protocol.startsWith('http')) {
    return;
  }

  // SECURITY: Never intercept or cache Supabase / auth / API requests
  if (isSensitiveOrApiRequest(url, request)) {
    return;
  }

  // Only handle same-origin static shell & public assets
  if (url.origin !== self.location.origin) {
    return;
  }

  // A. Navigation requests (SPA HTML shell) -> Network-First with static shell fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => {
        return caches.match('/index.html').then((fallback) => fallback || caches.match('/'));
      })
    );
    return;
  }

  // B. Unhashed root scripts/manifest -> Network-First with cache fallback so updates apply immediately
  if (
    url.pathname === '/manifest.json' ||
    url.pathname === '/theme-init.js' ||
    url.pathname === '/pwa-init.js'
  ) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return networkResponse;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // C. Public Static Assets (hashed /assets/* bundles, images, icons, fonts) -> Cache-First
  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    STATIC_SHELL.includes(url.pathname) ||
    /\.(?:js|css|png|jpg|jpeg|svg|webp|woff|woff2|ttf|ico)$/i.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) {
          fetch(request)
            .then((freshResponse) => {
              if (freshResponse && freshResponse.status === 200 && freshResponse.type === 'basic') {
                caches.open(CACHE_NAME).then((cache) => cache.put(request, freshResponse)).catch(() => {});
              }
            })
            .catch(() => {});
          return cachedResponse;
        }

        return fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return networkResponse;
        });
      })
    );
  }
});
