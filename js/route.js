/* Deezi Street Radar - routes, turn-by-turn voice, off-route reroute, and the route camera count.
 * Routing: OSRM on the FOSSGIS server (routing.openstreetmap.de), with the OSRM demo server as backup.
 * Both are free community servers: at most one request a second, no heavy use, credit OSRM and OpenStreetMap.
 */
(function (R) {
  'use strict';
  if (!R.app) return;   // the map could not start (no WebGL)
  var A = R.app, map = A.map, S = A.S, P = A.P, $ = function (id) { return document.getElementById(id); };
  var SERVERS = ['https://routing.openstreetmap.de/routed-car/route/v1/driving/', 'https://router.project-osrm.org/route/v1/driving/'];
  var RAD = Math.PI / 180;
  var st = null;          // active route
  var lastReq = 0;

  // ---------- helpers ----------
  function speak(m) { return A.fmtDist(m).replace(' ft', ' feet').replace(' mi', ' miles').replace(/^1\.0 miles/, '1 mile'); }
  function fmtTime(sec) {
    var m = Math.max(1, Math.round(sec / 60));
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  }
  function sayTime(sec) { var m = Math.max(1, Math.round(sec / 60)); return m < 60 ? m + (m === 1 ? ' minute' : ' minutes') : fmtTime(sec).replace(' h ', ' hours ').replace('min', 'minutes'); }
  function clock(sec) { return new Date(Date.now() + sec * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function pilot(t, s, ms) { if (R.pilot) R.pilot.show(t, s, ms); }

  // project point p onto segment a-b (local flat meters); returns {d, t}
  function proj(p, a, b) {
    var k = Math.cos(p[1] * RAD) * 111320, kl = 110540;
    var ax = (a[0] - p[0]) * k, ay = (a[1] - p[1]) * kl, bx = (b[0] - p[0]) * k, by = (b[1] - p[1]) * kl;
    var dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    var t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    var x = ax + t * dx, y = ay + t * dy;
    return { d: Math.sqrt(x * x + y * y), t: t };
  }
  function locate(coords, cum, p, from, to) {
    var best = { d: Infinity, seg: 0, t: 0 };
    for (var i = Math.max(0, from); i < Math.min(coords.length - 1, to); i++) {
      var q = proj(p, coords[i], coords[i + 1]);
      if (q.d < best.d) best = { d: q.d, seg: i, t: q.t };
    }
    best.along = cum[best.seg] + best.t * (cum[best.seg + 1] - cum[best.seg]);
    return best;
  }

  // ---------- instructions ----------
  var MOD = { left: 'turn left', right: 'turn right', 'slight left': 'bear left', 'slight right': 'bear right',
    'sharp left': 'turn sharp left', 'sharp right': 'turn sharp right', uturn: 'make a U-turn', straight: 'continue straight' };
  var TURNY = /left|right|uturn/;
  function ord(n) { return n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'); }
  function instr(s) {
    var m = s.modifier || 'straight', road = s.name || s.ref || '', onto = road ? ' onto ' + road : '';
    var side = /left/.test(m) ? ' on the left' : /right/.test(m) ? ' on the right' : '';
    var t;
    switch (s.type) {
      case 'arrive': t = 'arrive at ' + (st ? st.dest.name : 'your destination'); break;
      case 'merge': t = 'merge' + (/left|right/.test(m) ? ' ' + m.replace('slight ', '') : '') + onto; break;
      case 'on ramp': t = 'take the ramp' + side + onto; break;
      case 'off ramp': t = 'take the exit' + side + onto; break;
      case 'fork': t = 'keep ' + (/left/.test(m) ? 'left' : /right/.test(m) ? 'right' : 'straight') + onto; break;
      case 'end of road': t = 'at the end of the road, ' + (MOD[m] || 'turn') + onto; break;
      case 'roundabout': case 'rotary': case 'roundabout turn':
        t = 'at the roundabout, take the ' + (s.exit ? ord(s.exit) + ' exit' : 'exit') + onto; break;
      default: t = (MOD[m] || 'continue') + onto;
    }
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function important(s) {
    if (s.type === 'depart' || s.type === 'notification' || s.type === 'exit roundabout' || s.type === 'exit rotary') return false;
    if (s.type === 'new name' || s.type === 'continue') return TURNY.test(s.modifier || '');
    return true;
  }
  function arrow(s) {
    var m = s.type === 'arrive' ? 'arrive' : /roundabout|rotary/.test(s.type) ? 'round' : (s.modifier || 'straight');
    var paths = {
      straight: 'M12 21V4M6 10l6-6 6 6',
      left: 'M17 21v-8a4 4 0 0 0-4-4H5M10 4 5 9l5 5', right: 'M7 21v-8a4 4 0 0 1 4-4h8M14 4l5 5-5 5',
      'slight left': 'M15 21v-7L8 7M8 13V7h6', 'slight right': 'M9 21v-7l7-7M16 13V7h-6',
      'sharp left': 'M17 4v9a5 5 0 0 1-5 5H6M10 22l-4-4 4-4', 'sharp right': 'M7 4v9a5 5 0 0 0 5 5h6M14 22l4-4-4-4',
      uturn: 'M8 21V9a4 4 0 0 1 8 0v4M12 10l4 4 4-4', round: 'M12 21v-6M12 15a5 5 0 1 0-5-5M3 6l4 4 4-4',
      arrive: 'M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5'
    };
    return '<svg viewBox="0 0 24 24"><path d="' + (paths[m] || paths.straight) + '"/></svg>';
  }

  // ---------- server ----------
  function request(from, to) {
    var wait = Math.max(0, lastReq + 1100 - Date.now());    // one request a second at most
    return new Promise(function (r) { setTimeout(r, wait); }).then(function () {
      lastReq = Date.now();
      var path = from.lon.toFixed(6) + ',' + from.lat.toFixed(6) + ';' + to.lon.toFixed(6) + ',' + to.lat.toFixed(6) +
        '?overview=full&geometries=geojson&steps=true&alternatives=false';
      function tryServer(i) {
        var ac = window.AbortController ? new AbortController() : null;
        var tm = setTimeout(function () { if (ac) ac.abort(); }, 12000);
        return fetch(SERVERS[i] + path, ac ? { signal: ac.signal } : {})
          .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
          .then(function (j) {
            clearTimeout(tm);
            if (j.code !== 'Ok' || !j.routes || !j.routes[0]) { var e = new Error(j.message || 'No route found'); e.final = j.code === 'NoRoute'; throw e; }
            return j.routes[0];
          })
          .catch(function (e) { clearTimeout(tm); if (!e.final && i < SERVERS.length - 1) return tryServer(i + 1); throw e; });
      }
      return tryServer(0);
    });
  }

  // ---------- route state ----------
  function build(route, dest) {
    var coords = route.geometry.coordinates, cum = [0];
    for (var i = 1; i < coords.length; i++) cum.push(cum[i - 1] + A.dist({ lat: coords[i - 1][1], lon: coords[i - 1][0] }, { lat: coords[i][1], lon: coords[i][0] }));
    var steps = [], seg = 0;
    (route.legs || []).forEach(function (leg) {
      (leg.steps || []).forEach(function (s) {
        var m = s.maneuver || {}, loc = m.location || coords[0];
        var q = locate(coords, cum, loc, seg, seg + 400);
        if (q.d > 30) q = locate(coords, cum, loc, 0, coords.length);
        seg = q.seg;
        steps.push({ type: m.type, modifier: m.modifier, exit: m.exit, name: s.name, ref: s.ref, at: q.along });
      });
    });
    return { dest: dest, coords: coords, cum: cum, total: cum[cum.length - 1] || route.distance, duration: route.duration,
      steps: steps.filter(important), seg: 0, prog: 0, off: false, offN: 0, ann: {}, born: Date.now(), cams: [] };
  }

  function draw() {
    var src = map.getSource('route'); if (!src) return;
    if (!st) { src.setData(A.fc([])); return; }
    var c = st.coords.slice(st.seg + 1);
    if (S.pos && !st.off) c.unshift([S.pos.lon, S.pos.lat]); else c.unshift(st.coords[st.seg]);
    src.setData(A.fc([{ type: 'Feature', geometry: { type: 'LineString', coordinates: c }, properties: {} }]));
  }

  // cameras and police along the route (spots within ~35 m of the line, police stations within ~80 m)
  var camT;
  function countCams() {
    clearTimeout(camT);
    camT = setTimeout(function () {
      if (!st) return;
      var b = bounds(st.coords, 0.002), out = [];
      var items = [];
      A.visibleSpots().forEach(function (s) {
        var k = R.spots.KINDS[s.kind];
        if (k.cam) items.push({ lat: s.lat, lon: s.lon, cam: true, name: k.short || k.name, kind: s.kind });
        else if (s.kind === 'police') items.push({ lat: s.lat, lon: s.lon, police: true, name: s.name || 'Police station', kind: s.kind, wide: true });
      });
      A.visibleReports().forEach(function (r) {
        if (r.type === 'camera') items.push({ lat: r.lat, lon: r.lon, cam: true, name: 'Camera (driver report)', report: r.type });
        if (r.type === 'police') items.push({ lat: r.lat, lon: r.lon, police: true, name: 'Police (driver report)', report: r.type });
      });
      items.forEach(function (it) {
        if (it.lon < b[0] || it.lon > b[2] || it.lat < b[1] || it.lat > b[3]) return;
        var q = locate(st.coords, st.cum, [it.lon, it.lat], 0, st.coords.length);
        if (q.d <= (it.wide ? 80 : 35)) { it.along = q.along; out.push(it); }
      });
      out.sort(function (a, c) { return a.along - c.along; });
      st.cams = out; paintBar();
    }, 400);
  }
  function bounds(c, pad) {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    c.forEach(function (p) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); });
    return [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
  }
  function camsAhead() {
    if (!st) return { cams: 0, police: 0, passed: 0, list: [] };
    var ahead = st.cams.filter(function (c) { return c.along > st.prog + 10; });
    return { cams: ahead.filter(function (c) { return c.cam; }).length, police: ahead.filter(function (c) { return c.police; }).length,
      passed: st.cams.length - ahead.length, list: ahead };
  }
  function camLine(c) {
    var t = c.cams === 1 ? '1 camera on this route' : c.cams + ' cameras on this route';
    if (c.police) t += ' · ' + c.police + ' police';
    return t;
  }

  function paintBar() {
    if (!st) return;
    var left = Math.max(0, st.total - st.prog), secs = st.duration * (left / Math.max(1, st.total));
    $('navEta').textContent = fmtTime(secs);
    $('navSub').textContent = A.fmtDist(left) + ' · arrive ' + clock(secs) + ' · ' + st.dest.name;
    var c = camsAhead(), pill = $('navCams');
    pill.textContent = '';
    var ic = A.iconCanvas(R.blips.fixed('alpr', '#b04dff', 'lpr')); ic.style.width = '22px'; ic.style.height = '24px';
    pill.appendChild(ic);
    pill.appendChild(document.createTextNode(camLine(c) + (c.passed ? ' · ' + c.passed + ' passed' : '')));
    pill.classList.toggle('zero', !c.cams && !c.police);
  }
  function paintTurn() {
    if (!st) return;
    var next = null;
    for (var i = 0; i < st.steps.length; i++) if (st.steps[i].at > st.prog + 3) { next = st.steps[i]; break; }
    if (!next) next = { type: 'arrive', at: st.total };
    var d = next.at - st.prog;
    $('turnIcon').innerHTML = arrow(next);
    $('turnDist').textContent = A.fmtDist(Math.max(0, d));
    $('turnText').textContent = instr(next);
    return { step: next, d: d, i: i };
  }

  function show(on) {
    document.body.classList.toggle('navigating', on);
    $('turn').hidden = !on; $('navbar').hidden = !on;
  }

  function setRoute(route, dest, opts) {
    var prevLeft = st ? st.duration * ((st.total - st.prog) / Math.max(1, st.total)) : null;
    st = build(route, dest);
    st.lastRoute = Date.now();
    S.waypoint = { lat: dest.lat, lon: dest.lon };
    A.drawWaypoint();
    show(true);
    R.spots.loadAlong(st.coords, 60);
    onFix();
    countCams();
    setTimeout(function () {
      if (!st) return;
      var c = camsAhead(), tail = c.cams ? ', ' + camLine(c).replace(' on this route', ' on the way').replace('·', 'and') : '';
      if (opts && opts.reroute) {
        var diff = prevLeft != null ? Math.round((route.duration - prevLeft) / 60) : 0;
        pilot('Rerouting to ' + dest.name, 'New route · ' + (diff > 0 ? '+' + diff + ' min' : fmtTime(route.duration)), 6000);
        A.say('New route. ' + sayTime(route.duration) + '. You are back on your route.', 'reroute');
      } else {
        pilot('Route to ' + dest.name, fmtTime(route.duration) + ' · ' + A.fmtDist(route.distance) + (c.cams ? ' · ' + camLine(c) : ''), 6000);
        A.say('Route to ' + dest.name + '. ' + sayTime(route.duration) + tail + '.', 'route');
      }
    }, 900);   // give the camera count a moment
  }

  function to(dest) {
    A.unlockAudio();
    var from = S.pos || A.center();
    if (!S.pos) A.toast('No GPS yet, so the route starts at the middle of the map.');
    if (!dest.name) dest.name = 'your destination';
    pilot('Finding a route to ' + dest.name, 'One moment…', 15000);
    return request(from, dest).then(function (route) {
      setRoute(route, dest);
      var b = bounds(route.geometry.coordinates, 0);
      S.follow = false; $('bCenter').hidden = false;
      map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: 140, bottom: 190, left: 70, right: 70 }, bearing: 0, maxZoom: 16, duration: 900 });
      setTimeout(function () { if (st && S.pos) { S.follow = true; $('bCenter').hidden = true; A.follow(false); } }, 4500);
      return route;
    }).catch(function (e) {
      var offline = !navigator.onLine;
      A.setWaypoint({ lat: dest.lat, lon: dest.lon });
      var msg = offline ? 'No signal, so I can\'t get a route right now. I set a pin; the purple line points to it.'
        : 'I couldn\'t get a route (' + (e.message || 'server busy') + '). I set a pin instead.';
      pilot('No route to ' + dest.name, offline ? 'No signal' : 'Routing server did not answer', 6000);
      A.say(offline ? 'No signal. I set a pin instead.' : 'I could not get a route. I set a pin instead.');
      A.toast(msg, 6000);
      throw e;
    });
  }

  function reroute() {
    if (!st || !S.pos || st.busy || !st.off) return;
    var wait = st.lastRoute + 15000 - Date.now();   // at most one reroute every 15 seconds
    if (wait > 0) { clearTimeout(st.rt); st.rt = setTimeout(reroute, wait); return; }
    st.busy = true;
    var dest = st.dest;
    request(S.pos, dest).then(function (route) {
      if (!st || st.dest !== dest) return;
      if (!st.off) { st.busy = false; return; }  // drove back onto the old route meanwhile
      setRoute(route, dest, { reroute: true });
    }).catch(function () {
      if (st) { st.busy = false; st.lastRoute = Date.now(); pilot('Off route', navigator.onLine ? 'Trying again shortly' : 'No signal for a new route', 5000); }
    });
  }

  function onFix() {
    if (!st || !S.pos) return;
    var p = [S.pos.lon, S.pos.lat];
    var q = locate(st.coords, st.cum, p, st.seg - 10, st.seg + 250);
    if (q.d > 60) { var all = locate(st.coords, st.cum, p, 0, st.coords.length); if (all.d < q.d) q = all; }
    var thr = Math.max(45, Math.min((S.acc || 20) * 1.5, 100));
    if (q.d <= thr || q.along >= st.prog - 30) { st.seg = q.seg; st.prog = Math.max(st.prog - 30, q.along); }
    if (q.d > thr) st.offN++; else st.offN = 0;
    if (st.offN >= 3 && !st.off) {
      st.off = true;
      pilot('Off route', 'Finding a new route to ' + st.dest.name, 6000);
      A.say('You are off route. Finding a new route.', 'reroute');
      reroute();
    } else if (st.off && q.d < 25) {
      st.off = false; st.offN = 0; clearTimeout(st.rt);
      pilot('Back on your route', st.dest.name, 4000);
      A.say('Back on your route.');
    }
    // arrived
    var left = st.total - st.prog;
    if ((left < 35 || A.dist(S.pos, st.dest) < 30) && Date.now() - st.born > 5000) {
      var name = st.dest.name;
      A.say('You have arrived at ' + name + '.', 'arrive');
      pilot('You have arrived', name, 6000);
      clear();
      return;
    }
    var n = paintTurn();
    paintBar(); draw();
    if (n && n.step && !st.off) {
      var v = Math.max(S.speed || 0, 8), far = Math.min(1200, Math.max(250, v * 30)), near = Math.min(200, Math.max(50, v * 7));
      var key = n.step.at.toFixed(0), a = st.ann[key] = st.ann[key] || {};
      if (n.step.type !== 'arrive') {
        if (!a.near && n.d <= near) { a.near = a.far = true; A.say(instr(n.step) + '.', 'turn'); }
        else if (!a.far && n.d <= far && n.d > near * 1.6) { a.far = true; A.say('In ' + speak(n.d) + ', ' + instr(n.step).charAt(0).toLowerCase() + instr(n.step).slice(1) + '.', 'turn'); }
      }
    }
  }

  function clear() {
    if (!st) return;
    clearTimeout(st.rt);
    st = null; show(false); draw();
    S.waypoint = null;   // the destination pin goes with the route
    A.drawWaypoint();
  }

  function summary() {
    if (!st) return null;
    var left = Math.max(0, st.total - st.prog), secs = st.duration * (left / Math.max(1, st.total));
    return { name: st.dest.name, secs: secs, dist: left, eta: clock(secs), cams: camsAhead() };
  }

  function openCams() {
    var c = camsAhead();
    A.openSheet(camLine(c), function (b) {
      if (!c.list.length) b.appendChild(A.el('p', null, 'No mapped cameras or police spots along the rest of this route. Many real cameras are not mapped yet, so watch the road.'));
      c.list.forEach(function (it) {
        var row = A.el('div', 'item');
        var img = it.report ? R.blips.report(it.report, R.reports.TYPES[it.report].color, 0) : R.blips.fixed(it.kind, R.spots.KINDS[it.kind].color, R.spots.KINDS[it.kind].glyph);
        row.appendChild(A.iconCanvas(img));
        var t = A.el('div', 't'); t.appendChild(A.el('span', null, it.name));
        t.appendChild(A.el('small', null, 'in ' + A.fmtDist(it.along - st.prog) + ' along the route'));
        row.appendChild(t);
        var sh = A.el('button', 'btn ghost', 'Show');
        sh.onclick = function () { A.closeSheet(); S.follow = false; $('bCenter').hidden = false; map.flyTo({ center: [it.lon, it.lat], zoom: 17 }); };
        row.appendChild(sh); b.appendChild(row);
      });
      if (c.passed) b.appendChild(A.el('p', 'small', c.passed + ' already passed.'));
      b.appendChild(A.el('p', 'small', 'Mississippi bans speed and red-light cameras, so here these are plate readers such as Flock, police stations and driver reports.'));
    });
  }

  $('navEnd').onclick = function () { clear(); A.say('Route ended.'); };
  $('navCams').onclick = openCams;
  A.on('fix', onFix);
  A.on('spots', function () { if (st) countCams(); });
  A.on('style', draw);

  R.route = { to: to, clear: clear, active: function () { return !!st; }, summary: summary, camsAhead: camsAhead, camLine: camLine,
    fmtTime: fmtTime, sayTime: sayTime, speak: speak, _test: { locate: locate, instr: instr, build: build } };
})(window.RLM);
