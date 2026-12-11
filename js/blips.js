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

  R.blips = { S: S, fixed: fixed, report: report, player: player, waypoint: waypoint };
})(window.RLM = window.RLM || {});
