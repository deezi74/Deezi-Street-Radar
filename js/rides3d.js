/* Deezi Street Radar - real 3D ride models (added Dec 14).
 * Small low-poly models built in code (no model files) and drawn with plain WebGL as a
 * MapLibre custom layer. They sit on the map at your position, turn with your heading, tilt with
 * the 3D camera and hide behind 3D buildings. They keep the same size on screen at any zoom.
 * If 3D can't start, or "3D rides" is off in Settings, the flat ride pictures show as before.
 */
(function (R) {
  'use strict';

  // ---------- mesh building (model units are about a meter; nose points to +y, up is +z) ----------
  function hex(c) { c = c.replace('#', ''); return [parseInt(c.slice(0, 2), 16) / 255, parseInt(c.slice(2, 4), 16) / 255, parseInt(c.slice(4, 6), 16) / 255]; }
  function Mesh() { this.v = []; }
  Mesh.prototype.tri = function (a, b, c, n, col, em) {
    var self = this; [a, b, c].forEach(function (p) { self.v.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], em || 0); });
  };
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  // flat-shaded polygon face; the normal is turned to face away from the shape's center
  Mesh.prototype.face = function (pts, center, col, em) {
    var n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    var fc = [0, 0, 0]; pts.forEach(function (p) { fc[0] += p[0] / pts.length; fc[1] += p[1] / pts.length; fc[2] += p[2] / pts.length; });
    var o = sub(fc, center); if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) n = [-n[0], -n[1], -n[2]];
    for (var i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1], n, col, em);
  };
  // box from center and size; top can be narrowed (taper) for wedge shapes
  Mesh.prototype.box = function (cx, cy, cz, sx, sy, sz, color, em, taper) {
    var col = hex(color), hx = sx / 2, hy = sy / 2, hz = sz / 2, t = taper || [1, 1];
    var b = [[cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz]];
    var u = [[cx - hx * t[0], cy - hy * t[1], cz + hz], [cx + hx * t[0], cy - hy * t[1], cz + hz], [cx + hx * t[0], cy + hy * t[1], cz + hz], [cx - hx * t[0], cy + hy * t[1], cz + hz]];
    var c = [cx, cy, cz];
    this.face([b[0], b[1], b[2], b[3]], c, col, em); this.face([u[0], u[1], u[2], u[3]], c, col, em);
    for (var i = 0; i < 4; i++) { var j = (i + 1) % 4; this.face([b[i], b[j], u[j], u[i]], c, col, em); }
    return this;
  };
  // cylinder; axis 'x' (wheels) or 'z' (pucks, legs)
  Mesh.prototype.cyl = function (cx, cy, cz, r, len, axis, color, em, seg) {
    var col = hex(color), n = seg || 14, h = len / 2, ring = function (o) {
      var out = []; for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2, s = Math.sin(a) * r, k = Math.cos(a) * r;
        out.push(axis === 'x' ? [cx + o, cy + s, cz + k] : axis === 'y' ? [cx + s, cy + o, cz + k] : [cx + s, cy + k, cz + o]); }
      return out; };
    var A = ring(-h), B = ring(h), c = [cx, cy, cz];
    this.face(A, c, col, em); this.face(B.slice(), c, col, em);
    for (var i = 0; i < n; i++) { var j = (i + 1) % n; this.sideQuad(A[i], A[j], B[j], B[i], c, axis, [cx, cy, cz], col, em); }
    return this;
  };
  // smooth side of a cylinder: normal points out from the axis
  Mesh.prototype.sideQuad = function (a, b, c2, d, center, axis, ctr, col, em) {
    var self = this;
    function nrm(p) { var v = sub(p, ctr); if (axis === 'x') v[0] = 0; else if (axis === 'y') v[1] = 0; else v[2] = 0; return norm(v); }
    [[a, b, c2], [a, c2, d]].forEach(function (t) {
      t.forEach(function (p) { var n = nrm(p); self.v.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], em || 0); });
    });
  };
  // ellipsoid (smooth)
  Mesh.prototype.ball = function (cx, cy, cz, rx, ry, rz, color, em) {
    var col = hex(color), st = 8, sl = 12, self = this;
    function P(i, j) { var t = i / st * Math.PI, f = j / sl * Math.PI * 2; return [Math.sin(t) * Math.cos(f), Math.sin(t) * Math.sin(f), Math.cos(t)]; }
    function put(u) { var n = norm([u[0] / rx, u[1] / ry, u[2] / rz]);
      self.v.push(cx + u[0] * rx, cy + u[1] * ry, cz + u[2] * rz, n[0], n[1], n[2], col[0], col[1], col[2], em || 0); }
    for (var i = 0; i < st; i++) for (var j = 0; j < sl; j++) {
      var a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      put(a); put(b); put(c); put(a); put(c); put(d);
    }
    return this;
  };
  // flat outline (x, y points) pushed up from z0 to z1; fan from (fx, fy) for the caps
  Mesh.prototype.prism = function (pts, z0, z1, top, side, em, fan) {
    var ct = hex(top), cs = hex(side), f = fan || [0, 0], c = [f[0], f[1], (z0 + z1) / 2], n = pts.length;
    for (var i = 0; i < n; i++) {
      var a = pts[i], b = pts[(i + 1) % n];
      this.face([[f[0], f[1], z1], [a[0], a[1], z1], [b[0], b[1], z1]], [f[0], f[1], z0], ct, em);
      this.face([[f[0], f[1], z0], [b[0], b[1], z0], [a[0], a[1], z0]], [f[0], f[1], z1], cs, em);
      this.face([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], c, cs, em);
    }
    return this;
  };

  // ---------- the rides (our own simple designs) ----------
  var MODELS = {
    arrow: function (m) {   // radar arrow, raised with a dark rim
      var o = [[0, 4.6], [3.6, -3.8], [0, -1.9], [-3.6, -3.8]], i = [[0, 3.6], [2.8, -2.9], [0, -1.2], [-2.8, -2.9]];
      m.prism(o, 0, 0.9, '#20242a', '#0b0d10', 0, [0, -0.6]);
      m.prism(i, 0.9, 1.6, '#ffffff', '#c7ced6', 0.1, [0, -0.4]);
    },
    gps: function (m) {     // raised navigation puck
      m.cyl(0, 0, 0.35, 4.2, 0.7, 'z', '#ffffff', 0.15, 24);
      m.cyl(0, 0, 0.95, 3.7, 0.7, 'z', '#1d5fe0', 0.1, 24);
      m.prism([[0, 2.9], [2.2, -2.2], [0, -1.1], [-2.2, -2.2]], 1.3, 1.9, '#ffffff', '#dfe8ff', 0.2, [0, -0.3]);
    },
    bike: function (m) {
      m.cyl(0, 2.3, 0.75, 0.75, 0.5, 'x', '#15161a', 0, 16); m.cyl(0, 2.3, 0.75, 0.82, 0.18, 'x', '#22e3ff', 0.9, 16);
      m.cyl(0, -2.3, 0.8, 0.8, 0.6, 'x', '#15161a', 0, 16); m.cyl(0, -2.3, 0.8, 0.87, 0.2, 'x', '#22e3ff', 0.9, 16);
      m.box(0, 0, 1.15, 1.0, 4.0, 0.8, '#4b2f8a', 0, [0.7, 0.95]);
      m.box(0, 1.6, 1.5, 0.8, 1.4, 0.5, '#6d47c9', 0, [0.6, 0.7]);
      m.box(0, -0.7, 1.7, 0.75, 1.6, 0.25, '#121218');
      m.box(0.52, 0.2, 1.2, 0.08, 2.6, 0.12, '#ff3df2', 1); m.box(-0.52, 0.2, 1.2, 0.08, 2.6, 0.12, '#ff3df2', 1);
      m.box(0, 1.9, 2.0, 2.4, 0.18, 0.14, '#d7dbe2', 0.2);
      m.box(0, 2.85, 1.5, 0.3, 0.12, 0.2, '#7cf8ff', 1);
    },
    horse: function (m) {
      [[0.45, 1.0], [-0.45, 1.0], [0.45, -1.1], [-0.45, -1.1]].forEach(function (l) { m.cyl(l[0], l[1], 0.65, 0.18, 1.3, 'z', '#5a3218', 0, 8); });
      m.ball(0, 0, 1.7, 0.65, 1.7, 0.6, '#9a5b2e');
      m.box(0, 1.8, 2.3, 0.45, 0.9, 1.1, '#9a5b2e', 0, [0.8, 0.8]);
      m.box(0, 2.45, 2.8, 0.42, 1.0, 0.42, '#8a5128');
      m.box(0, 1.6, 2.5, 0.16, 1.1, 1.0, '#2b1a0e');
      m.box(0, -0.1, 2.25, 0.95, 1.0, 0.18, '#3d2a1a');
      m.box(0, -1.85, 1.6, 0.16, 0.5, 0.9, '#2b1a0e', 0, [1, 0.6]);
      m.box(0.13, 2.25, 3.15, 0.08, 0.12, 0.25, '#5a3218'); m.box(-0.13, 2.25, 3.15, 0.08, 0.12, 0.25, '#5a3218');
    },
    kart: function (m) {
      [[1.05, 1.15, 0.32], [-1.05, 1.15, 0.32], [1.1, -1.2, 0.38], [-1.1, -1.2, 0.38]].forEach(function (w) { m.cyl(w[0], w[1], w[2], w[2], 0.45, 'x', '#16181c', 0, 12); });
      m.box(0, 0, 0.35, 1.5, 3.2, 0.3, '#c4161f');
      m.box(0, 1.55, 0.45, 1.4, 0.5, 0.35, '#ff3b3b', 0, [0.9, 0.6]);
      m.box(0, 1.85, 0.35, 1.9, 0.18, 0.15, '#ffd400', 0.3);
      m.box(0, -1.3, 0.75, 1.0, 0.5, 0.6, '#2a2a2a');
      m.box(0, -0.4, 0.7, 0.8, 0.9, 0.4, '#222831');
      m.ball(0, -0.3, 1.25, 0.38, 0.4, 0.38, '#f2f4f7');
      m.box(0, -0.05, 1.27, 0.42, 0.12, 0.16, '#1e3a5a', 0.3);
    },
    buggy: function (m) {
      [[1.3, 1.4], [-1.3, 1.4], [1.35, -1.4], [-1.35, -1.4]].forEach(function (w) { m.cyl(w[0], w[1], 0.62, 0.62, 0.6, 'x', '#1b1d20', 0, 12); });
      m.box(0, 0, 0.7, 1.8, 3.6, 0.45, '#c07a26');
      m.box(0, 1.65, 0.85, 1.6, 0.6, 0.35, '#d8963a', 0, [0.9, 0.7]);
      [[0.75, 0.9], [-0.75, 0.9], [0.75, -1.0], [-0.75, -1.0]].forEach(function (p) { m.box(p[0], p[1], 1.55, 0.1, 0.1, 1.3, '#2a2420'); });
      m.box(0.75, -0.05, 2.2, 0.1, 2.0, 0.1, '#2a2420'); m.box(-0.75, -0.05, 2.2, 0.1, 2.0, 0.1, '#2a2420');
      m.box(0, 0.9, 2.2, 1.6, 0.1, 0.1, '#2a2420'); m.box(0, -1.0, 2.2, 1.6, 0.1, 0.1, '#2a2420');
      m.box(0.45, 1.95, 1.05, 0.25, 0.1, 0.16, '#ffe28a', 1); m.box(-0.45, 1.95, 1.05, 0.25, 0.1, 0.16, '#ffe28a', 1);
      m.box(0, -0.2, 1.05, 0.9, 1.0, 0.3, '#2a2420');
    },
    boat: function (m) {
      var hull = [[0, 3.8], [1.2, 2.0], [1.35, -0.5], [1.2, -2.6], [-1.2, -2.6], [-1.35, -0.5], [-1.2, 2.0]];
      m.prism(hull, 0, 0.9, '#f4f7fa', '#c8d3de', 0, [0, 0]);
      m.prism([[0, 3.0], [1.0, 1.6], [1.1, -0.5], [1.0, -2.3], [-1.0, -2.3], [-1.1, -0.5], [-1.0, 1.6]], 0.9, 0.95, '#a8743f', '#8a5f33', 0, [0, 0]);
      m.box(0, -0.3, 1.3, 1.3, 1.6, 0.7, '#e8edf2', 0, [0.9, 0.85]);
      m.box(0, 0.55, 1.45, 1.2, 0.12, 0.45, '#2f9bff', 0.6);
      m.box(1.36, 0.2, 0.55, 0.04, 3.6, 0.12, '#1d6fd6', 0.4); m.box(-1.36, 0.2, 0.55, 0.04, 3.6, 0.12, '#1d6fd6', 0.4);
      m.box(0, -2.75, 0.6, 0.5, 0.35, 0.7, '#30343a');
    },
    hover: function (m) {
      m.cyl(0, 0, 0.35, 2.1, 0.12, 'z', '#7cf8ff', 1, 28);
      var body = [[0, 3.6], [1.3, 2.2], [1.55, 0], [1.4, -2.4], [0.9, -3.0], [-0.9, -3.0], [-1.4, -2.4], [-1.55, 0], [-1.3, 2.2]];
      m.prism(body, 0.7, 1.4, '#c9d6ea', '#5d6f8c', 0.05, [0, 0]);
      m.ball(0, 0.2, 1.55, 0.85, 1.5, 0.5, '#41d9f2', 0.35);
      m.box(0, -2.95, 1.05, 1.6, 0.12, 0.25, '#ff3df2', 1);
      m.box(1.55, -0.5, 1.05, 0.08, 2.2, 0.1, '#7cf8ff', 1); m.box(-1.55, -0.5, 1.05, 0.08, 2.2, 0.1, '#7cf8ff', 1);
    }
  };
  function extent(v) {
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (var i = 0; i < v.length; i += 10) { x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]); y0 = Math.min(y0, v[i + 1]); y1 = Math.max(y1, v[i + 1]); }
    return Math.max(x1 - x0, y1 - y0, 1);
  }
  function build(id) { var m = new Mesh(); (MODELS[id] || MODELS.arrow)(m); return new Float32Array(m.v); }

  var VS = 'attribute vec3 a_pos; attribute vec3 a_nrm; attribute vec3 a_col; attribute float a_em;' +
    'uniform mat4 u_m; uniform vec3 u_light; varying vec3 v_c;' +
    'void main(){ vec3 n = normalize(a_nrm); float d = max(dot(n, u_light), 0.0); float up = max(n.z, 0.0);' +
    ' vec3 c = a_col * (0.38 + 0.62 * d + 0.12 * up) + a_col * a_em * 0.85 + vec3(0.12) * pow(up, 6.0);' +
    ' v_c = min(c, vec3(1.0)); gl_Position = u_m * vec4(a_pos, 1.0); }';
  var FS = 'precision mediump float; varying vec3 v_c; void main(){ gl_FragColor = vec4(v_c, 1.0); }';

  // ---------- layer ----------
  if (!R.app) { R.rides3d = { build: build, MODELS: MODELS }; return; }
  var A = R.app, map = A.map, P = A.P, S = A.S;
  if (P.rides3d == null) P.rides3d = true;
  var ok3d = true, gl0 = null, prog = null, bufs = {}, cur = null, shown = 0;

  function compile(gl, type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  // model matrix (column-major): turn by heading, flip y for web mercator, scale, move to position
  function modelMatrix(mx, my, k, headingDeg) {
    var h = headingDeg * Math.PI / 180, c = Math.cos(h), s = Math.sin(h);
    return [k * c, k * s, 0, 0, k * s, -k * c, 0, 0, 0, 0, k, 0, mx, my, 0, 1];
  }
  function mul(a, b) {
    var o = new Float32Array(16);
    for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
      o[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
    }
    return o;
  }
  var layer = {
    id: 'me-3d', type: 'custom', renderingMode: '3d',
    onAdd: function (m, gl) {
      try {
        gl0 = gl;
        prog = gl.createProgram();
        gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        bufs = {};
      } catch (e) { fail(e); }
    },
    onRemove: function () { prog = null; bufs = {}; },
    render: function (gl, matrix) {
      if (!ok3d || !prog || !S.pos || !P.rides3d) return;
      try {
        var id = P.ride || 'arrow', b = bufs[id];
        if (!b) { var data = build(id); b = bufs[id] = { buf: gl.createBuffer(), n: data.length / 10, size: extent(data) }; gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); }
        var mc = maplibregl.MercatorCoordinate.fromLngLat([S.pos.lon, S.pos.lat], 0);
        // same size on screen at any zoom: about 64 px across its longest side
        var mpp = 40075016.686 * Math.cos(S.pos.lat * Math.PI / 180) / (512 * Math.pow(2, map.getZoom()));
        var k = mc.meterInMercatorCoordinateUnits() * (64 * mpp / b.size);
        var u = mul(matrix, modelMatrix(mc.x, mc.y, k, S.heading || 0));
        // the map's own vertex arrays must not pick up our buffers
        if (gl.bindVertexArray) gl.bindVertexArray(null);
        else { var vao = gl.getExtension && gl.getExtension('OES_vertex_array_object'); if (vao) vao.bindVertexArrayOES(null); }
        gl.useProgram(prog);
        gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'u_m'), false, u);
        gl.uniform3fv(gl.getUniformLocation(prog, 'u_light'), [0.35, -0.45, 0.82]);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
        var names = ['a_pos', 'a_nrm', 'a_col', 'a_em'], sizes = [3, 3, 3, 1], off = 0;
        names.forEach(function (nm, i) {
          var loc = gl.getAttribLocation(prog, nm); if (loc < 0) { off += sizes[i]; return; }
          gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, sizes[i], gl.FLOAT, false, 40, off * 4); off += sizes[i];
        });
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
        gl.drawArrays(gl.TRIANGLES, 0, b.n);
        names.forEach(function (nm) { var loc = gl.getAttribLocation(prog, nm); if (loc >= 0) gl.disableVertexAttribArray(loc); });
        if (!shown++) setTimeout(flat, 0);   // hide the flat picture only once the model has really drawn
      } catch (e) { fail(e); }
    }
  };
  function fail(e) { ok3d = false; console.warn('3D rides off:', e); flat(); }

  // when the 3D model draws, the flat picture hides (the glow and ring under it stay)
  function flat() {
    if (!map.getLayer('me')) return;
    var on3d = ok3d && P.rides3d && shown > 0;
    map.setPaintProperty('me', 'icon-opacity', on3d ? 0 : 1);
  }
  function ring() {
    if (map.getLayer('me-ring') || !map.getSource('me')) return;
    map.addLayer({ id: 'me-ring', type: 'circle', source: 'me',
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 14, 17, 34], 'circle-color': 'rgba(0,0,0,0)',
        'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff', 'circle-stroke-opacity': 0, 'circle-pitch-alignment': 'map' } }, 'me');
  }
  function paintRing() {
    if (!map.getLayer('me-ring')) return;
    var r = (R.blips.RIDES || []).filter(function (x) { return x.id === P.ride; })[0], on = !!(r && r.glow) && P.rides3d && ok3d;
    map.setPaintProperty('me-ring', 'circle-stroke-color', r && r.glow || '#ffffff');
    map.setPaintProperty('me-ring', 'circle-stroke-opacity', on ? 0.8 : 0);
  }
  function add() {
    if (!map.getSource('me') || map.getLayer('me-3d')) return;
    try { ring(); map.addLayer(layer); } catch (e) { fail(e); }
    flat(); paintRing();
  }
  A.on('style', add);
  A.on('fix', function () { map.triggerRepaint(); });
  A.on('ride', function () { paintRing(); map.triggerRepaint(); });
  add();

  function set(on) { P.rides3d = on; A.save(); flat(); paintRing(); map.triggerRepaint(); }
  R.rides3d = { build: build, extent: extent, MODELS: MODELS, set: set, on: function () { return ok3d && P.rides3d; }, drawn: function () { return shown; }, _matrix: modelMatrix };
})(window.RLM);
