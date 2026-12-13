/* Deezi Street Radar - first-run intro: five swipeable screens that end by asking for location.
 * Shown once (saved on the phone). Skip closes it. Settings > Show intro again brings it back.
 */
(function (R) {
  'use strict';
  var KEY = 'rlm:intro:v1';
  var SETUP_KEY = 'rlm:setup:v1';   // added Dec 13: theme, ride and voice steps after the intro

  // Neon street grid shared by the art
  function grid(extra) {
    var s = '<svg viewBox="0 0 360 300" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs><radialGradient id="ig" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#16213c"/><stop offset="1" stop-color="#0b1124"/></radialGradient>' +
      '<filter id="gl"><feGaussianBlur stdDeviation="3"/></filter></defs>' +
      '<rect width="360" height="300" rx="22" fill="url(#ig)"/>';
    for (var i = 0; i < 7; i++) s += '<path d="M' + (i * 60 - 40) + ' 0 L' + (i * 60 + 40) + ' 300" stroke="#1f2a44" stroke-width="7"/>';
    for (var j = 0; j < 6; j++) s += '<path d="M0 ' + (j * 55 + 20) + ' L360 ' + (j * 55 - 10) + '" stroke="#1f2a44" stroke-width="7"/>';
    s += '<path d="M-10 210 C 90 200 170 150 370 120" stroke="#ff3df2" stroke-width="12" opacity=".35" filter="url(#gl)" fill="none"/>' +
      '<path d="M-10 210 C 90 200 170 150 370 120" stroke="#ff3df2" stroke-width="5" fill="none"/>' +
      '<path d="M140 -10 C 150 90 120 200 150 310" stroke="#22e3ff" stroke-width="10" opacity=".35" filter="url(#gl)" fill="none"/>' +
      '<path d="M140 -10 C 150 90 120 200 150 310" stroke="#22e3ff" stroke-width="4" fill="none"/>';
    return s + (extra || '') + '</svg>';
  }
  function pin(x, y, color, glyph) {
    return '<g transform="translate(' + x + ' ' + y + ')"><circle r="24" fill="' + color + '" opacity=".22"/>' +
      '<circle r="15" fill="' + color + '" stroke="#fff" stroke-width="3"/>' + (glyph || '') + '</g>';
  }
  var CAM = '<rect x="-7" y="-4" width="11" height="8" rx="2" fill="#fff"/><path d="M4 -2 9 -5 9 5 4 2z" fill="#fff"/>';
  var STAR = '<path d="M0 -8 2.4 -2.5 8 -2.5 3.5 1 5.2 7 0 3.6 -5.2 7 -3.5 1 -8 -2.5 -2.4 -2.5z" fill="#fff"/>';
  var ME = '<g transform="translate(150 190)"><circle r="40" fill="none" stroke="#2bdc6a" stroke-width="2" opacity=".6"/>' +
    '<path d="M0 -18 13 14 0 7 -13 14z" fill="#fff" stroke="#22e3ff" stroke-width="3"/></g>';

  var SLIDES = [
    { t: 'Every camera, <em>on your map</em>', p: 'Flock plate readers, police stations and driver reports around you, on a GTA-style map.',
      art: grid(ME + pin(90, 120, '#b04dff', CAM) + pin(250, 90, '#2f7bff', STAR) + pin(280, 210, '#b04dff', CAM) + pin(60, 250, '#ff2d3d', STAR) +
        '<circle cx="150" cy="190" r="95" fill="none" stroke="#22e3ff" stroke-width="1.5" stroke-dasharray="6 6" opacity=".7"/>') },
    { t: 'Know what is <em>ahead</em>', p: 'A banner shows the camera, how far it is, the speed limit and your speed, which turns red when you are over.',
      art: grid('<g transform="translate(20 40)"><rect width="320" height="74" rx="16" fill="#101318" stroke="#ffb400" stroke-width="3"/>' +
        '<g transform="translate(38 37)"><circle r="17" fill="#b04dff" stroke="#fff" stroke-width="3"/>' + CAM + '</g>' +
        '<text x="66" y="32" fill="#fff" font-family="Arial Narrow,Arial" font-weight="700" font-size="17">PLATE READER AHEAD</text>' +
        '<text x="66" y="54" fill="#cfd6dd" font-family="Arial" font-size="14">850 ft · mapped spot</text>' +
        '<rect x="214" y="12" width="38" height="50" rx="6" fill="#fff" stroke="#111" stroke-width="3"/>' +
        '<text x="233" y="28" fill="#111" font-family="Arial" font-weight="800" font-size="7" text-anchor="middle">SPEED LIMIT</text>' +
        '<text x="233" y="54" fill="#111" font-family="Arial Narrow,Arial" font-weight="800" font-size="22" text-anchor="middle">35</text>' +
        '<circle cx="288" cy="37" r="27" fill="#ff2d3d" stroke="#fff" stroke-width="3"/>' +
        '<text x="288" y="42" fill="#fff" font-family="Arial Narrow,Arial" font-weight="800" font-size="20" text-anchor="middle">42</text></g>' +
        ME + pin(150, 105, '#b04dff', CAM)) },
    { t: 'Talk to your <em>co-pilot</em>', p: 'Say where you want to go. It finds the route, calls your turns and gets you back on route.',
      art: grid('<path d="M150 190 L150 150 L230 110 L300 140" stroke="#c23bff" stroke-width="16" opacity=".35" fill="none" stroke-linejoin="round"/>' +
        '<path d="M150 190 L150 150 L230 110 L300 140" stroke="#d36bff" stroke-width="7" fill="none" stroke-linejoin="round"/>' + ME +
        '<g transform="translate(300 140)"><circle r="14" fill="#ff7a2f" stroke="#fff" stroke-width="3"/></g>' +
        '<g transform="translate(24 222)"><rect width="312" height="58" rx="18" fill="#10142a" stroke="#4b56c8" stroke-width="2"/>' +
        '<circle cx="30" cy="29" r="18" fill="#151845" stroke="#8f9bff" stroke-width="2"/><circle cx="30" cy="29" r="8" fill="none" stroke="#9fe9ff" stroke-width="2"/>' +
        '<text x="58" y="25" fill="#fff" font-family="Arial" font-weight="700" font-size="14">Rerouting to the coffee shop</text>' +
        '<text x="58" y="44" fill="#b9c0e8" font-family="Arial" font-size="12">New route · 6 min</text>' +
        '<g fill="#8f9bff"><rect x="268" y="22" width="4" height="14" rx="2"/><rect x="276" y="16" width="4" height="26" rx="2"/><rect x="284" y="24" width="4" height="10" rx="2"/><rect x="292" y="19" width="4" height="20" rx="2"/></g></g>') },
    { t: 'Works with <em>no signal</em>', p: 'Download the Coast map before you drive, Waveland to Biloxi and Picayune, with cameras and police spots.',
      art: grid('<g transform="translate(80 70)"><rect width="200" height="160" rx="18" fill="#1d2127"/>' +
        '<text x="100" y="34" fill="#aab3bd" font-family="Arial" font-size="13" text-anchor="middle">Mississippi Coast</text>' +
        '<text x="100" y="62" fill="#fff" font-family="Arial Narrow,Arial" font-weight="700" font-size="24" text-anchor="middle">Gulfport</text>' +
        '<text x="100" y="88" fill="#fff" font-family="Arial" font-size="14" text-anchor="middle">Downloading: 64%</text>' +
        '<circle cx="100" cy="124" r="22" fill="none" stroke="#3a414b" stroke-width="4"/>' +
        '<circle cx="100" cy="124" r="22" fill="none" stroke="#22e3ff" stroke-width="4" stroke-dasharray="88 138" transform="rotate(-90 100 124)"/></g>') },
    { t: 'Now, <em>near you</em>', p: 'Allow location to see the cameras and police spots around you. Your position stays on this phone.',
      art: grid(ME + pin(80, 110, '#b04dff', CAM) + pin(255, 130, '#b04dff', CAM) +
        '<circle cx="150" cy="190" r="70" fill="none" stroke="#2f6bff" stroke-width="2" opacity=".7"/>' +
        '<circle cx="150" cy="190" r="130" fill="none" stroke="#2f6bff" stroke-width="1.5" opacity=".4"/>' +
        '<g transform="translate(40 24)"><rect width="280" height="46" rx="14" fill="#10261a" stroke="#4cd964" stroke-width="2"/>' +
        '<text x="140" y="29" fill="#fff" font-family="Arial" font-weight="700" font-size="15" text-anchor="middle">2 cameras within 2 mi of you</text></g>') }
  ];

  function seen(k) { try { return !!localStorage.getItem(k); } catch (e) { return true; } }
  function mark(k) { try { localStorage.setItem(k, String(Date.now())); } catch (e) {} }
  function needed() { return !seen(KEY) || !seen(SETUP_KEY); }

  // ---------- setup steps (added Dec 13): theme, ride, voice, with a progress bar on top ----------
  function setupSteps(box, bar, base, total, finish) {
    var A = R.app;
    if (!A || !R.picker || !A.setTheme) { finish(); return; }
    var B = R.blips, P = A.P, steps = ['theme', 'ride', 'voice'], i = 0;
    box.classList.add('setup');
    var stage = document.createElement('div'); stage.className = 'stage';
    var panel = document.createElement('div'); panel.className = 'spanel';
    var skip = document.createElement('button'); skip.className = 'skip'; skip.textContent = 'Skip setup';
    skip.onclick = function () { mark(SETUP_KEY); finish(); };
    box.appendChild(stage); box.appendChild(panel); box.appendChild(skip);
    function progress() { bar.style.width = Math.round((base + i + 1) / total * 100) + '%'; }
    function paint() {
      progress(); stage.innerHTML = ''; panel.innerHTML = '';
      var k = steps[i], h = document.createElement('h1'), p = document.createElement('p'), pk, go = document.createElement('button');
      go.className = 'cont';
      if (k === 'theme') {
        h.innerHTML = 'Pick your <em>map look</em>'; p.textContent = 'Swipe to see them all. The map behind changes as you go.';
        pk = R.picker.make({ pickOnSwipe: true, selected: P.theme,
          items: RLMStyle.themes.map(function (t) { return { id: t.id, name: t.name, art: function (a) { a.innerHTML = RLMStyle.preview(t.id); } }; }),
          onPick: function (id) { A.setTheme(id); go.textContent = 'Use ' + name(id); } });
        go.textContent = 'Use ' + name(P.theme);
      } else if (k === 'ride') {
        h.innerHTML = 'Pick your <em>ride</em>'; p.textContent = 'This is you on the map. It turns as you drive.';
        var big = document.createElement('div'); big.className = 'bigride'; stage.appendChild(big);
        var showBig = function (id) {
          var r = B.RIDES.filter(function (x) { return x.id === id; })[0];
          big.innerHTML = ''; big.style.setProperty('--glow', r && r.glow ? r.glow : 'transparent');
          big.appendChild(B.rideCanvas(id));
        };
        showBig(P.ride);
        pk = R.picker.make({ pickOnSwipe: true, selected: P.ride, items: A.rideItems(),
          onPick: function (id) { A.setRide(id); showBig(id); go.textContent = 'This is my ride'; } });
        go.textContent = 'This is my ride';
      } else {
        h.innerHTML = 'Pick a <em>voice</em>'; p.textContent = 'Tap one to hear how it calls your turns.';
        var vname = function (id) { return R.voices.get(id).name; };
        pk = R.picker.make({ round: false, fireSame: true, selected: P.voiceStyle, items: A.voiceItems(),
          onPick: function (id) { A.setVoice(id, true); go.textContent = 'Ride with ' + vname(id); } });
        go.textContent = 'Ride with ' + vname(P.voiceStyle);
      }
      panel.appendChild(h); panel.appendChild(p); panel.appendChild(pk.el);
      var row = document.createElement('div'); row.className = 'srow';
      if (i > 0) { var back = document.createElement('button'); back.className = 'later'; back.textContent = 'Back'; back.onclick = function () { i--; paint(); }; row.appendChild(back); }
      go.onclick = function () {
        if (i < steps.length - 1) { i++; paint(); return; }
        mark(SETUP_KEY); finish();
      };
      panel.appendChild(go); panel.appendChild(row);
      setTimeout(function () { go.focus(); }, 50);
    }
    function name(id) { var t = RLMStyle.themes.filter(function (x) { return x.id === id; })[0]; return t ? t.name : 'this look'; }
    paint();
  }

  function show(done, opts) {
    var box = document.getElementById('intro');
    box.innerHTML = ''; box.classList.remove('setup');
    var finished = false, started = false;
    var onlySetup = !(opts && opts.all) && seen(KEY) && !seen(SETUP_KEY);
    var total = (onlySetup ? 0 : SLIDES.length) + 3;
    var top = document.createElement('div'); top.className = 'progress'; var bar = document.createElement('i'); top.appendChild(bar);
    function start() { if (started) return; started = true; done(); }   // GPS starts once, when location is asked
    function close() {
      if (finished) return; finished = true;
      box.hidden = true; box.innerHTML = ''; box.classList.remove('setup');
      start();
    }
    function finish() {
      mark(KEY);
      if (seen(SETUP_KEY) && !(opts && opts.all)) { close(); return; }
      // after the intro's last screen: start GPS (location prompt), then the setup steps
      start();
      box.innerHTML = ''; box.appendChild(top);
      setupSteps(box, bar, onlySetup ? 0 : SLIDES.length, total, close);
    }
    function skipAll() { mark(KEY); mark(SETUP_KEY); close(); }
    if (onlySetup) {
      start();   // location was allowed before; show the map behind the setup
      box.hidden = false; box.appendChild(top);
      setupSteps(box, bar, 0, total, close);
      return;
    }
    var brand = document.createElement('div'); brand.className = 'brandmark'; brand.textContent = 'STREET RADAR';
    var skip = document.createElement('button'); skip.className = 'skip'; skip.textContent = 'Skip';
    skip.onclick = skipAll;
    var track = document.createElement('div'); track.className = 'slides';
    SLIDES.forEach(function (sl, i) {
      var d = document.createElement('section'); d.className = 'slide';
      d.setAttribute('aria-label', 'Intro ' + (i + 1) + ' of ' + SLIDES.length);
      d.innerHTML = '<div class="art">' + sl.art + '</div><h1>' + sl.t + '</h1><p>' + sl.p + '</p>';
      track.appendChild(d);
    });
    var foot = document.createElement('div'); foot.className = 'foot';
    var dots = document.createElement('div'); dots.className = 'dots';
    SLIDES.forEach(function () { dots.appendChild(document.createElement('i')); });
    var cont = document.createElement('button'); cont.className = 'cont';
    var later = document.createElement('button'); later.className = 'later'; later.textContent = 'Not now'; later.hidden = true;
    later.onclick = finish;   // GPS still starts; the browser asks for location itself
    foot.appendChild(dots); foot.appendChild(cont); foot.appendChild(later);
    box.appendChild(top); box.appendChild(brand); box.appendChild(skip); box.appendChild(track); box.appendChild(foot);
    box.hidden = false;

    var idx = 0;
    function paint() {
      [].forEach.call(dots.children, function (d, i) { d.className = i === idx ? 'on' : ''; });
      bar.style.width = Math.round((idx + 1) / total * 100) + '%';
      var last = idx === SLIDES.length - 1;
      cont.textContent = last ? 'Allow location' : 'Continue';
      later.hidden = !last; skip.hidden = last;
    }
    track.addEventListener('scroll', function () {
      if (!track.clientWidth) return;
      var i = Math.round(track.scrollLeft / track.clientWidth);
      if (i !== idx) { idx = i; paint(); }
    }, { passive: true });
    cont.onclick = function () {
      if (idx < SLIDES.length - 1) { idx++; track.scrollTo({ left: idx * track.clientWidth, behavior: 'smooth' }); paint(); return; }
      finish();   // starting GPS here makes the browser show its location prompt
    };
    document.addEventListener('keydown', function k(e) {
      if (box.hidden) { document.removeEventListener('keydown', k); return; }
      if (box.classList.contains('setup')) return;
      if (e.key === 'ArrowRight') cont.onclick();
      if (e.key === 'Escape') skipAll();
    });
    paint();
    setTimeout(function () { cont.focus(); }, 50);
  }

  R.intro = { needed: needed, show: show };
})(window.RLM = window.RLM || {});
