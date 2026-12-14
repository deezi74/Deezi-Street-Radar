/* Deezi Street Radar service worker: app works offline, recent map tiles are kept,
 * and downloaded Coast areas (Offline maps) are served with no signal. */
var SHELL = 'rlm-shell-v8', TILES = 'rlm-tiles-v1', OFFLINE = 'rlm-offline-v1', MAX_TILES = 1500;
var FILES = ['./', 'index.html', 'css/app.css', 'js/config.js', 'js/style.js', 'js/blips.js', 'js/verified.js', 'js/spots.js',
  'js/reports.js', 'js/voices.js', 'js/picker.js', 'js/gas.js', 'js/intro.js', 'js/app.js', 'js/route.js', 'js/copilot.js', 'js/rides3d.js', 'js/buildings.js', 'js/chips.js', 'js/offline.js',
  'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(SHELL).then(function (c) {
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== SHELL && k !== TILES && k !== OFFLINE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function trim() {
  caches.open(TILES).then(function (c) { c.keys().then(function (ks) {
    if (ks.length > MAX_TILES) ks.slice(0, ks.length - MAX_TILES).forEach(function (k) { c.delete(k); });
  }); });
}
function keep(req, r) { if (r && r.ok) { var copy = r.clone(); caches.open(TILES).then(function (c) { c.put(req, copy); trim(); }); } return r; }
function withTimeout(p, ms) {
  return new Promise(function (ok, no) { var t = setTimeout(function () { no(new Error('timeout')); }, ms); p.then(function (r) { clearTimeout(t); ok(r); }, function (e) { clearTimeout(t); no(e); }); });
}
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname === 'tiles.openfreemap.org') {
    var versioned = /\.pbf$/.test(u.pathname);   // tiles carry a dated version in the path, fonts never change
    if (versioned) {
      // saved copy first (tiles at a given version never change), then the network
      e.respondWith(caches.match(e.request).then(function (hit) {
        return hit || fetch(e.request).then(function (r) { return keep(e.request, r); });
      }));
      return;
    }
    // tile index (points at this week's tiles): network, and with no signal the one saved with Offline maps
    e.respondWith(withTimeout(fetch(e.request), 6000).then(function (r) { return keep(e.request, r); }).catch(function () {
      return caches.open(OFFLINE).then(function (c) { return c.match(e.request); }).then(function (hit) { return hit || caches.match(e.request); });
    }));
    return;
  }
  if (u.hostname === 'basemap.nationalmap.gov') {
    // satellite photos: network first, recent ones kept
    e.respondWith(fetch(e.request).then(function (r) { return keep(e.request, r); }).catch(function () { return caches.match(e.request); }));
    return;
  }
  if (u.origin === location.origin) {
    // app files: always ask the server (no stale browser copy), saved copy when offline
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(function (r) {
      if (r.ok) { var copy = r.clone(); caches.open(SHELL).then(function (c) { c.put(e.request, copy); }); }
      return r;
    }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
  }
});
