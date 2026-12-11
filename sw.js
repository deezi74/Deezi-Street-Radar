/* Deezi Street Radar service worker: app works offline, recent map tiles are kept. */
var SHELL = 'rlm-shell-v2', TILES = 'rlm-tiles-v1', MAX_TILES = 1500;
var FILES = ['./', 'index.html', 'css/app.css', 'js/config.js', 'js/style.js', 'js/blips.js', 'js/verified.js', 'js/spots.js',
  'js/reports.js', 'js/app.js', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(SHELL).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== SHELL && k !== TILES; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function trim() {
  caches.open(TILES).then(function (c) { c.keys().then(function (ks) {
    if (ks.length > MAX_TILES) ks.slice(0, ks.length - MAX_TILES).forEach(function (k) { c.delete(k); });
  }); });
}
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname === 'tiles.openfreemap.org') {
    // map tiles and fonts: network first, fall back to saved copy when offline
    e.respondWith(fetch(e.request).then(function (r) {
      if (r.ok) { var copy = r.clone(); caches.open(TILES).then(function (c) { c.put(e.request, copy); trim(); }); }
      return r;
    }).catch(function () { return caches.match(e.request); }));
    return;
  }
  if (u.origin === location.origin) {
    // app files: network first so updates show, cache when offline
    e.respondWith(fetch(e.request).then(function (r) {
      if (r.ok) { var copy = r.clone(); caches.open(SHELL).then(function (c) { c.put(e.request, copy); }); }
      return r;
    }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
  }
});
