// Service worker de Smart Prospect : rend l'app installable et utilisable hors ligne.
// Seuls les fichiers de l'app sont mis en cache. Les appels à OpenStreetMap, PageSpeed, etc.
// passent toujours par le réseau (ils ne sont jamais interceptés).
const CACHE = 'smart-prospect-v10';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192-v2.png', './icon-512-v2.png', './icon-maskable-512-v2.png', './apple-touch-icon-v2.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // réseau normal
  // Page de l'app : réseau d'abord (pour recevoir les mises à jour), cache si hors ligne.
  // Les ouvertures par partage (?text=…) reçoivent la même page.
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request, { cache: 'no-store' }).then(r => {
      const copy = r.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); return r;
    }).catch(() => caches.match('./index.html')));
    return;
  }
  // Icônes et manifest : cache d'abord.
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
