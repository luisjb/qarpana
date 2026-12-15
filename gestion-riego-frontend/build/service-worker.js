// CACHE_VERSION is replaced by the prebuild script on every build
const CACHE_VERSION = '1797369728816';
const CACHE_NAME = `qarpana-v${CACHE_VERSION}`;

// Install: take control immediately, no pre-caching (CRA assets are already hashed)
self.addEventListener('install', (event) => {
    self.skipWaiting();
});

// Activate: delete ALL old caches that don't match current version
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) =>
            Promise.all(
                cacheNames
                    .filter(name => name !== CACHE_NAME)
                    .map(name => caches.delete(name))
            )
        ).then(() => self.clients.claim())
    );
});

// Fetch strategy:
//   - Navigation (HTML pages): network-first, fallback to cache
//   - API calls (/api/): network-only (never cache)
//   - Static assets (/static/): cache-first (hashed filenames don't change)
//   - Everything else: network-first
self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // Skip non-GET and cross-origin
    if (event.request.method !== 'GET' || !url.origin.startsWith(self.location.origin.split(':')[0])) {
        return;
    }

    // Never cache API calls
    if (url.pathname.startsWith('/api/')) {
        return;
    }

    // Cache-first for hashed static assets (they never change content)
    if (url.pathname.startsWith('/static/')) {
        event.respondWith(
            caches.match(event.request).then(cached => {
                if (cached) return cached;
                return fetch(event.request).then(response => {
                    if (response.ok) {
                        const clone = response.clone();
                        caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
                    }
                    return response;
                });
            })
        );
        return;
    }

    // Network-first for everything else (HTML, manifests, etc.)
    event.respondWith(
        fetch(event.request)
            .then(response => {
                if (response.ok && event.request.mode === 'navigate') {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
                }
                return response;
            })
            .catch(() => {
                // Offline fallback: return cached HTML for navigation
                if (event.request.mode === 'navigate') {
                    return caches.match('/');
                }
            })
    );
});

// Listen for SKIP_WAITING message from the app (for manual update trigger)
self.addEventListener('message', (event) => {
    if (event.data?.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});
