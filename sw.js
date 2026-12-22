const CACHE_NAME = 'bf-pwa-v30-2';
const APP_SHELL = [
    './',
    './index.html',
    './style.css',
    './app.js',
    './analytics.js',
    './catalogue-search.js',
    './notebook-core.js',
    './organisations.js',
    './manifest.json',
    './event-config.json',
    './fonts/playfair-display.woff2',
    './fonts/inter.woff2',
    './assets/floorplan.webp',
    './assets/icon-256.png',
    './assets/icon-512.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => Promise.all(
                APP_SHELL.map((url) => cache.add(url).catch(() => null))
            ))
    );
});

self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (!url.protocol.startsWith('http')) return;

    if (
        url.hostname.endsWith('sharepoint.com') ||
        url.hostname === 'script.google.com' ||
        url.hostname === 'script.googleusercontent.com'
    ) {
        event.respondWith(fetch(req));
        return;
    }

    if (url.pathname.endsWith('.json')) {
        event.respondWith(
            fetch(req)
                .then((networkRes) => {
                    if (networkRes.ok) {
                        const clone = networkRes.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
                    }
                    return networkRes;
                })
                .catch(() => caches.match(req, { ignoreSearch: true }))
        );
        return;
    }

    event.respondWith(
        caches.match(req).then((cached) => {
            if (cached) return cached;
            return fetch(req).then((networkRes) => {
                if (networkRes.ok && url.origin === self.location.origin) {
                    const clone = networkRes.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
                }
                return networkRes;
            });
        })
    );
});