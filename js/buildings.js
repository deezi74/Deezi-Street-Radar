/* Deezi Street Radar - Mississippi building footprints (added Dec 14).
 * OpenStreetMap is missing many buildings on the Coast. Where the map tiles have few buildings,
 * this loads the state's building footprints (Microsoft footprints published by MARIS, ODbL)
 * from the Mississippi DEQ map server for the area on screen, and draws them in the same
 * glowing style, flat or 3D. Their street addresses also show when zoomed in close.
 * Only the address field is requested; owner names are never loaded.
 */
(function (R) {
  'use strict';
  if (!R.app) return;
  var A = R.app, map = A.map, P = A.P;
  var URL = 'https://mgis19.mdeq.ms.gov/arcgis/rest/services/GeologyParcelAndFloodGIS/Building_Footprint_2022_Update/MapServer/243/query';
  var MS = { w: -91.7, s: 30.1, e: -88.0, n: 35.01 };
  var CELL = 0.01, MAXCELLS = 90, MINZOOM = 15;
  var cells = {}, order = [], busy = 0, queue = [], mode = 'osm', failed = 0;
  var ATTR = 'Buildings: <a href="https://maris.mississippi.edu" target="_blank">MARIS</a> / Microsoft (ODbL)';

  function key(x, y) { return x + '_' + y; }
  function inMS(c) { return c.lng > MS.w && c.lng < MS.e && c.lat > MS.s && c.lat < MS.n; }

  function layers() {
    if (!map.getSource('omt') || map.getSource('msb')) return;
    map.addSource('msb', { type: 'geojson', data: A.fc([]), attribution: ATTR });
    var glow = RLMStyle.bldgGlow(P.theme), pal = RLMStyle.palettes[P.theme] || RLMStyle.palettes.night, light = RLMStyle.isLight(P.theme);
    var before = map.getLayer('road-case-path') ? 'road-case-path' : undefined;
    map.addLayer({ id: 'msb-flat', type: 'fill', source: 'msb', minzoom: 14, layout: { visibility: 'none' },
      paint: { 'fill-color': pal.bldg, 'fill-opacity': 0.9 } }, before);
    if (!light) map.addLayer({ id: 'msb-glow', type: 'line', source: 'msb', minzoom: 14, layout: { visibility: 'none' },
      paint: { 'line-color': glow, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 2, 18, 6], 'line-blur': 3, 'line-opacity': 0.4 } }, before);
    map.addLayer({ id: 'msb-line', type: 'line', source: 'msb', minzoom: 14, layout: { visibility: 'none' },
      paint: { 'line-color': glow, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.6, 18, 1.8], 'line-opacity': 0.95 } }, before);
    map.addLayer({ id: 'msb-3d', type: 'fill-extrusion', source: 'msb', minzoom: 14, layout: { visibility: 'none' },
      paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'h'], 4, pal.bldg, 12, pal.bldgTop],
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, ['get', 'h']], 'fill-extrusion-opacity': 0.92 } },
      map.getLayer('poi-dot') ? 'poi-dot' : undefined);
    map.addLayer({ id: 'msb-addr', type: 'symbol', source: 'msb', minzoom: 17, layout: { visibility: 'none',
        'text-field': ['step', ['zoom'], ['get', 'num'], 18.5, ['get', 'addr']], 'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 17, 10, 19, 12.5], 'text-max-width': 8, 'text-padding': 2 },
      paint: { 'text-color': pal.roadLabel, 'text-halo-color': pal.labelHalo, 'text-halo-width': 1.2, 'text-opacity': 0.9 } },
      map.getLayer('housenumber') ? 'housenumber' : undefined);
    paint();
  }

  function show(id, on) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); }
  // state footprints replace the tile buildings only where the tiles have few of them
  function paint() {
    var sat = P.view === 'sat', st = mode === 'state' && !sat, three = P.view === '3d';
    show('msb-flat', st && !three); show('msb-glow', st); show('msb-line', st); show('msb-3d', st && three); show('msb-addr', st || (mode === 'state' && sat));
    if (!sat) {
      show('buildings-glow', !st); show('buildings-line', !st);
      show('buildings-flat', !st && !three); show('buildings-3d', !st && three);
    }
  }

  // all loaded footprints, once each (a building on a cell edge comes back for both cells)
  function all() {
    var f = [], seen = {};
    order.forEach(function (k) { (cells[k] && cells[k].f || []).forEach(function (x) { if (seen[x.properties.id]) return; seen[x.properties.id] = 1; f.push(x); }); });
    return f;
  }
  function data() {
    var f = all();
    var s = map.getSource('msb'); if (s) s.setData(A.fc(f));
    return f.length;
  }
  function titleCase(t) { return String(t || '').toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }); }

  function fetchCell(x, y) {
    var k = key(x, y); cells[k] = { loading: true }; order.push(k);
    while (order.length > MAXCELLS) delete cells[order.shift()];
    var w = x * CELL, s = y * CELL;
    var q = URL + '?where=1%3D1&geometry=' + [w, s, w + CELL, s + CELL].map(function (v) { return v.toFixed(4); }).join(',') +
      '&geometryType=esriGeometryEnvelope&inSR=4326&outSR=4326&spatialRel=esriSpatialRelIntersects' +
      '&outFields=OBJECTID,Site_Address,Polygon_Area_Sq_Meter&returnGeometry=true&geometryPrecision=6&resultRecordCount=2000&f=geojson';
    busy++;
    return fetch(q).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) {
      var out = [];
      (j.features || []).forEach(function (ft) {
        if (!ft.geometry) return;
        var p = ft.properties || {}, area = +p.Polygon_Area_Sq_Meter || 100;
        var addr = titleCase(String(p.Site_Address || '').trim()), num = (addr.match(/^\d+[A-Z]?/i) || [''])[0];
        out.push({ type: 'Feature', geometry: ft.geometry,
          properties: { id: p.OBJECTID, addr: addr, num: num, h: area > 2500 ? 10 : area > 600 ? 7 : 5 } });
      });
      if (cells[k]) { cells[k] = { f: out }; failed = 0; }
    }).catch(function () { delete cells[k]; order = order.filter(function (o) { return o !== k; }); failed++; })
      .then(function () { busy--; data(); decide(); next(); });
  }
  function next() { while (busy < 2 && queue.length) { var c = queue.shift(); if (!cells[key(c[0], c[1])]) fetchCell(c[0], c[1]); } }

  function wanted() {
    if (!navigator.onLine || failed > 4 || map.getZoom() < MINZOOM || !inMS(map.getCenter())) return;
    var b = map.getBounds(), x0 = Math.floor(b.getWest() / CELL), x1 = Math.floor(b.getEast() / CELL),
      y0 = Math.floor(b.getSouth() / CELL), y1 = Math.floor(b.getNorth() / CELL), list = [];
    for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) if (!cells[key(x, y)]) list.push([x, y]);
    var c = map.getCenter(), cx = c.lng / CELL, cy = c.lat / CELL;
    list.sort(function (a, b2) { return Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b2[0] - cx, b2[1] - cy); });
    queue = list.slice(0, 6); next();
  }
  // which buildings to draw: the tiles' own when they have a fair share, else the state's
  function decide() {
    var st = 0, osm = 0, b = map.getBounds();
    var inView = function (c) { return c[0] > b.getWest() && c[0] < b.getEast() && c[1] > b.getSouth() && c[1] < b.getNorth(); };
    all().forEach(function (f) {
      var r = f.geometry.coordinates[0]; if (f.geometry.type === 'MultiPolygon') r = r[0]; if (r && r[0] && inView(r[0])) st++; });
    try { osm = map.querySourceFeatures('omt', { sourceLayer: 'building' }).length; } catch (e) {}
    var m = st > 20 && osm < st * 0.35 ? 'state' : 'osm';
    if (m !== mode) { mode = m; }
    paint();
  }

  var t;
  map.on('moveend', function () { clearTimeout(t); t = setTimeout(function () { wanted(); decide(); }, 800); });
  A.on('style', function () { layers(); data(); decide(); });
  layers();

  map.on('click', 'msb-flat', pop); map.on('click', 'msb-3d', pop);
  function pop(e) {
    var p = e.features[0].properties, box = A.el('div', 'pop');
    box.appendChild(A.el('b', null, p.addr || 'Building'));
    box.appendChild(A.el('div', 'small', 'Building outline from Microsoft via MARIS, Mississippi. Address from county records, so it can be out of date.'));
    new maplibregl.Popup({ offset: 8 }).setLngLat(e.lngLat).setDOMContent(box).addTo(map);
  }

  // address of the state building at or nearest to a point (within maxM meters)
  function addressAt(p, maxM) {
    var best = null, k = Math.cos(p.lat * Math.PI / 180);
    all().forEach(function (f) {
      if (!f.properties.addr) return;
      var r = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates[0][0] : f.geometry.coordinates[0];
      var sx = 0, sy = 0; r.forEach(function (c) { sx += c[0]; sy += c[1]; });
      var dx = (sx / r.length - p.lon) * 111320 * k, dy = (sy / r.length - p.lat) * 110540, d = Math.sqrt(dx * dx + dy * dy);
      if (d <= (maxM || 40) && (!best || d < best.d)) best = { addr: f.properties.addr, d: d };
    });
    return best && best.addr;
  }
  R.buildings = { addressAt: addressAt, mode: function () { return mode; }, _test: { decide: decide, wanted: wanted, cells: cells } };
  A.on('view', paint);
})(window.RLM);
