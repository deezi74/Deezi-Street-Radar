/* Deezi Street Radar - main app.
 * GPS follow, GTA-style HUD, fixed police/camera spots (OpenStreetMap), driver reports,
 * alerts, wanted stars, themes, 2D/3D, search and waypoint.
 */
(function (R) {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var KINDS = R.spots.KINDS, TYPES = R.reports.TYPES, B = R.blips;
  var START = { lat: 30.3088, lon: -89.3301 }; // Bay St. Louis, MS
  var PREFS_KEY = 'rlm:prefs:v1';

  // ---------- error banner ----------
  var errs = [];
  function showErr(msg) {
    if (errs.indexOf(msg) < 0) errs.push(msg);   // keep the first error on top; it is usually the cause
    var e = $('err'); e.textContent = errs.slice(0, 3).join('\n'); e.hidden = false;
    clearTimeout(showErr.t); showErr.t = setTimeout(function () { e.hidden = true; errs = []; }, 12000);
  }
  window.addEventListener('error', function (e) {
    var where = e.filename ? ' (' + String(e.filename).split('/').pop().split('?')[0] + ':' + e.lineno + ')' : '';
    showErr('Something went wrong: ' + (e.message || 'unknown error') + where);
  });

  // ---------- prefs ----------
  var P = { theme: 'night', threeD: true, mode: 'drive', headingUp: true, sound: true, voice: true, limits: true,
    show: { police: true, speed: true, redlight: true, alpr: true, traffic: true, cctv: false },
    showR: { police: true, accident: true, camera: true, roadwork: true, hazard: true } };
  try { var saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null'); if (saved) {
    Object.keys(saved).forEach(function (k) { if (k === 'show' || k === 'showR') Object.assign(P[k], saved[k]); else P[k] = saved[k]; });
  } } catch (e) {}
  if (!RLMStyle.palettes[P.theme]) P.theme = 'night';
  // added Dec 13: ride marker, voice style, "You are on" street label (defaults keep the original look)
  if (!B.RIDES || !B.RIDES.some(function (r) { return r.id === P.ride; })) P.ride = 'arrow';
  if (!R.voices || !R.voices.STYLES.some(function (v) { return v.id === P.voiceStyle; })) P.voiceStyle = 'standard';
  if (P.streetLabel == null) P.streetLabel = true;
  if (['2d', '3d', 'sat'].indexOf(P.view) < 0) P.view = P.threeD ? '3d' : '2d';
  P.threeD = P.view === '3d';
  function save() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(P)); } catch (e) {} }

  // ---------- state ----------
  var S = { pos: null, acc: null, heading: 0, speed: 0, follow: true, demo: null, lastFix: null,
    waypoint: null, limit: null, limitAt: null, alerted: {}, audio: null, gpsWatch: null, compass: null };
  var inPreview = /claude\.ai|claudeusercontent|claude\.site/.test(location.hostname) || window.self !== window.top;

  // ---------- geo helpers ----------
  var RAD = Math.PI / 180;
  function dist(a, b) {
    var dLat = (b.lat - a.lat) * RAD, dLon = (b.lon - a.lon) * RAD;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
  function bearing(a, b) {
    var y = Math.sin((b.lon - a.lon) * RAD) * Math.cos(b.lat * RAD);
    var x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((b.lon - a.lon) * RAD);
    return (Math.atan2(y, x) / RAD + 360) % 360;
  }
  function angDiff(a, b) { var d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }
  function fmtDist(m) { var ft = m * 3.28084; return ft < 1000 ? Math.round(ft / 10) * 10 + ' ft' : (m / 1609.34).toFixed(m < 16000 ? 1 : 0) + ' mi'; }
  function ago(t) { var m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; }
  function circle(c, r) {
    var pts = [], n = 48;
    for (var i = 0; i <= n; i++) {
      var a = i / n * 2 * Math.PI;
      pts.push([c.lon + (r / (111320 * Math.cos(c.lat * RAD))) * Math.cos(a), c.lat + (r / 110540) * Math.sin(a)]);
    }
    return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} };
  }
  function fc(f) { return { type: 'FeatureCollection', features: f }; }

  // ---------- map ----------
  document.body.dataset.theme = P.theme;
  var map;
  try { map = new maplibregl.Map({
    container: 'map', style: RLMStyle.build(P.theme, P.threeD, P.view === 'sat'),
    center: [START.lon, START.lat], zoom: 15, pitch: P.threeD ? 55 : P.view === 'sat' ? 30 : 0, maxPitch: 75,
    attributionControl: false, dragRotate: true, pitchWithRotate: true
  }); } catch (err) {
    // no WebGL (old phone, battery saver, or a locked-down browser): say so plainly instead of a blank screen
    var box = $('err'); box.hidden = false;
    box.textContent = 'This browser can\'t draw the map because WebGL is turned off. Open Street Radar in Chrome on your phone, ' +
      'or turn on hardware acceleration in the browser settings, then reload.';
    return;
  }
  map.addControl(new maplibregl.AttributionControl({ compact: true,
    customAttribution: 'Spots: <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> via Overpass · Routes: <a href="https://project-osrm.org" target="_blank">OSRM</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank">Fix the map</a>' }), 'bottom-left');
  map.touchZoomRotate.enableRotation();

  var tileErrShown = false;
  map.on('error', function (e) {
    var m = String(e && e.error && e.error.message || '');
    if (!tileErrShown && (e.sourceId === 'omt' || /fetch|tiles|NetworkError|Failed/i.test(m))) {
      tileErrShown = true;
      toast(inPreview ? 'The preview window blocks map tiles and GPS. Open the app from your phone to see the live map.'
        : navigator.onLine ? 'Map tiles could not load. Check your internet connection.'
        : 'No signal. Areas you downloaded in Offline maps still show.', 8000);
    }
  });

  function addImages() {
    Object.keys(KINDS).forEach(function (k) { if (!map.hasImage('fx-' + k)) map.addImage('fx-' + k, B.fixed(k, KINDS[k].color, KINDS[k].glyph), { pixelRatio: B.S }); });
    Object.keys(TYPES).forEach(function (t) { if (!map.hasImage('rp-' + t)) map.addImage('rp-' + t, B.report(t, TYPES[t].color, 0), { pixelRatio: B.S }); });
    if (!map.hasImage('player')) map.addImage('player', B.player('#ffffff'), { pixelRatio: B.S });
    if (!map.hasImage('wp')) map.addImage('wp', B.waypoint(), { pixelRatio: B.S });
    if (B.RIDES) B.RIDES.forEach(function (r) { if (r.id !== 'arrow' && !map.hasImage('ride-' + r.id)) map.addImage('ride-' + r.id, B.ride(r.id), { pixelRatio: B.S }); });
  }
  // ---------- ride marker (added Dec 13) ----------
  function rideInfo() { return (B.RIDES || []).filter(function (r) { return r.id === P.ride; })[0] || { id: 'arrow', glow: null }; }
  function paintRide() {
    if (!map.getLayer('me')) return;
    var r = rideInfo();
    map.setLayoutProperty('me', 'icon-image', r.id === 'arrow' ? 'player' : 'ride-' + r.id);
    if (map.getLayer('me-glow')) {
      map.setPaintProperty('me-glow', 'circle-color', r.glow || '#ffffff');
      map.setPaintProperty('me-glow', 'circle-opacity', r.glow ? 0.45 : 0);
    }
  }
  function setRide(id) { P.ride = id; save(); paintRide(); emit('ride'); }

  function addOverlays() {
    addImages();
    var src = function (id) { if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: fc([]) }); };
    ['acc', 'wpline', 'route', 'ring', 'places', 'spots', 'reps', 'me', 'wp'].forEach(src);
    map.addLayer({ id: 'ring', type: 'line', source: 'ring', paint: { 'line-color': '#22e3ff', 'line-width': 2, 'line-opacity': 0.7, 'line-dasharray': [2, 2] } });
    map.addLayer({ id: 'acc', type: 'fill', source: 'acc', paint: { 'fill-color': '#3ea0ff', 'fill-opacity': 0.12 } });
    // GTA-style purple route line
    map.addLayer({ id: 'route-glow', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#c23bff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 6, 17, 22], 'line-blur': 6, 'line-opacity': 0.55 } });
    map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#d36bff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 17, 10] } });
    map.addLayer({ id: 'places', type: 'circle', source: 'places',
      paint: { 'circle-color': ['get', 'color'], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 5, 16, 9],
        'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2, 'circle-pitch-alignment': 'viewport' } });
    map.addLayer({ id: 'places-label', type: 'symbol', source: 'places', minzoom: 13,
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-anchor': 'top',
        'text-offset': [0, 0.9], 'text-max-width': 9, 'text-optional': true },
      paint: { 'text-color': '#ffffff', 'text-halo-color': '#000000', 'text-halo-width': 1.6 } });
    map.addLayer({ id: 'wpline', type: 'line', source: 'wpline', layout: { 'line-cap': 'round' },
      paint: { 'line-color': '#c23bff', 'line-width': 5, 'line-opacity': 0.85, 'line-dasharray': [1, 1.6] } });
    map.addLayer({ id: 'spots', type: 'symbol', source: 'spots', minzoom: 10,
      layout: { 'icon-image': ['concat', 'fx-', ['get', 'kind']], 'icon-allow-overlap': true, 'icon-ignore-placement': true,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 14, 0.85, 17, 1.05], 'icon-pitch-alignment': 'viewport' } });
    map.addLayer({ id: 'reps', type: 'symbol', source: 'reps',
      layout: { 'icon-image': ['concat', 'rp-', ['get', 'type']], 'icon-anchor': 'bottom', 'icon-allow-overlap': true,
        'icon-ignore-placement': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.7, 16, 1.1] } });
    map.addLayer({ id: 'wp', type: 'symbol', source: 'wp',
      layout: { 'icon-image': 'wp', 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
    // soft colored glow under the ride (none under the original arrow)
    map.addLayer({ id: 'me-glow', type: 'circle', source: 'me',
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 12, 17, 30], 'circle-blur': 0.9, 'circle-opacity': 0,
        'circle-color': '#ffffff', 'circle-pitch-alignment': 'map' } });
    map.addLayer({ id: 'me', type: 'symbol', source: 'me',
      layout: { 'icon-image': 'player', 'icon-rotate': ['get', 'rot'], 'icon-rotation-alignment': 'map',
        'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 17, 1.25] } });
    paintRide();
    refreshSpots(); refreshReports(); drawMe(); drawWaypoint();
    emit('style');
  }
  map.on('style.load', addOverlays);

  // police report blip flashes red/blue
  var phase = 0;
  setInterval(function () {
    phase = 1 - phase;
    try { if (map.hasImage('rp-police')) map.updateImage('rp-police', B.report('police', TYPES.police.color, phase)); } catch (e) {}
  }, 550);

  // ---------- spots ----------
  function visibleSpots() { return R.spots.all().filter(function (s) { return P.show[s.kind]; }); }
  function refreshSpots() {
    var s = map.getSource('spots'); if (!s) return;
    s.setData(fc(visibleSpots().map(function (it) {
      return { type: 'Feature', geometry: { type: 'Point', coordinates: [it.lon, it.lat] },
        properties: { id: it.id, kind: it.kind, name: it.name, op: it.op, osm: it.osm, verified: it.verified ? 1 : 0,
          exact: it.exact ? 1 : 0, address: it.address || '', phone: it.phone || '', source: it.source || '' } };
    })));
    var st = R.spots.status;
    $('barData').style.width = st.error ? '15%' : st.loading ? '55%' : (R.spots.all().length ? '100%' : '35%');
    updateLine();
  }
  R.spots.onChange(function () { refreshSpots(); checkNearby(); emit('spots'); });

  var loadT;
  map.on('moveend', function () {
    clearTimeout(loadT);
    loadT = setTimeout(function () { if (map.getZoom() >= 11) R.spots.load(map.getBounds()); }, 700);
  });

  // ---------- reports ----------
  function visibleReports() { return R.reports.all().filter(function (r) { return P.showR[r.type]; }); }
  function refreshReports() {
    var s = map.getSource('reps'); if (!s) return;
    s.setData(fc(visibleReports().map(function (r) {
      return { type: 'Feature', geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
        properties: { id: r.id, type: r.type, at: r.at, mine: r.mine ? 1 : 0, shared: r.shared ? 1 : 0 } };
    })));
  }
  R.reports.onChange(function () { refreshReports(); checkNearby(); emit('spots'); });
  setInterval(function () { refreshReports(); if (S.pos) R.reports.pull(S.pos.lat, S.pos.lon); }, 30000);

  // ---------- popups ----------
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function tag(kind, text) { var t = el('span', 'tag ' + kind, text); return t; }

  map.on('click', 'spots', function (e) {
    var p = e.features[0].properties, k = KINDS[p.kind];
    var box = el('div', 'pop');
    box.appendChild(el('b', null, p.name));
    var line = el('div', 'small', k.name.replace(/s$/, ''));
    line.appendChild(tag(+p.verified ? 'live' : 'fixed', +p.verified ? 'CHECKED' : 'MAPPED SPOT')); box.appendChild(line);
    if (+p.verified) {
      box.appendChild(el('div', 'small', p.address));
      if (p.phone) box.appendChild(el('div', 'small', 'Non-emergency: ' + p.phone));
      box.appendChild(el('div', 'small', 'Address from the agency\'s own website, checked ' + R.spots.verified.checked + '.' +
        (+p.exact ? '' : ' The pin may sit on the street rather than the building.')));
      var src = el('a', 'small', 'Agency website'); src.href = p.source; src.target = '_blank'; src.rel = 'noopener'; box.appendChild(src);
      box.appendChild(document.createTextNode(' · '));
      var dir = el('a', 'small', 'Directions');
      dir.href = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(p.address);
      dir.target = '_blank'; dir.rel = 'noopener'; box.appendChild(dir);
    } else {
      if (p.op) box.appendChild(el('div', 'small', 'Operator: ' + p.op));
      box.appendChild(el('div', 'small', 'Mapped by OpenStreetMap volunteers, so it can be out of date.'));
      var a = el('a', 'small', 'See or fix it on OpenStreetMap'); a.href = p.osm; a.target = '_blank'; a.rel = 'noopener';
      box.appendChild(a);
    }
    if (S.pos) box.appendChild(el('div', 'small', fmtDist(dist(S.pos, { lat: e.lngLat.lat, lon: e.lngLat.lng })) + ' away'));
    var bs = el('div', 'btns');
    var hideB = el('button', 'btn ghost', 'Wrong spot, hide it');
    hideB.onclick = function () { R.spots.hide(p.id); pop.remove(); toast('Hidden on this phone. Settings can bring it back.'); };
    bs.appendChild(hideB); box.appendChild(bs);
    var pop = new maplibregl.Popup({ offset: 14 }).setLngLat(e.lngLat).setDOMContent(box).addTo(map);
  });
  map.on('click', 'reps', function (e) {
    var p = e.features[0].properties, t = TYPES[p.type];
    var box = el('div', 'pop');
    box.appendChild(el('b', null, t.name));
    var line = el('div', 'small', 'Reported ' + ago(+p.at));
    line.appendChild(tag(+p.mine ? 'you' : 'live', +p.mine ? 'YOU' : 'DRIVER REPORT')); box.appendChild(line);
    box.appendChild(el('div', 'small', +p.shared ? 'Shared with everyone using the app.' : 'Only on this phone.'));
    var bs = el('div', 'btns');
    var gone = el('button', 'btn ghost', 'Not there');
    gone.onclick = function () { R.reports.notThere(p.id); popup.remove(); toast('Thanks. Removed it.'); };
    bs.appendChild(gone); box.appendChild(bs);
    var popup = new maplibregl.Popup({ offset: [0, -28] }).setLngLat(e.lngLat).setDOMContent(box).addTo(map);
  });
  map.on('click', 'poi-dot', function (e) {
    var f = e.features[0], p = f.properties, c = f.geometry.coordinates;
    var box = el('div', 'pop');
    box.appendChild(el('b', null, p['name:en'] || p.name));
    var kind = String(p.subclass || p.class || '').replace(/_/g, ' ');
    if (kind) box.appendChild(el('div', 'small', kind.charAt(0).toUpperCase() + kind.slice(1)));
    var bs = el('div', 'btns'), go = el('button', 'btn', 'Route here');
    go.onclick = function () { pp.remove(); if (R.route) R.route.to({ lat: c[1], lon: c[0], name: p['name:en'] || p.name }); };
    bs.appendChild(go); box.appendChild(bs);
    var pp = new maplibregl.Popup({ offset: 8 }).setLngLat(c).setDOMContent(box).addTo(map);
  });
  map.on('click', 'places', function (e) {
    var f = e.features[0], p = f.properties, c = f.geometry.coordinates;
    var box = el('div', 'pop');
    box.appendChild(el('b', null, p.name));
    if (p.kind) box.appendChild(el('div', 'small', p.kind));
    if (S.pos) box.appendChild(el('div', 'small', fmtDist(dist(S.pos, { lat: c[1], lon: c[0] })) + ' away'));
    var bs = el('div', 'btns'), go = el('button', 'btn', 'Route here');
    go.onclick = function () { pp.remove(); R.route.to({ lat: c[1], lon: c[0], name: p.name }); };
    bs.appendChild(go); box.appendChild(bs);
    var pp = new maplibregl.Popup({ offset: 10 }).setLngLat(c).setDOMContent(box).addTo(map);
  });
  ['spots', 'reps', 'poi-dot', 'places'].forEach(function (l) {
    map.on('mouseenter', l, function () { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', l, function () { map.getCanvas().style.cursor = ''; });
  });

  // long press / right click: waypoint or report here
  var pressT = null, pressAt = null;
  function spotMenu(lngLat) {
    var box = el('div', 'pop');
    box.appendChild(el('b', null, 'This spot'));
    var addr = addressAt({ lat: lngLat.lat, lon: lngLat.lng });
    if (addr) box.appendChild(el('div', 'small', addr));
    var bs = el('div', 'btns');
    var g = el('button', 'btn', 'Route here');
    g.onclick = function () { pop.remove(); R.route.to({ lat: lngLat.lat, lon: lngLat.lng, name: 'the pin' }); };
    bs.appendChild(g);
    var w = el('button', 'btn ghost', 'Set waypoint');
    w.onclick = function () { setWaypoint({ lat: lngLat.lat, lon: lngLat.lng }); pop.remove(); };
    var r = el('button', 'btn ghost', 'Report here');
    r.onclick = function () { pop.remove(); openReport({ lat: lngLat.lat, lon: lngLat.lng }); };
    bs.appendChild(w); bs.appendChild(r); box.appendChild(bs);
    var pop = new maplibregl.Popup({ offset: 8 }).setLngLat(lngLat).setDOMContent(box).addTo(map);
  }
  map.on('contextmenu', function (e) { spotMenu(e.lngLat); });
  map.on('touchstart', function (e) {
    if (e.originalEvent.touches.length !== 1) return;
    pressAt = e.point; clearTimeout(pressT);
    var ll = e.lngLat;
    pressT = setTimeout(function () { pressT = null; spotMenu(ll); }, 650);
  });
  map.on('touchmove', function (e) { if (pressT && pressAt && (Math.abs(e.point.x - pressAt.x) > 8 || Math.abs(e.point.y - pressAt.y) > 8)) { clearTimeout(pressT); pressT = null; } });
  map.on('touchend', function () { clearTimeout(pressT); pressT = null; });

  // ---------- me ----------
  function drawMe() {
    var me = map.getSource('me'), acc = map.getSource('acc');
    if (!me || !S.pos) return;
    me.setData(fc([{ type: 'Feature', geometry: { type: 'Point', coordinates: [S.pos.lon, S.pos.lat] }, properties: { rot: S.heading || 0 } }]));
    acc.setData(fc(S.acc && S.acc > 8 ? [circle(S.pos, Math.min(S.acc, 2000))] : []));
    drawWaypoint();
    streetLabel();
  }

  // ---------- "You are on" street label and addresses (added Dec 13) ----------
  // Uses the street names and house numbers inside the map tiles already on the phone, so it also works offline.
  function local(o) { var k = Math.cos(o.lat * RAD); return function (lon, lat) { return [(lon - o.lon) * 111320 * k, (lat - o.lat) * 110540]; }; }
  function segDist(p, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
    var x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1];
    return { d: Math.sqrt(x * x + y * y), brg: (Math.atan2(dx, dy) / RAD + 360) % 360 };
  }
  function nearestStreet(at, heading, maxM) {
    var feats = [];
    try { feats = map.querySourceFeatures('omt', { sourceLayer: 'transportation_name' }); } catch (e) { return null; }
    var tr = local(at), best = null;
    feats.forEach(function (f) {
      var name = f.properties && (f.properties['name:en'] || f.properties.name || f.properties.ref); if (!name) return;
      var g = f.geometry, lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      lines.forEach(function (ln) {
        for (var i = 1; i < ln.length; i++) {
          var r = segDist([0, 0], tr(ln[i - 1][0], ln[i - 1][1]), tr(ln[i][0], ln[i][1]));
          if (r.d > maxM) continue;
          // while moving, prefer the street that runs the way you are going
          var score = r.d + (heading != null ? Math.min(angDiff(r.brg, heading), angDiff((r.brg + 180) % 360, heading)) / 3 : 0);
          if (!best || score < best.score) best = { name: String(name), d: r.d, score: score };
        }
      });
    });
    return best;
  }
  function nearestNumber(at, maxM) {
    var feats = [];
    try { feats = map.querySourceFeatures('omt', { sourceLayer: 'housenumber' }); } catch (e) { return null; }
    var tr = local(at), best = null;
    feats.forEach(function (f) {
      var n = f.properties && f.properties.housenumber, c = f.geometry && f.geometry.coordinates; if (!n || !c || f.geometry.type !== 'Point') return;
      var q = tr(c[0], c[1]), d = Math.sqrt(q[0] * q[0] + q[1] * q[1]);
      if (d <= maxM && (!best || d < best.d)) best = { n: String(n), d: d };
    });
    return best;
  }
  var labelM = null, labelAt = 0;
  function streetLabel(force) {
    if (!P.streetLabel || !S.pos) { if (labelM) { labelM.remove(); labelM = null; } return; }
    if (!labelM) {
      var box = el('div', 'onst'); box.appendChild(el('small', null, 'You are on')); box.appendChild(el('b')); box.appendChild(el('span', 'addr'));
      labelM = new maplibregl.Marker({ element: box, anchor: 'bottom', offset: [0, -30], pitchAlignment: 'viewport', rotationAlignment: 'viewport' });
      labelM.setLngLat([S.pos.lon, S.pos.lat]).addTo(map); labelM._box = box; force = true;
    }
    labelM.setLngLat([S.pos.lon, S.pos.lat]);
    if (!force && Date.now() - labelAt < 1500) return;
    labelAt = Date.now();
    var st = nearestStreet(S.pos, S.speed > 2 ? S.heading : null, 40), box2 = labelM._box;
    box2.hidden = !st;
    if (!st) return;
    box2.querySelector('b').textContent = st.name;
    // house number shows once you are zoomed in close
    var hn = map.getZoom() >= 16.5 ? nearestNumber(S.pos, 45) : null;
    var sa = !hn && map.getZoom() >= 16.5 && R.buildings ? R.buildings.addressAt(S.pos, 45) : null;   // state address records
    box2.querySelector('.addr').textContent = hn ? 'Near ' + hn.n + ' ' + st.name : sa ? 'Near ' + sa : '';
  }
  map.on('zoomend', function () { streetLabel(true); });
  // address of any spot from the map tiles (for long press)
  function addressAt(p) {
    var st = nearestStreet(p, null, 60), hn = nearestNumber(p, 35);
    if (hn && st) return hn.n + ' ' + st.name;
    var sa = R.buildings && R.buildings.addressAt(p, 35); if (sa) return sa;
    return st ? st.name : '';
  }

  function follow(instant) {
    if (!S.pos || !S.follow) return;
    var opts = { center: [S.pos.lon, S.pos.lat], duration: instant ? 0 : 900, essential: true };
    if (P.headingUp && P.mode === 'drive') opts.bearing = S.heading || 0;
    if (P.mode === 'drive') {
      // keep the player low on screen like a game camera
      opts.padding = { top: Math.round(window.innerHeight * 0.35), bottom: 0, left: 0, right: 0 };
    } else opts.padding = { top: 0, bottom: 0, left: 0, right: 0 };
    map.easeTo(opts);
  }

  function onFix(lat, lon, acc, heading, speed, demo) {
    var now = Date.now(), prev = S.pos;
    S.pos = { lat: lat, lon: lon }; S.acc = acc;
    if (speed == null && prev && S.lastFix) speed = dist(prev, S.pos) / Math.max(0.5, (now - S.lastFix) / 1000);
    S.speed = speed || 0;
    if (heading != null && !isNaN(heading) && S.speed > 1) S.heading = heading;
    else if (prev && dist(prev, S.pos) > 4 && S.speed > 1.5) S.heading = bearing(prev, S.pos);
    else if (S.compass != null && S.speed < 1) S.heading = S.compass;
    S.lastFix = now;
    $('barGps').style.width = Math.max(10, Math.min(100, 100 - (acc || 50))) + '%';
    var mph = Math.round(S.speed * 2.23694);
    $('spd').textContent = S.speed < 0.4 ? '0' : String(mph);
    S.mph = S.speed < 0.4 ? 0 : mph;
    $('speedo').classList.toggle('over', !!(S.limit && S.mph > S.limit.mph));
    if (!prev) { map.jumpTo({ center: [lon, lat], zoom: P.mode === 'drive' ? 17 : 15 }); R.spots.load(map.getBounds()); }
    drawMe(); follow(false); updateLine(); checkNearby(); maybeLimit(); updateAlert();
    emit('fix');
    R.reports.pull(lat, lon);
  }

  function updateLine() {
    var t;
    if (S.demo) t = 'Demo drive (pretend GPS)';
    else if (S.pos) t = 'Live GPS ±' + Math.round((S.acc || 0) * 3.28) + ' ft';
    else t = S.gpsMsg || 'Waiting for GPS…';
    var st = R.spots.status;
    if (st.loading) t += ' · loading spots';
    else if (st.error) t += ' · spots offline';
    $('gpsline').textContent = t;
  }

  // speed limit from OSM (throttled)
  function maybeLimit() {
    if (!P.limits || !S.pos || S.speed < 2) return;
    if (S.limitAt && Date.now() - S.limitAt.t < 25000) return;
    if (S.limitAt && dist(S.limitAt.p, S.pos) < 150) return;
    S.limitAt = { t: Date.now(), p: S.pos };
    R.spots.speedLimit(S.pos.lat, S.pos.lon).then(function (l) {
      S.limit = l; $('limit').hidden = !l; if (l) $('lim').textContent = l.mph; updateAlert();
    });
  }

  // ---------- GPS ----------
  function startGPS() {
    if (!('geolocation' in navigator)) { S.gpsMsg = 'This browser has no GPS access'; updateLine(); return; }
    if (!window.isSecureContext) { S.gpsMsg = 'GPS needs https or localhost'; updateLine(); offerDemo(); return; }
    S.gpsWatch = navigator.geolocation.watchPosition(function (p) {
      if (S.demo) return;
      onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.coords.heading, p.coords.speed, false);
    }, function (err) {
      S.gpsMsg = err.code === 1 ? 'Location is blocked. Allow it in browser settings.' : 'No GPS fix yet';
      updateLine(); if (err.code === 1 || inPreview) offerDemo();
    }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  }
  function startCompass() {
    var h = function (e) {
      var a = e.webkitCompassHeading != null ? e.webkitCompassHeading : (e.absolute || e.type === 'deviceorientationabsolute') && e.alpha != null ? 360 - e.alpha : null;
      if (a == null) return;
      S.compass = a;
      if (S.pos && S.speed < 1 && !S.demo) { S.heading = a; drawMe(); if (P.headingUp && P.mode === 'drive' && S.follow) map.setBearing(a); }
    };
    if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute', h);
    else window.addEventListener('deviceorientation', h);
  }

  // demo drive along the Bay St. Louis beach and US-90 (pretend GPS, may not match every road)
  var DEMO = [[30.2995, -89.3238], [30.3040, -89.3262], [30.3090, -89.3292], [30.3135, -89.3292], [30.3172, -89.3270],
    [30.3195, -89.3190], [30.3215, -89.3080], [30.3230, -89.2990]];
  function startDemo() {
    stopDemo();
    var i = 0, f = 0, v = 15; // m/s ~ 34 mph
    var p = function (k) { return { lat: DEMO[k][0], lon: DEMO[k][1] }; };
    S.pos = null; S.follow = true; $('bCenter').hidden = true;
    S.demo = setInterval(function () {
      var a = p(i), b = p(i + 1), seg = dist(a, b);
      f += v / seg;
      while (f >= 1 && i < DEMO.length - 2) { f -= 1; i++; a = p(i); b = p(i + 1); seg = dist(a, b); }
      if (f >= 1) { i = 0; f = 0; a = p(0); b = p(1); }
      onFix(a.lat + (b.lat - a.lat) * f, a.lon + (b.lon - a.lon) * f, 6, bearing(a, b), v, true);
    }, 1000);
    updateLine(); toast('Demo drive started. Tap Stop demo in settings to end it.');
  }
  function stopDemo() { if (S.demo) { clearInterval(S.demo); S.demo = null; updateLine(); } }
  var demoOffered = false;
  function offerDemo() {
    if (demoOffered) return; demoOffered = true;
    openSheet('Live GPS is off here', function (b) {
      b.appendChild(el('p', null, inPreview
        ? 'This preview window blocks GPS, map tiles and live data. To use the real thing, open the app from your phone (see the README). You can still try a pretend drive here.'
        : 'Allow location for this site in your browser settings to follow your real position. You can also try a pretend drive around Bay St. Louis.'));
      var bs = el('div', 'btns');
      var d = el('button', 'btn', 'Start demo drive'); d.onclick = function () { closeSheet(); startDemo(); };
      var c = el('button', 'btn ghost', 'Not now'); c.onclick = closeSheet;
      bs.appendChild(d); bs.appendChild(c); b.appendChild(bs);
    });
  }

  // ---------- alerts + wanted stars ----------
  function beep(police) {
    if (!P.sound) return;
    try {
      S.audio = S.audio || new (window.AudioContext || window.webkitAudioContext)();
      var ctx = S.audio, t = ctx.currentTime;
      [0, 0.22].forEach(function (d, i) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'square'; o.frequency.value = police ? (i ? 660 : 880) : (i ? 990 : 990);
        g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.12, t + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.18);
        o.connect(g); g.connect(ctx.destination); o.start(t + d); o.stop(t + d + 0.2);
      });
    } catch (e) {}
  }
  function say(text, kind) {
    if (!P.sound || !P.voice || !('speechSynthesis' in window)) return;
    try {
      var u;
      if (R.voices && P.voiceStyle && P.voiceStyle !== 'standard') u = R.voices.utter(P.voiceStyle, R.voices.dress(P.voiceStyle, text, kind));
      else { u = new SpeechSynthesisUtterance(text); u.rate = 1.05; u.lang = 'en-US'; }
      if (speechSynthesis.pending) speechSynthesis.cancel();   // drop a backlog, but let the current line finish
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  // Ahead alert: what it is, how far (counts down as you drive), the road's speed limit and your speed.
  var alertT;
  function hideAlert() { $('alert').hidden = true; S.cur = null; clearTimeout(alertT); }
  function showAlert(it, d) {
    var a = $('alert');
    S.cur = { it: it, t0: Date.now(), warned: false };
    $('alertTitle').textContent = it.name + ' ahead';
    var ic = $('alertIcon'), img = it.icon();
    ic.width = img.width; ic.height = img.height; ic.getContext('2d').putImageData(img, 0, 0);
    a.classList.toggle('police', !!it.police); a.hidden = false;
    clearTimeout(alertT);
    if (!it.k.threat) alertT = setTimeout(hideAlert, 8000);   // cameras and police stay up until you pass them
    if (navigator.vibrate) navigator.vibrate(it.police ? [250, 120, 250, 120, 250] : [200, 100, 200]);
    beep(it.police);
    updateAlert(d);
  }
  function updateAlert(d0) {
    var lim = S.limit && S.limit.mph, over = !!(lim && S.mph > lim);
    $('aLimit').hidden = !lim; if (lim) $('aLimitN').textContent = lim;
    $('aSpeedN').textContent = S.pos ? String(S.mph || 0) : '--';
    $('aSpeed').classList.toggle('over', over);
    if (!S.cur || !S.pos) return;
    var it = S.cur.it, d = d0 != null ? d0 : dist(S.pos, it);
    var behind = S.speed > 3 && d > 25 && angDiff(bearing(S.pos, it), S.heading) > 100;
    if (it.k.threat && (behind || d > Math.max(600, S.speed * 40) || Date.now() - S.cur.t0 > 90000)) { hideAlert(); return; }
    $('alertSub').textContent = fmtDist(d) + (it.report ? ' · driver report' : it.verified ? ' · checked spot' : ' · mapped spot');
    if (over && it.k.threat && !S.cur.warned) { S.cur.warned = true; say('Check your speed. Limit ' + lim); }
  }

  function checkNearby() {
    if (!S.pos) return;
    var moving = S.speed > 3;
    var reach = Math.max(300, S.speed * 22);   // ~22 s ahead at speed
    var stars = 0, hot = false, best = null;
    var items = [];
    visibleSpots().forEach(function (s) {
      var k = KINDS[s.kind];
      items.push({ id: 'f' + s.id, lat: s.lat, lon: s.lon, k: k, name: (k.short || k.name.replace(/s$/, '')), police: s.kind === 'police',
        verified: s.verified, icon: function () { return B.fixed(s.kind, k.color, k.glyph); } });
    });
    visibleReports().forEach(function (r) {
      items.push({ id: 'r' + r.id, lat: r.lat, lon: r.lon, k: TYPES[r.type], name: TYPES[r.type].name + ' reported', police: r.type === 'police', report: true,
        icon: function () { return B.report(r.type, TYPES[r.type].color, 0); } });
    });
    items.forEach(function (it) {
      var d = dist(S.pos, it);
      if (it.k.threat && d < 500) stars++;
      if (it.police && it.report && d < 800) hot = true;
      if (!it.k.alert || d > reach) return;
      if (moving && d > 60 && angDiff(bearing(S.pos, it), S.heading) > 65) return; // behind or to the side
      if (!moving && d > 150) return;
      var last = S.alerted[it.id];
      if (last && Date.now() - last < 5 * 60000) return;
      if (!best || d < best.d) best = { it: it, d: d };
    });
    if (best && !(S.cur && S.cur.it.k.threat && !best.it.k.threat)) {   // a camera alert is not replaced by a lesser one
      S.alerted[best.it.id] = Date.now();
      showAlert(best.it, best.d);
      say((best.it.k.say || best.it.name) + ' ahead, ' + fmtDist(best.d).replace('ft', 'feet').replace('mi', 'miles'), 'alert');
    }
    drawStars(Math.min(5, stars), hot);
  }
  function drawStars(n, hot) {
    var w = $('wanted'), h = '';
    for (var i = 0; i < 5; i++) h += '<i class="' + (i < n ? 'on' : '') + '"></i>';
    w.innerHTML = h; w.classList.toggle('hot', hot && n > 0);
    w.title = n + ' police spots or cameras within about 1,600 ft';
  }
  drawStars(0, false);

  // ---------- waypoint ----------
  function setWaypoint(p) {
    S.waypoint = p; drawWaypoint();
    var m = S.pos ? ' · ' + fmtDist(dist(S.pos, p)) : '';
    toast('Waypoint set' + m);
  }
  function drawWaypoint() {
    var w = map.getSource('wp'), l = map.getSource('wpline'); if (!w) return;
    if (!S.waypoint) { w.setData(fc([])); l.setData(fc([])); return; }
    w.setData(fc([{ type: 'Feature', geometry: { type: 'Point', coordinates: [S.waypoint.lon, S.waypoint.lat] }, properties: {} }]));
    l.setData(fc(S.pos && !(R.route && R.route.active()) ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [[S.pos.lon, S.pos.lat], [S.waypoint.lon, S.waypoint.lat]] }, properties: {} }] : []));
  }
  map.on('click', 'wp', function (e) {
    var box = el('div', 'pop'); box.appendChild(el('b', null, 'Waypoint'));
    if (S.pos) box.appendChild(el('div', 'small', fmtDist(dist(S.pos, S.waypoint)) + ' in a straight line'));
    var a = el('a', null, 'Turn-by-turn in Google Maps');
    a.href = 'https://www.google.com/maps/dir/?api=1&destination=' + S.waypoint.lat.toFixed(6) + ',' + S.waypoint.lon.toFixed(6);
    a.target = '_blank'; a.rel = 'noopener'; box.appendChild(a);
    var bs = el('div', 'btns'), st = el('button', 'btn', 'Start route');
    st.onclick = function () { pop.remove(); R.route.to({ lat: S.waypoint.lat, lon: S.waypoint.lon, name: 'your waypoint' }); };
    bs.appendChild(st);
    var c = el('button', 'btn ghost', 'Clear waypoint');
    c.onclick = function () { S.waypoint = null; drawWaypoint(); pop.remove(); };
    bs.appendChild(c); box.appendChild(bs);
    var pop = new maplibregl.Popup({ offset: [0, -36] }).setLngLat(e.lngLat).setDOMContent(box).addTo(map);
  });

  // ---------- sheets ----------
  function openSheet(title, fill) {
    var s = $('sheet'); s.innerHTML = '';
    s.appendChild(el('h2', null, title));
    var x = el('button', 'x', '×'); x.setAttribute('aria-label', 'Close'); x.onclick = closeSheet; s.appendChild(x);
    var body = el('div'); s.appendChild(body); fill(body);
    s.hidden = false; $('scrim').hidden = false;
  }
  function closeSheet() { $('sheet').hidden = true; $('scrim').hidden = true; }
  $('scrim').onclick = closeSheet;
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });

  function iconCanvas(img) {
    var c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    c.getContext('2d').putImageData(img, 0, 0); return c;
  }

  function openReport(at) {
    var where = at || S.pos || { lat: map.getCenter().lat, lon: map.getCenter().lng };
    openSheet(at ? 'Report at this spot' : 'Report on the road', function (b) {
      var g = el('div', 'grid');
      Object.keys(TYPES).forEach(function (t) {
        var btn = el('button', 'tile');
        btn.appendChild(iconCanvas(B.report(t, TYPES[t].color, 0)));
        btn.appendChild(el('span', null, TYPES[t].name));
        btn.onclick = function () {
          closeSheet();
          R.reports.add(t, where.lat, where.lon).then(function (res) {
            toast(TYPES[t].name + ' reported' + (res.shared ? ' and shared with other drivers.' : res.error ? '. Saved here, but sharing failed.' : '. It stays on this phone.'));
          });
        };
        g.appendChild(btn);
      });
      b.appendChild(g);
      b.appendChild(el('p', 'small', R.reports.shared()
        ? 'Reports are shared with everyone using this app and fade on their own (police after 1 hour, accidents after 90 minutes, road work after 7 days).'
        : 'Reports stay on this phone until sharing is set up (see README). They fade on their own: police after 1 hour, accidents after 90 minutes, road work after 7 days.'));
      if (!at && !S.pos) b.appendChild(el('p', 'small', 'No GPS yet, so this goes at the middle of the map.'));
    });
  }

  function openLayers() {
    openSheet('Map settings', function (b) {
      b.appendChild(el('h3', null, 'Theme'));
      var g = el('div', 'grid');
      RLMStyle.themes.forEach(function (t) {
        var pal = RLMStyle.palettes[t.id];
        var btn = el('button', 'tile' + (P.theme === t.id ? ' sel' : ''));
        var sw = el('span', 'sw');
        sw.style.background = 'linear-gradient(135deg,' + pal.bg + ' 0 35%,' + pal.motorway + ' 35% 47%,' + pal.bg + ' 47% 58%,' + pal.primary + ' 58% 68%,' + pal.water + ' 68%)';
        btn.appendChild(sw); btn.appendChild(el('span', null, t.name));
        btn.onclick = function () { setTheme(t.id); openLayers(); };
        g.appendChild(btn);
      });
      b.appendChild(g);

      // added Dec 13: ride, voice and street label
      if (R.picker && B.RIDES) {
        b.appendChild(el('h3', null, 'Your ride (swipe or tap)'));
        b.appendChild(R.picker.make({ items: rideItems(), selected: P.ride, onPick: setRide }).el);
      }
      if (R.picker && R.voices) {
        b.appendChild(el('h3', null, 'Voice for directions (tap to hear it)'));
        b.appendChild(R.picker.make({ items: voiceItems(), selected: P.voiceStyle, round: false, fireSame: true,
          onPick: function (id) { setVoice(id, true); } }).el);
      }
      b.appendChild(toggleRow(null, 'Show the street you are on', '', P.streetLabel, function (v) { P.streetLabel = v; save(); streetLabel(true); }));
      if (R.rides3d && R.rides3d.set) b.appendChild(toggleRow(null, '3D rides (turn off on a slow phone)', '', P.rides3d !== false, function (v) { R.rides3d.set(v); }));

      b.appendChild(el('h3', null, 'Mapped spots from OpenStreetMap (fixed locations)'));
      var counts = {}; R.spots.all().forEach(function (s) { counts[s.kind] = (counts[s.kind] || 0) + 1; });
      Object.keys(KINDS).forEach(function (k) {
        b.appendChild(toggleRow(B.fixed(k, KINDS[k].color, KINDS[k].glyph), KINDS[k].name, counts[k] || 0, P.show[k], function (v) { P.show[k] = v; save(); refreshSpots(); }));
      });
      b.appendChild(el('h3', null, 'Driver reports (live, they fade out)'));
      var rc = {}; R.reports.all().forEach(function (r) { rc[r.type] = (rc[r.type] || 0) + 1; });
      Object.keys(TYPES).forEach(function (t) {
        b.appendChild(toggleRow(B.report(t, TYPES[t].color, 0), TYPES[t].name, rc[t] || 0, P.showR[t], function (v) { P.showR[t] = v; save(); refreshReports(); }));
      });
      b.appendChild(el('p', 'small', R.reports.shared() ? 'Sharing is on: reports reach other drivers.' : 'Sharing is off: your reports stay on this phone.'));

      b.appendChild(el('h3', null, 'Alerts'));
      b.appendChild(toggleRow(null, 'Beep and vibrate', '', P.sound, function (v) { P.sound = v; save(); }));
      b.appendChild(toggleRow(null, 'Speak alerts out loud', '', P.voice, function (v) { P.voice = v; save(); }));
      b.appendChild(toggleRow(null, 'Show speed limit (from OpenStreetMap)', '', P.limits, function (v) { P.limits = v; save(); if (!v) $('limit').hidden = true; }));

      var bs = el('div', 'btns');
      var demo = el('button', 'btn ghost', S.demo ? 'Stop demo drive' : 'Demo drive');
      demo.onclick = function () { closeSheet(); if (S.demo) { stopDemo(); S.pos = null; } else startDemo(); };
      var clr = el('button', 'btn ghost', 'Clear my reports');
      clr.onclick = function () { R.reports.clearMine(); toast('Your reports on this phone are cleared.'); closeSheet(); };
      var unhide = el('button', 'btn ghost', 'Show hidden spots');
      unhide.onclick = function () { R.spots.unhideAll(); toast('Hidden spots are back.'); closeSheet(); };
      bs.appendChild(unhide);
      var off = el('button', 'btn', 'Offline maps');
      off.onclick = function () { R.offline.open(); };
      var intro = el('button', 'btn ghost', 'Show intro again');
      intro.onclick = function () { closeSheet(); R.intro.show(function () {}, { all: true }); };
      bs.appendChild(off); bs.appendChild(intro);
      var about = el('button', 'btn ghost', 'About the data');
      about.onclick = openAbout;
      bs.appendChild(demo); bs.appendChild(clr); bs.appendChild(about); b.appendChild(bs);
    });
  }

  function rideItems() {
    return B.RIDES.map(function (r) { return { id: r.id, name: r.name, art: function (a) { a.appendChild(B.rideCanvas(r.id)); } }; });
  }
  function voiceItems() {
    return R.voices.STYLES.map(function (v) { return { id: v.id, name: v.name, sub: v.blurb }; });
  }
  function setVoice(id, sample) {
    P.voiceStyle = id; save();
    if (!sample || !('speechSynthesis' in window)) return;
    try { speechSynthesis.cancel(); var st = R.voices.get(id); speechSynthesis.speak(R.voices.utter(id, st.sample)); } catch (e) {}
  }

  function toggleRow(img, name, n, on, cb) {
    var r = el('div', 'row'), l = el('label');
    var c = el('input'); c.type = 'checkbox'; c.checked = !!on; c.onchange = function () { cb(c.checked); };
    l.appendChild(c); if (img) l.appendChild(iconCanvas(img)); l.appendChild(el('span', null, name));
    r.appendChild(l); if (n !== '') r.appendChild(el('span', 'n', String(n)));
    return r;
  }

  function openAbout() {
    openSheet('Where the data comes from', function (b) {
      [['Map and 3D buildings', 'OpenFreeMap vector tiles built from OpenStreetMap. Building heights come from OpenStreetMap, so some buildings are flat or missing.'],
       ['Police stations', 'On the Mississippi Coast (Hancock County and Pass Christian), police stations come from each agency\'s own website, checked ' + R.spots.verified.checked + ', and are marked CHECKED. Elsewhere they come from OpenStreetMap, which volunteers keep up, so some can be out of date. Tap Wrong spot on any pin to hide it.'],
       ['Cameras', 'Spots people mapped in OpenStreetMap: plate readers such as Flock, traffic and other cameras. Mississippi law bans speed and red-light cameras, so mapped ones inside Mississippi are left out. Loaded live and saved on this phone for 12 hours. Many real cameras are not mapped yet.'],
       ['Businesses and places', 'Names and icons come from the OpenStreetMap map tiles. A business that closed or moved shows until someone updates OpenStreetMap.'],
       ['Police cars', 'No public live feed of police car positions exists, so the app never shows where patrol cars are. Police markers with a badge are reports from drivers and fade after an hour.'],
       ['Driver reports', R.reports.shared() ? 'Shared through this app\'s own Firebase database. Anyone using the app sees them near where they were reported.' : 'Kept on this phone only. Sharing between drivers turns on once a Firebase project is added (see README).'],
       ['Speed limit', 'The posted limit tagged on the nearest road in OpenStreetMap. Many roads have none, so trust real signs.'],
       ['Search', 'Nominatim, the OpenStreetMap place search.']
      ].forEach(function (x) { b.appendChild(el('h3', null, x[0])); b.appendChild(el('p', null, x[1])); });
      b.appendChild(el('p', 'small', 'Map data © OpenStreetMap contributors, ODbL. Tiles: OpenFreeMap, OpenMapTiles. Use it as a helper: watch the road and obey the law.'));
    });
  }

  function openSearch() {
    openSheet('Find a place', function (b) {
      var f = el('form', 'search'), i = el('input'); i.type = 'search'; i.placeholder = 'Address or place'; i.required = true;
      var go = el('button', 'btn', 'Search'); f.appendChild(i); f.appendChild(go); b.appendChild(f);
      var list = el('div'); b.appendChild(list);
      b.appendChild(el('p', 'small', 'Search by OpenStreetMap Nominatim.'));
      setTimeout(function () { i.focus(); }, 50);
      f.onsubmit = function (e) {
        e.preventDefault(); list.textContent = 'Searching…';
        var c = S.pos || { lat: map.getCenter().lat, lon: map.getCenter().lng };
        var vb = [c.lon - 0.6, c.lat + 0.6, c.lon + 0.6, c.lat - 0.6].map(function (v) { return v.toFixed(3); }).join(',');
        fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=us&viewbox=' + vb + '&q=' + encodeURIComponent(i.value))
          .then(function (r) { return r.json(); }).then(function (rows) {
            list.textContent = '';
            if (!rows.length) { list.textContent = 'Nothing found. Try other words.'; return; }
            rows.forEach(function (r) {
              var row = el('div', 'resrow');
              var btn = el('button', 'res', r.display_name);
              btn.onclick = function () {
                closeSheet(); S.follow = false; $('bCenter').hidden = false;
                var p = { lat: +r.lat, lon: +r.lon };
                map.flyTo({ center: [p.lon, p.lat], zoom: 16 }); setWaypoint(p);
              };
              var go = el('button', 'btn', 'Go');
              go.onclick = function () { closeSheet(); R.route.to({ lat: +r.lat, lon: +r.lon, name: r.name || r.display_name.split(',')[0] }); };
              row.appendChild(btn); row.appendChild(go); list.appendChild(row);
            });
          }).catch(function () { list.textContent = 'Search could not be reached.'; });
      };
    });
  }

  function toast(msg, ms) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, ms || 3500);
  }

  // ---------- controls ----------
  function setTheme(id) {
    P.theme = id; save(); document.body.dataset.theme = id;
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.content = RLMStyle.palettes[id].bg;
    map.setStyle(RLMStyle.build(id, P.threeD, P.view === 'sat'), { diff: false });
  }
  function viewPitch() { return P.view === '3d' ? (P.mode === 'drive' ? 60 : 50) : P.view === 'sat' ? (P.mode === 'drive' ? 40 : 0) : 0; }
  // 2D map, 3D map with buildings, or satellite photos
  function setView(v) {
    var wasSat = P.view === 'sat';
    P.view = v; P.threeD = v === '3d'; save();
    if (wasSat !== (v === 'sat')) map.setStyle(RLMStyle.build(P.theme, P.threeD, v === 'sat'), { diff: false });
    else if (map.getLayer('buildings-3d')) {
      map.setLayoutProperty('buildings-3d', 'visibility', P.threeD ? 'visible' : 'none');
      map.setLayoutProperty('buildings-flat', 'visibility', P.threeD ? 'none' : 'visible');
    }
    map.easeTo({ pitch: viewPitch(), zoom: v === '3d' && map.getZoom() < 15.5 ? 16 : map.getZoom(), duration: 700 });
    paintButtons(); emit('view');
    if (v === 'sat' && !navigator.onLine) toast('Satellite photos need a signal. Downloaded areas show the street map.');
  }
  function setMode(m) {
    P.mode = m; save();
    if (m === 'drive') { S.follow = true; $('bCenter').hidden = true; map.easeTo({ zoom: 17, pitch: viewPitch(), duration: 700 }); follow(false); }
    else { map.easeTo({ zoom: 14, pitch: viewPitch(), bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 700 }); }
    paintButtons();
  }
  function paintButtons() {
    $('bMode').textContent = P.mode === 'drive' ? 'Map' : 'Drive';
    ['2d', '3d', 'sat'].forEach(function (v) {
      var b = $('v' + v); b.classList.toggle('sel', P.view === v); b.setAttribute('aria-pressed', P.view === v ? 'true' : 'false');
    });
    $('bNorth').textContent = P.headingUp ? 'N' : 'H';
    $('bNorth').title = P.headingUp ? 'Turn north up' : 'Turn the map with my heading';
    $('bNorth').classList.toggle('on', !P.headingUp);
  }
  $('bMode').onclick = function () { setMode(P.mode === 'drive' ? 'map' : 'drive'); };
  ['2d', '3d', 'sat'].forEach(function (v) { $('v' + v).onclick = function () { setView(v); }; });
  $('bNorth').onclick = function () {
    P.headingUp = !P.headingUp; save(); paintButtons();
    if (!P.headingUp) map.easeTo({ bearing: 0 }); else follow(false);
  };
  $('bLayers').onclick = openLayers;
  $('bSearch').onclick = openSearch;
  $('bReport').onclick = function () { unlockAudio(); openReport(null); };
  $('bCenter').onclick = function () { S.follow = true; $('bCenter').hidden = true; follow(false); };
  map.on('dragstart', function () { if (S.follow) { S.follow = false; $('bCenter').hidden = false; } });
  function unlockAudio() { try { S.audio = S.audio || new (window.AudioContext || window.webkitAudioContext)(); S.audio.resume(); } catch (e) {} }
  document.addEventListener('pointerdown', unlockAudio, { once: true });
  paintButtons();

  // ---------- shared with route, co-pilot, chips and offline modules ----------
  var hooks = {};
  function on(ev, f) { (hooks[ev] = hooks[ev] || []).push(f); }
  function emit(ev) { (hooks && hooks[ev] || []).forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); }
  R.app = { map: map, S: S, P: P, save: save, on: on, toast: toast, say: say, beep: beep, el: el, fc: fc, circle: circle,
    dist: dist, bearing: bearing, angDiff: angDiff, fmtDist: fmtDist, openSheet: openSheet, closeSheet: closeSheet,
    iconCanvas: iconCanvas, visibleSpots: visibleSpots, visibleReports: visibleReports, setWaypoint: setWaypoint,
    drawWaypoint: drawWaypoint, follow: follow, inPreview: inPreview, unlockAudio: unlockAudio,
    setTheme: setTheme, setRide: setRide, setVoice: setVoice, rideItems: rideItems, voiceItems: voiceItems, addressAt: addressAt,
    center: function () { return S.pos || { lat: map.getCenter().lat, lon: map.getCenter().lng }; } };

  // ---------- start ----------
  map.on('load', function () { R.spots.load(map.getBounds()); });
  // first visit: intro screens end by asking for location, then GPS starts
  function begin() { startGPS(); startCompass(); if (inPreview) setTimeout(offerDemo, 1200); }
  if (R.intro && R.intro.needed()) R.intro.show(begin); else begin();
  if ('serviceWorker' in navigator && !inPreview && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})(window.RLM);
