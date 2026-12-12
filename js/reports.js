/* Deezi Street Radar - driver reports (police, accidents, cameras, road work, hazards).
 *
 * Two modes:
 *  - Local (default): reports are kept in this browser only (localStorage). Nobody else sees them.
 *  - Shared: if js/config.js has a Firebase project (apiKey + projectId), reports are also
 *    written to and read from Cloud Firestore through its REST API, so every user of the app sees them.
 *    No Firebase SDK is needed. See README "Shared reports" and firestore.rules.
 */
(function (R) {
  'use strict';

  var MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  var TYPES = {
    police:   { name: 'Police', color: '#ff2d3d', ttl: HOUR, alert: true, threat: true, say: 'Police reported' },
    accident: { name: 'Accident', color: '#ff6a00', ttl: 90 * MIN, alert: true, say: 'Accident reported' },
    camera:   { name: 'Camera', color: '#ffb400', ttl: 30 * DAY, alert: true, threat: true, say: 'Camera reported', cam: true },
    roadwork: { name: 'Road work', color: '#ffd400', ttl: 7 * DAY, alert: true, say: 'Road work' },
    hazard:   { name: 'Hazard', color: '#ff3df2', ttl: 2 * HOUR, alert: true, say: 'Hazard reported' }
  };
  var KEY = 'rlm:reports:v1';
  var MINE = 'rlm:myreports:v1';
  var listeners = [];
  var remote = [];      // shared reports from Firestore
  var lastPull = 0;

  function cfg() {
    var c = window.RLM_CONFIG && window.RLM_CONFIG.firebase;
    return c && c.apiKey && c.projectId ? c : null;
  }
  function shared() { return !!cfg(); }

  function readLocal() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; }
  }
  function writeLocal(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {}
  }
  function mine() { try { return JSON.parse(localStorage.getItem(MINE) || '{}'); } catch (e) { return {}; } }
  function markMine(id) { var m = mine(); m[id] = Date.now(); try { localStorage.setItem(MINE, JSON.stringify(m)); } catch (e) {} }

  function alive(r) { return r.expiresAt > Date.now() && (r.notThere || 0) < 2; }

  function cellOf(lat, lon) { return Math.floor(lon * 10) + '_' + Math.floor(lat * 10); }

  function rid() {
    var a = new Uint8Array(10);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  // ---------- Firestore REST ----------
  function base() { var c = cfg(); return 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(c.projectId) + '/databases/(default)/documents'; }
  function docName(id) { var c = cfg(); return 'projects/' + c.projectId + '/databases/(default)/documents/reports/' + id; }

  function pushRemote(r) {
    var c = cfg();
    var body = { writes: [{
      update: { name: docName(r.id), fields: {
        type: { stringValue: r.type }, lat: { doubleValue: r.lat }, lon: { doubleValue: r.lon },
        cell: { stringValue: cellOf(r.lat, r.lon) },
        expiresAt: { timestampValue: new Date(r.expiresAt).toISOString() },
        notThere: { integerValue: '0' } } },
      currentDocument: { exists: false },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }]
    }] };
    return fetch(base() + ':commit?key=' + encodeURIComponent(c.apiKey), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (res) { if (!res.ok) throw new Error('Share failed (HTTP ' + res.status + ')'); return true; });
  }

  function voteRemote(id) {
    var c = cfg();
    var body = { writes: [{ transform: { document: docName(id),
      fieldTransforms: [{ fieldPath: 'notThere', increment: { integerValue: '1' } }] } }] };
    return fetch(base() + ':commit?key=' + encodeURIComponent(c.apiKey), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }

  function num(v) { return v ? +(v.doubleValue != null ? v.doubleValue : v.integerValue) : 0; }

  function pull(lat, lon) {
    var c = cfg();
    if (!c || Date.now() - lastPull < 45 * 1000) return Promise.resolve();
    lastPull = Date.now();
    var cx = Math.floor(lon * 10), cy = Math.floor(lat * 10), cells = [];
    for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) cells.push({ stringValue: (cx + dx) + '_' + (cy + dy) });
    var q = { structuredQuery: { from: [{ collectionId: 'reports' }],
      where: { fieldFilter: { field: { fieldPath: 'cell' }, op: 'IN', value: { arrayValue: { values: cells } } } },
      limit: 800 } };
    return fetch(base() + ':runQuery?key=' + encodeURIComponent(c.apiKey), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(q)
    }).then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(function (rows) {
        remote = (rows || []).filter(function (x) { return x.document; }).map(function (x) {
          var f = x.document.fields || {};
          var type = f.type && f.type.stringValue;
          if (!TYPES[type]) return null;
          return { id: x.document.name.split('/').pop(), type: type, lat: num(f.lat), lon: num(f.lon),
            at: f.createdAt ? Date.parse(f.createdAt.timestampValue) : Date.now(),
            expiresAt: f.expiresAt ? Date.parse(f.expiresAt.timestampValue) : 0,
            notThere: num(f.notThere), shared: true };
        }).filter(function (r) { return r && alive(r); });
        emit();
      }).catch(function (e) { R.reports.lastError = String(e.message || e); emit(); });
  }

  // ---------- public API ----------
  function add(type, lat, lon) {
    var t = TYPES[type];
    var r = { id: rid(), type: type, lat: lat, lon: lon, at: Date.now(), expiresAt: Date.now() + t.ttl, notThere: 0 };
    var list = readLocal().filter(alive); list.push(r); writeLocal(list); markMine(r.id);
    emit();
    if (shared()) {
      return pushRemote(r).then(function () { r.shared = true; lastPull = 0; return { shared: true }; })
        .catch(function (e) { return { shared: false, error: String(e.message || e) }; });
    }
    return Promise.resolve({ shared: false });
  }

  function notThere(id) {
    var list = readLocal();
    var hit = list.filter(function (r) { return r.id === id; })[0];
    if (hit) { writeLocal(list.filter(function (r) { return r.id !== id; })); }
    remote = remote.filter(function (r) { return r.id !== id; });
    emit();
    if (shared()) voteRemote(id).catch(function () {});
  }

  function clearMine() { writeLocal([]); emit(); }

  function all() {
    var seen = {}, out = [];
    readLocal().filter(alive).concat(remote).forEach(function (r) {
      if (seen[r.id]) return; seen[r.id] = 1; out.push(r);
    });
    var m = mine();
    out.forEach(function (r) { r.mine = !!m[r.id]; });
    return out;
  }

  function emit() { listeners.forEach(function (f) { f(); }); }

  R.reports = { TYPES: TYPES, add: add, notThere: notThere, all: all, clearMine: clearMine, pull: pull,
    shared: shared, lastError: null, onChange: function (f) { listeners.push(f); } };
})(window.RLM = window.RLM || {});
