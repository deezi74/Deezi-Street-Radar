/* Deezi Street Radar - quick chips: Radar, Restaurant, Hotel, Coffee.
 * Radar lists cameras and police spots within 2 miles. The others find the nearest places from
 * OpenStreetMap (Overpass), or from the downloaded map when there is no signal, and route there.
 */
(function (R) {
  'use strict';
  if (!R.app) return;   // the map could not start (no WebGL)
  var A = R.app, map = A.map, S = A.S, $ = function (id) { return document.getElementById(id); };
  var TWO_MI = 3219;
  var CAT = {
    food: { name: 'Restaurants', one: 'restaurant', color: '#ff7a2f',
      q: 'nwr["amenity"~"^(restaurant|fast_food)$"]["name"]', omt: ['restaurant', 'fast_food'] },
    hotel: { name: 'Hotels', one: 'hotel', color: '#5b6cff',
      q: 'nwr["tourism"~"^(hotel|motel|guest_house)$"]["name"]', omt: ['lodging'] },
    coffee: { name: 'Coffee', one: 'coffee shop', color: '#a84dd6',
      q: 'nwr["amenity"="cafe"]["name"];nwr["shop"="coffee"]["name"]', omt: ['cafe'] },
    // added Dec 13: gas stations (many are mapped with a brand but no name)
    gas: { name: 'Gas stations', one: 'gas station', color: '#f5b800',
      q: 'nwr["amenity"="fuel"]', omt: ['fuel'], noName: true }
  };
  var active = null;

  function setChip(id) {
    active = id;
    [].forEach.call(document.querySelectorAll('.chip'), function (c) { c.classList.toggle('on', c.dataset.chip === id); });
    if (id !== 'radar') ring(false);
    if (!id || id === 'radar') places([]);
  }

  // ---------- radar ----------
  function ring(on) {
    var s = map.getSource('ring'); if (!s) return;
    s.setData(A.fc(on ? [A.circle(A.center(), TWO_MI)] : []));
  }
  function radarItems(within) {
    var c = A.center(), out = [];
    A.visibleSpots().forEach(function (s) {
      var k = R.spots.KINDS[s.kind];
      if (!k.cam && s.kind !== 'police') return;
      if (s.kind === 'cctv') return;
      var d = A.dist(c, s); if (d > within) return;
      out.push({ lat: s.lat, lon: s.lon, d: d, cam: !!k.cam, police: s.kind === 'police', name: s.kind === 'police' ? (s.name || k.short) : (k.short || k.name),
        icon: function () { return R.blips.fixed(s.kind, k.color, k.glyph); }, sub: s.verified ? 'Checked station' : 'Mapped spot' });
    });
    A.visibleReports().forEach(function (r) {
      if (r.type !== 'camera' && r.type !== 'police') return;
      var d = A.dist(c, r); if (d > within) return;
      out.push({ lat: r.lat, lon: r.lon, d: d, cam: r.type === 'camera', police: r.type === 'police', name: R.reports.TYPES[r.type].name + ' (driver report)',
        icon: function () { return R.blips.report(r.type, R.reports.TYPES[r.type].color, 0); }, sub: 'Driver report' });
    });
    return out.sort(function (a, b) { return a.d - b.d; });
  }
  function radarCount(within) {
    var l = radarItems(within || TWO_MI);
    return { cams: l.filter(function (x) { return x.cam; }).length, police: l.filter(function (x) { return x.police; }).length, list: l };
  }
  function openRadar() {
    setChip('radar'); ring(true);
    var c = A.center();
    var dLat = TWO_MI * 1.2 / 110540, dLon = TWO_MI * 1.2 / (111320 * Math.cos(c.lat * Math.PI / 180));
    R.spots.load({ getSouth: function () { return c.lat - dLat; }, getNorth: function () { return c.lat + dLat; },
      getWest: function () { return c.lon - dLon; }, getEast: function () { return c.lon + dLon; } });
    S.follow = false; $('bCenter').hidden = false;
    var b = A.circle(c, TWO_MI).geometry.coordinates[0], lo = b.map(function (p) { return p[0]; }), la = b.map(function (p) { return p[1]; });
    map.fitBounds([[Math.min.apply(null, lo), Math.min.apply(null, la)], [Math.max.apply(null, lo), Math.max.apply(null, la)]],
      { padding: { top: 120, bottom: 260, left: 30, right: 30 }, bearing: 0, duration: 700 });
    var n = radarCount();
    A.openSheet(n.cams + (n.cams === 1 ? ' camera' : ' cameras') + ' and ' + n.police + ' police within 2 mi', function (body) {
      body.appendChild(A.el('p', 'small', S.pos ? 'Around your position.' : 'Around the middle of the map (no GPS yet).'));
      if (!n.list.length) body.appendChild(A.el('p', null, 'Nothing mapped within 2 miles. Many real cameras are not mapped yet, and spots may still be loading.'));
      n.list.slice(0, 25).forEach(function (it) {
        var row = A.el('div', 'item');
        row.appendChild(A.iconCanvas(it.icon()));
        var t = A.el('div', 't'); t.appendChild(A.el('span', null, it.name)); t.appendChild(A.el('small', null, A.fmtDist(it.d) + ' · ' + it.sub)); row.appendChild(t);
        var sh = A.el('button', 'btn ghost', 'Show');
        sh.onclick = function () { A.closeSheet(); map.flyTo({ center: [it.lon, it.lat], zoom: 17 }); };
        row.appendChild(sh); body.appendChild(row);
      });
      body.appendChild(A.el('p', 'small', 'Mississippi bans speed and red-light cameras, so on the Coast these are plate readers such as Flock, police stations and driver reports. Alerts sound as you drive toward them.'));
      var bs = A.el('div', 'btns'), off = A.el('button', 'btn ghost', 'Hide the 2 mi ring');
      off.onclick = function () { A.closeSheet(); setChip(null); };
      bs.appendChild(off); body.appendChild(bs);
    });
  }

  // ---------- places ----------
  function places(list) {
    var s = map.getSource('places'); if (!s) return;
    s.setData(A.fc(list.map(function (p) {
      return { type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { name: p.name, kind: p.kind, color: p.color } };
    })));
  }
  function fromMap(k) {   // works offline: places in the map tiles already on the phone
    var cat = CAT[k], seen = {}, c = A.center(), out = [];
    var feats = [];
    try { feats = map.querySourceFeatures('omt', { sourceLayer: 'poi', filter: ['match', ['get', 'class'], cat.omt, true, false] }); } catch (e) {}
    feats.forEach(function (f) {
      var name = f.properties['name:en'] || f.properties.name || (cat.noName ? 'Gas station' : ''); if (!name) return;
      var g = f.geometry.coordinates, p = { lat: g[1], lon: g[0] };
      var key = name + Math.round(p.lat * 2000) + Math.round(p.lon * 2000); if (seen[key]) return; seen[key] = 1;
      out.push({ lat: p.lat, lon: p.lon, name: name, d: A.dist(c, p), kind: String(f.properties.subclass || f.properties.class || '').replace(/_/g, ' '), color: cat.color,
        id: 'm' + p.lat.toFixed(4) + ',' + p.lon.toFixed(4) });
    });
    return out;
  }
  function find(k) {
    var cat = CAT[k], c = A.center();
    var q = '[out:json][timeout:20];(' + cat.q.split(';').map(function (x) { return x + '(around:12000,' + c.lat.toFixed(5) + ',' + c.lon.toFixed(5) + ');'; }).join('') + ');out center 60;';
    var offline = function () { return fromMap(k).sort(function (a, b) { return a.d - b.d; }).slice(0, 30); };
    if (!navigator.onLine) return Promise.resolve(offline());
    return R.spots.overpass(q).then(function (j) {
      var out = [];
      (j.elements || []).forEach(function (e) {
        var t = e.tags || {}, lat = e.lat != null ? e.lat : e.center && e.center.lat, lon = e.lon != null ? e.lon : e.center && e.center.lon;
        var nm = t.name || (cat.noName ? t.brand || t.operator || 'Gas station' : '');
        if (lat == null || !nm) return;
        out.push({ lat: lat, lon: lon, name: String(nm).slice(0, 60), d: A.dist(c, { lat: lat, lon: lon }),
          kind: cat.noName ? (t.name && t.brand && t.brand !== t.name ? String(t.brand) : '') : String(t.cuisine || t.amenity || t.tourism || t.shop || '').replace(/[_;]/g, ' '),
          color: cat.color, id: e.type.charAt(0) + e.id });
      });
      return out.sort(function (a, b) { return a.d - b.d; }).slice(0, 30);
    }).catch(function () { var o = offline(); if (o.length) return o; throw new Error('search failed'); });
  }
  function openCat(k) {
    var cat = CAT[k];
    if (active === k) { setChip(null); A.closeSheet(); return; }
    setChip(k);
    A.openSheet(cat.name + ' near you', function (body) {
      var gas = k === 'gas' && R.gas;
      if (gas) {
        var avg = A.el('p', 'gasavg'); body.appendChild(avg);
        R.gas.average().then(function (a) { avg.textContent = a ? R.gas.averageLine(a) : 'The weekly area price could not load.'; });
        var cc = A.center(); R.gas.pull(cc.lat, cc.lon);
      }
      var list = A.el('div', null, 'Searching…'); body.appendChild(list);
      find(k).then(function (rows) {
        if (active !== k) return;
        if (gas) rows.forEach(function (p) { var b = R.gas.best(p.id); p.price = b; if (b) p.name = p.name + ' ' + R.gas.money(b.price); });
        places(rows);
        list.textContent = '';
        if (!rows.length) { list.textContent = 'None found within about 7 miles.'; return; }
        rows.forEach(function (p) {
          var row = A.el('div', 'item');
          var dot = A.el('span', 'dot'); dot.style.background = cat.color; row.appendChild(dot);
          var t = A.el('div', 't'); t.appendChild(A.el('span', null, p.name));
          t.appendChild(A.el('small', null, A.fmtDist(p.d) + (p.kind ? ' · ' + p.kind : ''))); row.appendChild(t);
          if (gas) {
            t.appendChild(A.el('small', 'gasp', p.price ? R.gas.label(p.price) + ' · ' + R.gas.ago(p.price.at) + (p.price.mine ? ' · you' : ' · driver report') : 'No price yet'));
            var ap = A.el('button', 'btn ghost', p.price ? 'Update' : 'Add price');
            ap.onclick = function () { priceSheet(p); };
            row.appendChild(ap);
          }
          var go = A.el('button', 'btn', 'Go');
          go.onclick = function () { A.closeSheet(); R.route.to({ lat: p.lat, lon: p.lon, name: p.name }).catch(function () {}); };
          row.appendChild(go); list.appendChild(row);
        });
        var b = rows.slice(0, 8).reduce(function (acc, p) { return [Math.min(acc[0], p.lon), Math.min(acc[1], p.lat), Math.max(acc[2], p.lon), Math.max(acc[3], p.lat)]; }, [c0().lon, c0().lat, c0().lon, c0().lat]);
        S.follow = false; $('bCenter').hidden = false;
        map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: 120, bottom: Math.round(window.innerHeight * 0.55), left: 40, right: 40 }, maxZoom: 16, duration: 700 });
      }).catch(function () { list.textContent = navigator.onLine ? 'Search did not answer. Try again in a moment.' : 'No signal, and the downloaded map has none here.'; });
      body.appendChild(A.el('p', 'small', gas
        ? 'Stations from OpenStreetMap. Station prices are what drivers report' + (R.gas.shared() ? ' and are shared with everyone using the app.' : ', kept on this phone until sharing is set up.') + ' Tap Go for a route, or tap the chip again to clear the dots.'
        : 'From OpenStreetMap. Tap Go for a route, or tap the chip again to clear the dots.'));
    });
  }

  // ---------- report a gas price (added Dec 13) ----------
  function priceSheet(st) {
    var bare = st.name.replace(/ \$\d+\.\d+$/, '');
    A.openSheet('Gas price at ' + bare, function (b) {
      var grade = 'regular', g = A.el('div', 'grades');
      R.gas.GRADES.forEach(function (x) {
        var btn = A.el('button', 'gbtn' + (x.id === grade ? ' sel' : ''), x.name);
        btn.onclick = function () { grade = x.id; [].forEach.call(g.children, function (c) { c.classList.toggle('sel', c === btn); }); };
        g.appendChild(btn);
      });
      b.appendChild(g);
      var f = A.el('form', 'search'), i = A.el('input'); i.type = 'number'; i.step = '0.001'; i.min = '1'; i.max = '9.99'; i.inputMode = 'decimal';
      i.placeholder = 'Price per gallon, like 2.99'; i.required = true;
      var save = A.el('button', 'btn', 'Save'); f.appendChild(i); f.appendChild(save); b.appendChild(f);
      var msg = A.el('p', 'small', 'Enter the price on the pump or the sign. It shows for 7 days.'); b.appendChild(msg);
      setTimeout(function () { i.focus(); }, 50);
      f.onsubmit = function (e) {
        e.preventDefault();
        R.gas.add(st.id, st, grade, i.value).then(function (res) {
          A.closeSheet(); active = null; openCat('gas');
          A.toast('Price saved' + (res.shared ? ' and shared with other drivers.' : res.error ? ' here, but sharing failed.' : '. It stays on this phone.'));
        }).catch(function (err) { msg.textContent = err.message; });
      };
    });
  }
  function c0() { return A.center(); }

  [].forEach.call(document.querySelectorAll('.chip'), function (b) {
    b.onclick = function () { var k = b.dataset.chip; if (k === 'radar') { if (active === 'radar') setChip(null); else openRadar(); } else openCat(k); };
  });
  A.on('style', function () { setChip(active); });

  R.chips = { find: find, radarCount: radarCount, clear: function () { setChip(null); } };
})(window.RLM);
