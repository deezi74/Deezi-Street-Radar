/* Deezi Street Radar - map blips drawn on canvas (no image files needed). */
(function (R) {
  'use strict';
  var S = 2; // pixel ratio of drawn images

  function canvas(w, h) {
    var c = document.createElement('canvas'); c.width = w * S; c.height = h * S;
    var x = c.getContext('2d'); x.scale(S, S); return { c: c, x: x };
  }
  function out(k) { return k.x.getImageData(0, 0, k.c.width, k.c.height); }

  function disc(x, cx, cy, r, fill, ring) {
    x.beginPath(); x.arc(cx, cy, r + 2, 0, Math.PI * 2); x.fillStyle = 'rgba(0,0,0,.55)'; x.fill();
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fillStyle = fill; x.fill();
    x.lineWidth = 1.6; x.strokeStyle = ring || '#ffffff'; x.stroke();
  }
  function star(x, cx, cy, ro, ri, fill) {
    x.beginPath();
    for (var i = 0; i < 10; i++) {
      var r = i % 2 ? ri : ro, a = -Math.PI / 2 + i * Math.PI / 5;
      x[i ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
    x.closePath(); x.fillStyle = fill; x.fill();
  }
  function cam(x, cx, cy, ink) {
    x.fillStyle = ink;
    x.fillRect(cx - 6, cy - 4, 9, 8);
    x.beginPath(); x.moveTo(cx + 3, cy - 1); x.lineTo(cx + 7, cy - 4); x.lineTo(cx + 7, cy + 4); x.lineTo(cx + 3, cy + 1); x.closePath(); x.fill();
  }
  function light(x, cx, cy) {
    x.fillStyle = '#111'; x.fillRect(cx - 3.5, cy - 8, 7, 16);
    [['#ff3b3b', -4.5], ['#ffcc00', 0], ['#2bdc6a', 4.5]].forEach(function (d) {
      x.beginPath(); x.arc(cx, cy + d[1], 2, 0, Math.PI * 2); x.fillStyle = d[0]; x.fill();
    });
  }
  function text(x, cx, cy, s, size, ink) {
    x.fillStyle = ink; x.font = '800 ' + size + 'px system-ui, sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, cx, cy + 0.5);
  }
  function cone(x, cx, cy) {
    x.fillStyle = '#ff7a00';
    x.beginPath(); x.moveTo(cx, cy - 8); x.lineTo(cx + 6, cy + 6); x.lineTo(cx - 6, cy + 6); x.closePath(); x.fill();
    x.fillStyle = '#fff'; x.fillRect(cx - 3.4, cy - 1, 6.8, 2.2);
    x.fillStyle = '#222'; x.fillRect(cx - 8, cy + 6, 16, 2);
  }

  // fixed spot blip
  function fixed(kind, color, glyph) {
    var k = canvas(28, 28), x = k.x;
    disc(x, 14, 14, 11, color);
    if (glyph === 'star') star(x, 14, 14.5, 7.5, 3.2, '#fff');
    else if (glyph === 'cam') cam(x, 14.5, 14, kind === 'speed' ? '#111' : '#fff');
    else if (glyph === 'light') light(x, 14, 14);
    else if (glyph === 'lpr') text(x, 14, 14, 'LPR', 8, '#fff');
    return out(k);
  }

  // report blip: square-ish badge with a pointer, so it reads different from fixed spots
  function report(type, color, phase) {
    var k = canvas(32, 36), x = k.x;
    x.fillStyle = 'rgba(0,0,0,.5)';
    x.beginPath(); x.moveTo(16, 35); x.lineTo(10, 26); x.lineTo(22, 26); x.closePath(); x.fill();
    var fill = color;
    if (type === 'police') fill = phase ? '#2f6bff' : '#ff2d3d';
    x.beginPath();
    if (x.roundRect) x.roundRect(3, 3, 26, 24, 7); else x.rect(3, 3, 26, 24);
    x.fillStyle = 'rgba(0,0,0,.55)'; x.fill();
    x.beginPath();
    if (x.roundRect) x.roundRect(4.5, 4.5, 23, 21, 6); else x.rect(4.5, 4.5, 23, 21);
    x.fillStyle = fill; x.fill(); x.lineWidth = 1.6; x.strokeStyle = '#fff'; x.stroke();
    x.beginPath(); x.moveTo(16, 33); x.lineTo(11.5, 25.5); x.lineTo(20.5, 25.5); x.closePath(); x.fillStyle = fill; x.fill();
    if (type === 'police') star(x, 16, 15.5, 7.5, 3.2, '#fff');
    else if (type === 'accident') text(x, 16, 15, '!', 15, '#fff');
    else if (type === 'camera') cam(x, 16.5, 15, '#111');
    else if (type === 'roadwork') cone(x, 16, 14);
    else if (type === 'hazard') text(x, 16, 15, '!', 15, '#fff');
    return out(k);
  }

  // player arrow (GTA-style white arrow with dark edge), points up = north before rotation
  function player(color) {
    var k = canvas(34, 34), x = k.x;
    x.beginPath(); x.moveTo(17, 2); x.lineTo(29, 30); x.lineTo(17, 23); x.lineTo(5, 30); x.closePath();
    x.fillStyle = 'rgba(0,0,0,.6)'; x.fill();
    x.beginPath(); x.moveTo(17, 4.5); x.lineTo(27, 27.5); x.lineTo(17, 21.5); x.lineTo(7, 27.5); x.closePath();
    x.fillStyle = color || '#ffffff'; x.fill();
    return out(k);
  }

  function waypoint() {
    var k = canvas(30, 40), x = k.x;
    x.beginPath(); x.moveTo(15, 38); x.bezierCurveTo(4, 24, 3, 18, 3, 14); x.arc(15, 14, 12, Math.PI, 0); x.bezierCurveTo(27, 18, 26, 24, 15, 38);
    x.fillStyle = 'rgba(0,0,0,.6)'; x.fill();
    x.beginPath(); x.moveTo(15, 35); x.bezierCurveTo(6, 23, 5, 18, 5, 14); x.arc(15, 14, 10, Math.PI, 0); x.bezierCurveTo(25, 18, 24, 23, 15, 35);
    x.fillStyle = '#c23bff'; x.fill(); x.lineWidth = 1.5; x.strokeStyle = '#fff'; x.stroke();
    x.beginPath(); x.arc(15, 14, 4, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill();
    return out(k);
  }


  // ---------- rides (added Dec 13): top-down shaded markers that turn with you; nose points up ----------
  var RIDES = [
    { id: 'arrow', name: 'Radar arrow', glow: null },          // the original marker, still the default
    { id: 'gps', name: 'GPS arrow', glow: '#2f7bff' },
    { id: 'bike', name: 'Neon bike', glow: '#ff3df2' },
    { id: 'horse', name: 'Horse', glow: '#ffb35a' },
    { id: 'kart', name: 'Go-kart', glow: '#ff3b3b' },
    { id: 'buggy', name: 'Dune buggy', glow: '#ffb000' },
    { id: 'boat', name: 'Speedboat', glow: '#22e3ff' },
    { id: 'hover', name: 'Hover car', glow: '#7cf8ff' }
  ];
  function lin(x, x0, y0, x1, y1, stops) {
    var g = x.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(function (st) { g.addColorStop(st[0], st[1]); }); return g;
  }
  function shade(x, on) {
    if (on) { x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 4; x.shadowOffsetY = 2; }
    else { x.shadowColor = 'transparent'; x.shadowBlur = 0; x.shadowOffsetY = 0; }
  }
  function rr(x, X, Y, W, H, r) {
    x.beginPath();
    if (x.roundRect) x.roundRect(X, Y, W, H, r); else x.rect(X, Y, W, H);
  }
  function oval(x, cx, cy, rx, ry) { x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); }
  function tire(x, cx, cy, w, h) { rr(x, cx - w / 2, cy - h / 2, w, h, 2); x.fillStyle = '#16181c'; x.fill(); x.strokeStyle = '#3a3f48'; x.lineWidth = 0.8; x.stroke(); }

  var DRAW = {
    gps: function (x) {
      shade(x, true); x.beginPath(); x.arc(22, 22, 15, 0, Math.PI * 2);
      x.fillStyle = lin(x, 0, 7, 0, 37, [[0, '#5aa2ff'], [1, '#1d5fe0']]); x.fill(); shade(x, false);
      x.lineWidth = 3; x.strokeStyle = '#fff'; x.stroke();
      x.beginPath(); x.moveTo(22, 11); x.lineTo(30, 30); x.lineTo(22, 25.5); x.lineTo(14, 30); x.closePath(); x.fillStyle = '#fff'; x.fill();
    },
    bike: function (x) {
      tire(x, 22, 9.5, 5, 10); tire(x, 22, 35, 6, 11);
      x.strokeStyle = '#22e3ff'; x.lineWidth = 1; rr(x, 19.5, 4.5, 5, 10, 2); x.stroke(); rr(x, 19, 29.5, 6, 11, 2); x.stroke();
      shade(x, true);
      x.beginPath(); x.moveTo(22, 8); x.bezierCurveTo(28, 14, 28, 30, 24.5, 36); x.lineTo(19.5, 36); x.bezierCurveTo(16, 30, 16, 14, 22, 8); x.closePath();
      x.fillStyle = lin(x, 15, 0, 29, 0, [[0, '#3a2366'], [0.5, '#7a4dd6'], [1, '#3a2366']]); x.fill(); shade(x, false);
      x.strokeStyle = '#ff3df2'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(18.4, 17); x.lineTo(18.4, 30); x.moveTo(25.6, 17); x.lineTo(25.6, 30); x.stroke();
      x.strokeStyle = '#d7dbe2'; x.lineWidth = 1.6; x.lineCap = 'round'; x.beginPath(); x.moveTo(13, 15); x.lineTo(31, 15); x.stroke();
      oval(x, 22, 25, 3.3, 5); x.fillStyle = '#121218'; x.fill();
      x.fillStyle = '#7cf8ff'; oval(x, 22, 9.8, 1.6, 1.2); x.fill();
    },
    horse: function (x) {
      shade(x, true);
      x.fillStyle = lin(x, 14, 0, 30, 0, [[0, '#6b3e1f'], [0.5, '#a8683a'], [1, '#6b3e1f']]);
      oval(x, 22, 25, 7, 11); x.fill();
      x.beginPath(); x.moveTo(18.5, 16); x.quadraticCurveTo(19, 6, 22, 3.5); x.quadraticCurveTo(25, 6, 25.5, 16); x.closePath(); x.fill();
      shade(x, false);
      x.fillStyle = '#5a3218'; oval(x, 19.6, 4.8, 1.2, 2); x.fill(); oval(x, 24.4, 4.8, 1.2, 2); x.fill();
      x.fillStyle = '#2b1a0e'; rr(x, 21, 6, 2, 16, 1); x.fill();
      x.beginPath(); x.moveTo(22, 35); x.quadraticCurveTo(25, 39, 22.5, 42); x.quadraticCurveTo(19, 39, 22, 35); x.fill();
      x.fillStyle = '#3d2a1a'; rr(x, 17, 21, 10, 8, 3); x.fill();
      x.strokeStyle = '#d9b66b'; x.lineWidth = 0.8; x.stroke();
    },
    kart: function (x) {
      tire(x, 12.5, 12, 5, 8); tire(x, 31.5, 12, 5, 8); tire(x, 12, 32, 6, 10); tire(x, 32, 32, 6, 10);
      shade(x, true);
      x.beginPath(); x.moveTo(17, 6); x.lineTo(27, 6); x.lineTo(29, 20); x.lineTo(30, 38); x.lineTo(14, 38); x.lineTo(15, 20); x.closePath();
      x.fillStyle = lin(x, 14, 0, 30, 0, [[0, '#a3121f'], [0.5, '#ff3b3b'], [1, '#a3121f']]); x.fill(); shade(x, false);
      x.fillStyle = '#ffd400'; rr(x, 16, 4, 12, 3, 1.5); x.fill();
      x.fillStyle = '#222'; rr(x, 17.5, 34.5, 9, 4, 1); x.fill();
      x.beginPath(); x.arc(22, 24, 5, 0, Math.PI * 2); x.fillStyle = lin(x, 0, 19, 0, 29, [[0, '#ffffff'], [1, '#9aa4b1']]); x.fill();
      x.fillStyle = '#1e2a3a'; rr(x, 18.5, 20, 7, 3, 1.5); x.fill();
    },
    buggy: function (x) {
      tire(x, 11, 12, 7, 10); tire(x, 33, 12, 7, 10); tire(x, 10.5, 32, 8, 12); tire(x, 33.5, 32, 8, 12);
      shade(x, true);
      rr(x, 14, 7, 16, 31, 4); x.fillStyle = lin(x, 14, 0, 30, 0, [[0, '#8a5a1e'], [0.5, '#d8963a'], [1, '#8a5a1e']]); x.fill(); shade(x, false);
      x.strokeStyle = '#2a2420'; x.lineWidth = 1.6; rr(x, 15.5, 15, 13, 16, 2); x.stroke();
      x.beginPath(); x.moveTo(15.5, 15); x.lineTo(28.5, 31); x.moveTo(28.5, 15); x.lineTo(15.5, 31); x.stroke();
      x.fillStyle = '#ffe28a'; oval(x, 17.5, 8.5, 1.6, 1.1); x.fill(); oval(x, 26.5, 8.5, 1.6, 1.1); x.fill();
      x.fillStyle = '#2a2420'; rr(x, 17, 35, 10, 3, 1); x.fill();
    },
    boat: function (x) {
      x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 1.4;
      x.beginPath(); x.moveTo(16, 36); x.lineTo(9, 43); x.moveTo(28, 36); x.lineTo(35, 43); x.stroke();
      shade(x, true);
      x.beginPath(); x.moveTo(22, 2.5); x.bezierCurveTo(31, 12, 31, 26, 29.5, 38); x.lineTo(14.5, 38); x.bezierCurveTo(13, 26, 13, 12, 22, 2.5); x.closePath();
      x.fillStyle = lin(x, 13, 0, 31, 0, [[0, '#b8c4d0'], [0.5, '#ffffff'], [1, '#b8c4d0']]); x.fill(); shade(x, false);
      x.strokeStyle = '#1d6fd6'; x.lineWidth = 1.6; x.stroke();
      x.fillStyle = '#9a6a3c'; rr(x, 17, 22, 10, 13, 2); x.fill();
      x.fillStyle = lin(x, 0, 12, 0, 21, [[0, '#7fd4ff'], [1, '#1d6fd6']]);
      x.beginPath(); x.moveTo(17.5, 21); x.quadraticCurveTo(22, 11, 26.5, 21); x.closePath(); x.fill();
    },
    hover: function (x) {
      x.beginPath(); x.ellipse(22, 22, 13.5, 19.5, 0, 0, Math.PI * 2); x.strokeStyle = 'rgba(124,248,255,.85)'; x.lineWidth = 2; x.stroke();
      shade(x, true);
      x.beginPath(); x.moveTo(22, 4); x.bezierCurveTo(33, 10, 33, 32, 28, 39); x.lineTo(16, 39); x.bezierCurveTo(11, 32, 11, 10, 22, 4); x.closePath();
      x.fillStyle = lin(x, 11, 0, 33, 0, [[0, '#3b4a66'], [0.45, '#c9d6ea'], [0.55, '#e9f0fa'], [1, '#3b4a66']]); x.fill(); shade(x, false);
      x.beginPath(); x.moveTo(22, 12); x.bezierCurveTo(28, 15, 28, 24, 26, 27); x.lineTo(18, 27); x.bezierCurveTo(16, 24, 16, 15, 22, 12); x.closePath();
      x.fillStyle = lin(x, 0, 12, 0, 27, [[0, '#7cf8ff'], [1, '#14384f']]); x.fill();
      x.fillStyle = '#ff3df2'; rr(x, 16.5, 36.5, 11, 2.2, 1); x.fill();
    }
  };
  function ride(id) {
    if (!DRAW[id]) return player('#ffffff');
    var k = canvas(44, 44); DRAW[id](k.x); return out(k);
  }
  // picture for pickers (a plain canvas element, 2x)
  function rideCanvas(id) {
    var img = ride(id), c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    c.getContext('2d').putImageData(img, 0, 0); return c;
  }

  R.blips = { S: S, fixed: fixed, report: report, player: player, waypoint: waypoint, ride: ride, rideCanvas: rideCanvas, RIDES: RIDES };
})(window.RLM = window.RLM || {});
