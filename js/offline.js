/* Deezi Street Radar - offline maps for the Mississippi Gulf Coast.
 * Saves OpenFreeMap vector tiles (zoom 0-14, the map's full detail; deeper zooms are drawn from zoom 14),
 * the label fonts, and camera and police spots, so the map works with no signal.
 * OpenFreeMap's terms allow user-started offline downloads of at most 3,000 tiles and 50 MB each,
 * with at most 4 requests at a time, so the Coast is split into two areas and each stops at 50 MB.
 * Satellite photos are not saved (they need a signal).
 */
(function (R) {
  'use strict';
  if (!R.app) return;   // the map could not start (no WebGL)
  var A = R.app, map = A.map, $ = function (id) { return document.getElementById(id); };
  var CACHE = 'rlm-offline-v1', META = 'rlm:offline:v1';
  var MAX_TILES = 3000, MAX_BYTES = 50 * 1024 * 1024, PARALLEL = 4, MAXZ = 14;
  // [south, west, north, east]
  var AREAS = [
    { id: 'west', name: 'West Coast', places: 'Waveland, Bay St. Louis, Diamondhead, Kiln and Picayune', bb: [30.22, -89.76, 30.62, -89.25] },
    { id: 'east', name: 'East Coast', places: 'Pass Christian, Long Beach, Gulfport and Biloxi', bb: [30.28, -89.27, 30.50, -88.78] }
  ];
  var RANGES = ['0-255', '256-511', '8192-8447'];
  var job = null;

  function meta() { try { return JSON.parse(localStorage.getItem(META) || '{}'); } catch (e) { return {}; } }
  function setMeta(m) { try { localStorage.setItem(META, JSON.stringify(m)); } catch (e) {} }
  function mb(b) { return (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + ' MB'; }

  function tileXY(lat, lon, z) {
    var n = Math.pow(2, z), r = lat * Math.PI / 180;
    return [Math.floor((lon + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)];
  }
  function tileList(bb, tpl) {
    var out = [];
    for (var z = 0; z <= MAXZ; z++) {
      var a = tileXY(bb[2], bb[1], z), b = tileXY(bb[0], bb[3], z);
      for (var x = a[0]; x <= b[0]; x++) for (var y = a[1]; y <= b[1]; y++)
        out.push(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y));
    }
    return out;
  }
  function glyphUrls() {
    var out = [];
    RLMStyle.FONTS.forEach(function (f) { RANGES.forEach(function (r) { out.push(RLMStyle.GLYPHS.replace('{fontstack}', f).replace('{range}', r)); }); });
    return out;
  }

  function supported() { return 'caches' in window && 'serviceWorker' in navigator && !A.inPreview && window.isSecureContext; }

  // ---------- download ----------
  function download(area) {
    if (job) return;
    if (!navigator.onLine) { A.toast('You need a signal to download. Try again when you are online.'); return; }
    var ac = new AbortController();
    job = { area: area, ac: ac, done: 0, total: 0, bytes: 0, failed: 0 };
    progress();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    var cache, tpl, list;
    caches.open(CACHE).then(function (c) {
      cache = c;
      return fetch(RLMStyle.TILES, { signal: ac.signal, cache: 'no-store' });
    }).then(function (r) {
      if (!r.ok) throw new Error('Map server said ' + r.status);
      return cache.put(RLMStyle.TILES, r.clone()).then(function () { return r.json(); });
    }).then(function (tj) {
      tpl = tj.tiles[0];
      list = tileList(area.bb, tpl);
      if (list.length > MAX_TILES) throw new Error('That area needs ' + list.length + ' map pieces, over the 3,000 limit. Zoom in and try again.');
      list = list.concat(glyphUrls());
      job.total = list.length + 1;
      var i = 0;
      function worker() {
        if (ac.signal.aborted || i >= list.length) return Promise.resolve();
        var url = list[i++];
        return cache.match(url).then(function (hit) {
          if (hit) { job.done++; progress(); return; }
          return fetch(url, { signal: ac.signal }).then(function (r) {
            if (!r.ok) { job.failed++; return; }
            return r.clone().blob().then(function (b) {
              job.bytes += b.size;
              if (job.bytes > MAX_BYTES) { ac.abort(); job.tooBig = true; return; }
              return cache.put(url, r);
            });
          }).catch(function (e) { if (!ac.signal.aborted) job.failed++; }).then(function () { job.done++; progress(); });
        }).then(worker);
      }
      var ws = []; for (var k = 0; k < PARALLEL; k++) ws.push(worker());
      return Promise.all(ws);
    }).then(function () {
      if (job.tooBig) throw new Error('Stopped at 50 MB, the map server\'s limit for one download.');
      if (ac.signal.aborted) throw new Error('cancelled');
      // cameras and police spots for the area: one request, kept until deleted
      return R.spots.downloadArea(area.bb[0], area.bb[1], area.bb[2], area.bb[3], ac.signal).then(function (n) { job.spots = n; },
        function () { job.spotsFailed = true; });
    }).then(function () {
      job.done = job.total; progress();
      var m = meta();
      m[area.id] = { t: Date.now(), tiles: list.length, bytes: job.bytes, tpl: tpl, failed: job.failed, spots: job.spots, bb: area.bb, name: area.name };
      setMeta(m);
      var msg = area.name + ' saved for offline use (' + mb(job.bytes) + (job.spots != null ? ', ' + job.spots + ' camera and police spots' : '') + ').';
      if (job.failed) msg += ' ' + job.failed + ' map pieces failed; download again to fill them in.';
      if (job.spotsFailed) msg += ' Camera spots did not download; try again later.';
      finish(); A.toast(msg, 7000); A.say(area.name + ' map is ready for offline use.');
    }).catch(function (e) {
      var why = e && e.message === 'cancelled' || (ac.signal.aborted && !job.tooBig) ? 'Download cancelled. Pieces already saved stay on the phone.'
        : (e && e.message || 'Download failed');
      finish(); A.toast(why, 7000);
    });
  }
  function finish() { job = null; $('dl').hidden = true; }
  function cancel() { if (job) job.ac.abort(); }

  function progress() {
    if (!job) return;
    var box = $('dl'), pct = job.total ? Math.min(100, job.done / job.total * 100) : 0;
    if (box.hidden || !box.firstChild) {
      box.innerHTML = '<div class="area">Mississippi Coast</div><div class="name"></div><div class="pct"></div>' +
        '<div class="ring"><svg viewBox="0 0 62 62"><circle cx="31" cy="31" r="27" stroke="#3a414b"/><circle class="arc" cx="31" cy="31" r="27" stroke="#22e3ff" stroke-dasharray="0 170"/></svg>' +
        '<button aria-label="Cancel download">×</button></div><div class="small" style="margin-top:8px;color:#aab3bd"></div>';
      box.querySelector('button').onclick = cancel;
      box.hidden = false;
    }
    box.querySelector('.name').textContent = job.area.name;
    box.querySelector('.pct').textContent = job.total ? 'Downloading: ' + pct.toFixed(pct < 10 ? 1 : 0) + '%' : 'Starting…';
    box.querySelector('.arc').setAttribute('stroke-dasharray', (pct / 100 * 169.6).toFixed(1) + ' 170');
    box.querySelector('.small').textContent = mb(job.bytes) + ' so far';
  }

  // ---------- delete ----------
  function remove(id) {
    var m = meta(), it = m[id]; if (!it) return;
    var keep = {};
    Object.keys(m).forEach(function (k) { if (k !== id && m[k].tpl) tileList(m[k].bb, m[k].tpl).forEach(function (u) { keep[u] = 1; }); });
    caches.open(CACHE).then(function (c) {
      return Promise.all(tileList(it.bb, it.tpl).filter(function (u) { return !keep[u]; }).map(function (u) { return c.delete(u); }));
    }).then(function () {
      R.spots.deleteArea(it.bb[0], it.bb[1], it.bb[2], it.bb[3]);
      delete m[id]; setMeta(m); A.toast(it.name + ' offline map deleted.'); open();
    });
  }

  // ---------- sheet ----------
  function viewArea() {
    var b = map.getBounds();
    return { id: 'view', name: 'This map view', places: 'what the screen shows now', bb: [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()] };
  }
  function open() {
    A.openSheet('Offline maps', function (body) {
      if (!supported()) {
        body.appendChild(A.el('p', null, A.inPreview ? 'Offline maps work in the installed app or on GitHub Pages, not in this preview.'
          : 'This browser cannot save maps. Use Chrome on https or localhost.'));
        return;
      }
      body.appendChild(A.el('p', null, 'Download before you drive. With no signal the street map, labels, cameras and police spots still show. Routes, search and satellite photos need a signal.'));
      var m = meta();
      AREAS.concat([viewArea()]).forEach(function (a) {
        var row = A.el('div', 'pack'), saved = m[a.id];
        row.appendChild(A.el('b', null, a.name));
        row.appendChild(A.el('span', 'small', a.places));
        var n = a.id === 'view' ? tileList(a.bb, '{z}/{x}/{y}').length : null;
        if (saved) row.appendChild(A.el('span', 'small', 'Saved ' + new Date(saved.t).toLocaleDateString() + ' · ' + mb(saved.bytes) +
          (saved.spots != null ? ' · ' + saved.spots + ' spots' : '') + (saved.failed ? ' · ' + saved.failed + ' pieces missing' : '')));
        else if (n != null) row.appendChild(A.el('span', 'small', n > MAX_TILES ? 'Too big (' + n + ' pieces). Zoom in to under 3,000.' : n + ' map pieces'));
        var bs = A.el('div', 'btns'), dl = A.el('button', 'btn', saved ? 'Update' : 'Download');
        dl.disabled = !!job || (n != null && n > MAX_TILES);
        dl.onclick = function () { A.closeSheet(); download(a); };
        bs.appendChild(dl);
        if (saved) { var del = A.el('button', 'btn ghost', 'Delete'); del.onclick = function () { remove(a.id); }; bs.appendChild(del); }
        row.appendChild(bs); body.appendChild(row);
      });
      var est = A.el('p', 'small', ''); body.appendChild(est);
      if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(function (e) {
        est.textContent = 'This app uses ' + mb(e.usage || 0) + ' on the phone.';
      });
      body.appendChild(A.el('p', 'small', 'Map pieces from OpenFreeMap (OpenStreetMap data). The map updates weekly online; tap Update now and then to refresh the saved copy.'));
    });
  }

  R.offline = { open: open, download: download, _test: { tileList: tileList, glyphUrls: glyphUrls } };
})(window.RLM);
