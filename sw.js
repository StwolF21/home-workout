// Offline support. Serves from cache first, then refreshes the cache in the background.
importScripts('data.js');
const CACHE = 'hw-v3';
const FILES = ['./', 'index.html', 'style.css', 'data.js', 'logic.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
// Pictures are saved for offline use too. If one fails, the app still installs.
const PICS = [];
self.DATA.EXERCISES.forEach((x) => { if (x.pic && x.pic === x.id) PICS.push('img/' + x.id + '_0.jpg', 'img/' + x.id + '_1.jpg'); });
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES).then(() => Promise.all(PICS.map((p) => c.add(p).catch(() => {}))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
