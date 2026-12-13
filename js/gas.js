/* Deezi Street Radar - gas prices (added Dec 13).
 *  - Area average: the U.S. Energy Information Administration's weekly retail price for the
 *    Gulf Coast region (PADD 3, which includes Mississippi). There is no Mississippi-only weekly
 *    series. data/gas-average.json is refreshed by the Pages workflow each week.
 *  - Station prices: what drivers report. Kept on this phone, and shared with everyone once a
 *    Firebase project is set in js/config.js (same as driver reports; see firestore.rules).
 * No free feed of live prices for each station exists in the U.S., so none is used.
 */
(function (R) {
  'use strict';
  var KEY = 'rlm:gasprices:v1', HOURS = 3600 * 1000, KEEP = 7 * 24 * HOURS;
  var GRADES = [{ id: 'regular', name: 'Regular' }, { id: 'mid', name: 'Mid' }, { id: 'premium', name: 'Premium' }, { id: 'diesel', name: 'Diesel' }];
  var remote = {}, lastPull = 0, avgP = null;

  function cfg() { var c = window.RLM_CONFIG && window.RLM_CONFIG.firebase; return c && c.apiKey && c.projectId ? c : null; }
  function readLocal() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
  function writeLocal(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
  function fresh(x) { return x && Date.now() - x.at < KEEP; }
  function cellOf(lat, lon) { return Math.floor(lon * 10) + '_' + Math.floor(lat * 10); }
  function money(v) { return '$' + Number(v).toFixed(2); }
  function ago(t) { var m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; }

  // weekly area average (from the file the deploy writes; cached for the session)
  function average() {
    if (!avgP) avgP = fetch('data/gas-average.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function () { avgP = null; return null; });
    return avgP;
  }
  function averageLine(a) {
    if (!a || !a.regular) return '';
    var s = a.area + ' average: regular ' + money(a.regular.price) + ' (week of ' + a.regular.week + ')';
    if (a.diesel) s += ', diesel ' + money(a.diesel.price);
    return s + '. From the U.S. Energy Information Administration.';
  }

  // newest price per grade for a station: { regular: {price, at, shared, mine}, ... }
  function forStation(key) {
    var out = {}, add = function (list) { (list || []).forEach(function (x) {
      if (!fresh(x) || !x.grade) return;
      if (!out[x.grade] || x.at > out[x.grade].at) out[x.grade] = x;
    }); };
    add(readLocal()[key]); add(remote[key]);
    return out;
  }
  function best(key) { var p = forStation(key); return p.regular || p.mid || p.premium || p.diesel || null; }
  function label(x) { if (!x) return ''; var g = GRADES.filter(function (g) { return g.id === x.grade; })[0]; return (g ? g.name : '') + ' ' + money(x.price); }

  function add(key, st, grade, price) {
    price = Math.round(Number(price) * 1000) / 1000;
    if (!(price >= 1 && price <= 9.99)) return Promise.reject(new Error('Enter a price between $1.00 and $9.99'));
    var o = readLocal(), r = { grade: grade, price: price, at: Date.now(), mine: true };
    o[key] = (o[key] || []).filter(function (x) { return fresh(x) && x.grade !== grade; }).concat([r]);
    Object.keys(o).forEach(function (k) { o[k] = o[k].filter(fresh); if (!o[k].length) delete o[k]; });
    writeLocal(o);
    var c = cfg(); if (!c) return Promise.resolve({ shared: false });
    var id = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(10)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    var name = 'projects/' + c.projectId + '/databases/(default)/documents/gasprices/' + id;
    var body = { writes: [{ update: { name: name, fields: {
      station: { stringValue: String(key).slice(0, 80) }, grade: { stringValue: grade }, price: { doubleValue: price },
      lat: { doubleValue: st.lat }, lon: { doubleValue: st.lon }, cell: { stringValue: cellOf(st.lat, st.lon) },
      expiresAt: { timestampValue: new Date(Date.now() + KEEP).toISOString() } } },
      currentDocument: { exists: false }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }] }] };
    return fetch('https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(c.projectId) + '/databases/(default)/documents:commit?key=' + encodeURIComponent(c.apiKey),
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); lastPull = 0; return { shared: true }; })
      .catch(function (e) { return { shared: false, error: String(e.message || e) }; });
  }

  function pull(lat, lon) {
    var c = cfg(); if (!c || Date.now() - lastPull < 60 * 1000) return Promise.resolve();
    lastPull = Date.now();
    var cx = Math.floor(lon * 10), cy = Math.floor(lat * 10), cells = [];
    for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) cells.push({ stringValue: (cx + dx) + '_' + (cy + dy) });
    var q = { structuredQuery: { from: [{ collectionId: 'gasprices' }],
      where: { fieldFilter: { field: { fieldPath: 'cell' }, op: 'IN', value: { arrayValue: { values: cells } } } }, limit: 800 } };
    return fetch('https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(c.projectId) + '/databases/(default)/documents:runQuery?key=' + encodeURIComponent(c.apiKey),
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(q) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (rows) {
        var m = {};
        (rows || []).forEach(function (x) {
          var f = x.document && x.document.fields; if (!f || !f.station) return;
          var it = { grade: f.grade && f.grade.stringValue, price: +(f.price && (f.price.doubleValue != null ? f.price.doubleValue : f.price.integerValue)),
            at: f.createdAt ? Date.parse(f.createdAt.timestampValue) : 0, shared: true };
          if (!it.grade || !(it.price > 0)) return;
          (m[f.station.stringValue] = m[f.station.stringValue] || []).push(it);
        });
        remote = m;
      }).catch(function () {});
  }

  R.gas = { GRADES: GRADES, average: average, averageLine: averageLine, forStation: forStation, best: best, label: label,
    add: add, pull: pull, money: money, ago: ago, shared: function () { return !!cfg(); } };
})(window.RLM = window.RLM || {});
