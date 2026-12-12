/* Deezi Street Radar - fixed spots from OpenStreetMap (police stations and cameras).
 * Fetched live from the Overpass API in the viewer's own browser, in 0.1 degree cells,
 * cached in localStorage for 12 hours. These are FIXED locations people mapped in OSM,
 * not live police positions.
 */
(function (R) {
  'use strict';

  var ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
  ];
  var TTL = 12 * 3600 * 1000;
  var KEY = 'rlm:cell:v1:';
  var PACK = 'rlm:pack:v1:';   // offline download: kept until the area is deleted or downloaded again

  var KINDS = {
    police:   { name: 'Police stations', color: '#2f7bff', glyph: 'star', alert: false, threat: true, short: 'Police station' },
    speed:    { name: 'Speed cameras', color: '#ffb400', glyph: 'cam', alert: true, threat: true, say: 'Speed camera', short: 'Speed camera', cam: true },
    redlight: { name: 'Red-light cameras', color: '#ff2d3d', glyph: 'light', alert: true, threat: true, say: 'Red light camera', short: 'Red-light camera', cam: true },
    alpr:     { name: 'Plate readers (Flock, ALPR)', color: '#b04dff', glyph: 'lpr', alert: true, threat: true, say: 'Plate reader camera', short: 'Plate reader camera', cam: true },
    traffic:  { name: 'Traffic cameras', color: '#1fbf6a', glyph: 'cam', alert: false, threat: false, cam: true },
    cctv:     { name: 'Other surveillance cameras', color: '#7d8794', glyph: 'cam', alert: false, threat: false }
  };

  function classify(t) {
    var st = (t['surveillance:type'] || '').toLowerCase();
    var enf = (t.enforcement || '').toLowerCase();
    var who = [t.manufacturer, t.brand, t.operator, t.name].join(' ');
    if (t.amenity === 'police') return 'police';
    if (t.highway === 'speed_camera' || enf === 'maxspeed' || enf === 'average_speed') return 'speed';
    if (enf === 'traffic_signals' || t.red_light_camera === 'yes') return 'redlight';
    if (st === 'alpr' || st === 'anpr' || /flock|alpr|license plate|licence plate/i.test(who)) return 'alpr';
    if (t.man_made === 'surveillance' && (t.surveillance === 'traffic' || /traffic/i.test(t['surveillance:zone'] || ''))) return 'traffic';
    if (t.man_made === 'surveillance') return 'cctv';
    return null;
  }

  function label(kind, t) {
    var n = t.name || t.operator || t.brand || t.manufacturer || '';
    return n ? String(n).slice(0, 80) : KINDS[kind].name.replace(/s$/, '');
  }

  function query(s, w, n, e) {
    var bb = '(' + s + ',' + w + ',' + n + ',' + e + ')';
    return '[out:json][timeout:25];(' +
      'nwr["amenity"="police"]' + bb + ';' +
      'node["highway"="speed_camera"]' + bb + ';' +
      'node["man_made"="surveillance"]' + bb + ';' +
      'relation["type"="enforcement"]' + bb + ';' +
      ');out center tags;';
  }

  function cellsFor(bounds, max) {
    var s = Math.floor(bounds.getSouth() * 10), n = Math.floor(bounds.getNorth() * 10);
    var w = Math.floor(bounds.getWest() * 10), e = Math.floor(bounds.getEast() * 10);
    var out = [];
    for (var y = s; y <= n; y++) for (var x = w; x <= e; x++) out.push(x + '_' + y);
    // nearest to center first
    var cy = (s + n) / 2, cx = (w + e) / 2;
    out.sort(function (a, b) {
      var pa = a.split('_'), pb = b.split('_');
      return (Math.abs(pa[0] - cx) + Math.abs(pa[1] - cy)) - (Math.abs(pb[0] - cx) + Math.abs(pb[1] - cy));
    });
    return out.slice(0, max || 12);
  }

  var mem = {};          // cell -> items
  var pending = {};
  var queue = [];
  var busy = false;
  var listeners = [];
  var status = { loading: 0, error: null };

  function readCache(cell, anyAge) {
    try {
      var raw = localStorage.getItem(KEY + cell);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!anyAge && Date.now() - o.t > TTL) return null;
      return o.items;
    } catch (e) { return null; }
  }
  function readPack(cell) {
    try { var o = JSON.parse(localStorage.getItem(PACK + cell) || 'null'); return o ? o.items : null; } catch (e) { return null; }
  }
  function cellOf(lat, lon) { return Math.floor(lon * 10) + '_' + Math.floor(lat * 10); }
  function writeCache(cell, items) {
    try { localStorage.setItem(KEY + cell, JSON.stringify({ t: Date.now(), items: items })); }
    catch (e) { // full: drop old cells
      try { Object.keys(localStorage).filter(function (k) { return k.indexOf(KEY) === 0; }).slice(0, 20)
        .forEach(function (k) { localStorage.removeItem(k); }); } catch (e2) {}
    }
  }

  function parse(json) {
    var items = [];
    (json.elements || []).forEach(function (el) {
      var t = el.tags || {};
      var kind = classify(t);
      if (!kind) return;
      var lat = el.lat != null ? el.lat : el.center && el.center.lat;
      var lon = el.lon != null ? el.lon : el.center && el.center.lon;
      if (lat == null || lon == null) return;
      var dir = parseFloat(t['camera:direction'] || t.direction);
      items.push({ id: el.type[0] + el.id, kind: kind, lat: lat, lon: lon, name: label(kind, t),
        op: t.operator ? String(t.operator).slice(0, 60) : '', dir: isNaN(dir) ? null : dir,
        osm: 'https://www.openstreetmap.org/' + el.type + '/' + el.id });
    });
    return items;
  }

  function fetchCell(cell, tryIdx) {
    var p = cell.split('_');
    var w = (p[0] / 10).toFixed(1), s = (p[1] / 10).toFixed(1);
    var e = ((+p[0] + 1) / 10).toFixed(1), n = ((+p[1] + 1) / 10).toFixed(1);
    var ep = ENDPOINTS[(tryIdx || 0) % ENDPOINTS.length];
    return fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(query(s, w, n, e)) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(parse)
      .catch(function (err) {
        if ((tryIdx || 0) < ENDPOINTS.length - 1) return fetchCell(cell, (tryIdx || 0) + 1);
        throw err;
      });
  }

  function pump() {
    if (busy || !queue.length) return;
    busy = true;
    var cell = queue.shift();
    status.loading = queue.length + 1;
    emit();
    fetchCell(cell).then(function (items) {
      mem[cell] = items; writeCache(cell, items); status.error = null;
    }).catch(function (err) {
      // no signal: keep the offline copy or an older saved copy
      var old = readPack(cell) || readCache(cell, true);
      if (old) mem[cell] = old; else status.error = String(err && err.message || err);
    }).then(function () {
      delete pending[cell]; busy = false; status.loading = queue.length; emit();
      setTimeout(pump, 400);
    });
  }

  function loadCells(cells) {
    cells.forEach(function (c) {
      if (mem[c] || pending[c]) return;
      var cached = readCache(c);
      if (cached) { mem[c] = cached; return; }
      var pack = readPack(c);
      if (pack) { mem[c] = pack; if (!navigator.onLine) return; } // show the offline copy at once, refresh when online
      pending[c] = 1; queue.push(c);
    });
    emit(); pump();
  }
  function load(bounds) { loadCells(cellsFor(bounds)); }

  // cells a route passes through (and their neighbours), nearest first
  function loadAlong(coords, max) {
    var seen = {}, out = [];
    coords.forEach(function (c) {
      for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) {
        var lon = c[0] + dx * 0.004, lat = c[1] + dy * 0.004;   // ~400 m either side
        var id = cellOf(lat, lon);
        if (!seen[id]) { seen[id] = 1; out.push(id); }
      }
    });
    loadCells(out.slice(0, max || 60));
  }

  // one Overpass request for a whole area, saved per cell with no expiry (offline maps)
  function downloadArea(s, w, n, e, signal) {
    var ep = ENDPOINTS[0];
    return fetch(ep, { method: 'POST', signal: signal, headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(query(s, w, n, e).replace('[timeout:25]', '[timeout:90]')) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        var items = parse(j), by = {};
        for (var y = Math.floor(s * 10); y <= Math.floor(n * 10); y++)
          for (var x = Math.floor(w * 10); x <= Math.floor(e * 10); x++) by[x + '_' + y] = [];
        items.forEach(function (it) { var c = cellOf(it.lat, it.lon); if (by[c]) by[c].push(it); });
        Object.keys(by).forEach(function (c) {
          try { localStorage.setItem(PACK + c, JSON.stringify({ t: Date.now(), items: by[c] })); } catch (err) {}
          mem[c] = by[c];
        });
        emit();
        return items.length;
      });
  }
  function deleteArea(s, w, n, e) {
    for (var y = Math.floor(s * 10); y <= Math.floor(n * 10); y++)
      for (var x = Math.floor(w * 10); x <= Math.floor(e * 10); x++) try { localStorage.removeItem(PACK + x + '_' + y); } catch (err) {}
  }

  // general Overpass helper (nearby places for the quick chips)
  function overpass(q, tryIdx) {
    var ep = ENDPOINTS[(tryIdx || 0) % ENDPOINTS.length];
    return fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function (err) { if ((tryIdx || 0) < ENDPOINTS.length - 1) return overpass(q, (tryIdx || 0) + 1); throw err; });
  }

  // ---------- checks: checked stations, state camera ban, spots hidden by the user ----------
  var V = window.RLM_VERIFIED || { police: [], AREA: null, MS: [] };
  var HIDE = 'rlm:hidden:v1', GEO = 'rlm:geo:v1:';
  function inArea(it) { var a = V.AREA; return a && it.lat >= a[0] && it.lat <= a[2] && it.lon >= a[1] && it.lon <= a[3]; }
  function inPoly(lat, lon, poly) {
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var yi = poly[i][0], xi = poly[i][1], yj = poly[j][0], xj = poly[j][1];
      if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  function hidden() { try { return JSON.parse(localStorage.getItem(HIDE) || '{}'); } catch (e) { return {}; } }
  function hide(id) { var h = hidden(); h[id] = Date.now(); try { localStorage.setItem(HIDE, JSON.stringify(h)); } catch (e) {} emit(); }
  function unhideAll() { try { localStorage.removeItem(HIDE); } catch (e) {} emit(); }
  var dropped = { police: 0, banned: 0, hidden: 0 };

  var checked = [];   // geocoded checked stations
  function geocodeChecked() {
    var list = V.police || [], i = 0;
    function next() {
      if (i >= list.length) return;
      var v = list[i++], key = GEO + v.id + ':' + v.street;
      var hit = null;
      try { hit = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
      if (hit) { add(v, hit); next(); return; }
      var url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us' +
        '&street=' + encodeURIComponent(v.street) + '&city=' + encodeURIComponent(v.city) +
        '&state=Mississippi&postalcode=' + encodeURIComponent(v.zip);
      fetch(url).then(function (r) { return r.json(); }).then(function (rows) {
        if (rows && rows[0]) {
          var g = { lat: +rows[0].lat, lon: +rows[0].lon, exact: !/road|postcode|city|town|village|hamlet|county|state|suburb|neighbourhood/.test(rows[0].addresstype || 'road') };
          try { localStorage.setItem(key, JSON.stringify(g)); } catch (e) {}
          add(v, g);
        }
      }).catch(function () {}).then(function () { setTimeout(next, 1100); }); // Nominatim: max 1 request a second
    }
    function add(v, g) {
      checked.push({ id: 'v-' + v.id, kind: 'police', lat: g.lat, lon: g.lon, name: v.name, op: '',
        verified: true, exact: !!g.exact, address: v.street + ', ' + v.city + ', MS ' + v.zip, phone: v.phone || '',
        source: v.source, osm: '' });
      emit();
    }
    next();
  }

  function all() {
    var out = [], seen = {}, h = hidden();
    dropped = { police: 0, banned: 0, hidden: 0 };
    Object.keys(mem).forEach(function (c) {
      mem[c].forEach(function (it) {
        if (seen[it.id]) return; seen[it.id] = 1;
        if (h[it.id]) { dropped.hidden++; return; }
        if (it.kind === 'police' && (V.police || []).length && inArea(it)) { dropped.police++; return; }
        if ((it.kind === 'speed' || it.kind === 'redlight') && V.MS && V.MS.length && inPoly(it.lat, it.lon, V.MS)) { dropped.banned++; return; }
        out.push(it);
      });
    });
    checked.forEach(function (it) { if (!h[it.id]) out.push(it); });
    return out;
  }

  function emit() { listeners.forEach(function (f) { f(); }); }

  // Speed limit of the nearest mapped road (OSM maxspeed tag). Returns {mph, road} or null.
  function speedLimit(lat, lon) {
    var q = '[out:json][timeout:10];way(around:25,' + lat.toFixed(5) + ',' + lon.toFixed(5) +
      ')["highway"]["maxspeed"];out tags 3;';
    return fetch(ENDPOINTS[0], { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(q) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var el = j && j.elements && j.elements[0];
        if (!el) return null;
        var ms = String(el.tags.maxspeed);
        var m = ms.match(/(\d+)/);
        if (!m) return null;
        var v = +m[1];
        var mph = /mph/i.test(ms) ? v : Math.round(v / 1.609);
        return { mph: mph, road: el.tags.name || el.tags.ref || '' };
      }).catch(function () { return null; });
  }

  geocodeChecked();

  R.spots = {
    KINDS: KINDS, load: load, loadAlong: loadAlong, downloadArea: downloadArea, deleteArea: deleteArea, overpass: overpass, all: all, status: status, speedLimit: speedLimit, classify: classify,
    hide: hide, unhideAll: unhideAll, dropped: function () { return dropped; }, verified: V,
    onChange: function (f) { listeners.push(f); }
  };
})(window.RLM = window.RLM || {});
