const CACHE_NAME = 'kuvhura-shell-v13';
const APP_SHELL = [
  './',
  './index.html',
  './chart-interactions.js',
  './observatory-console.js',
  './observatory-layers.css',
  './observatory-layers.js',
  './manifest.json',
  './pwa-192x192.png',
  './pwa-512x512.png',
  './pwa-maskable-512x512.png',
  './apple-touch-icon.png',
  './favicon.ico',
  './public/assets/aistudio/Code_Generated_Image_eb225bc7.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/') || url.pathname.endsWith('_cache.json') || url.pathname.endsWith('.apk')) return;

  if (request.mode === 'navigate') {
    const network = fetch(request);
    event.waitUntil(network.then(response => {
      if (response.ok) return caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
    }, () => {}).catch(error => console.warn('Could not cache navigation:', error)));
    event.respondWith(
      network
        .catch(async () => (await caches.match(request)) || (await caches.match('./index.html')))
    );
    return;
  }

  if (url.pathname.endsWith('.js') || url.pathname.endsWith('.json') || url.pathname.endsWith('.css')) {
    const network = fetch(request);
    event.waitUntil(network.then(response => {
      if (response.ok && !url.pathname.endsWith('/api-config.js')) {
        return caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
      }
    }, () => {}).catch(error => console.warn('Could not cache frontend asset:', error)));
    event.respondWith(
      network
        .catch(() => caches.match(request))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request))
  );
});
