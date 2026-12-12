/* Deezi Street Radar - voice co-pilot.
 * Tap the mic and say where to go ("take me to Walmart in Gulfport", "nearest coffee", "cancel route",
 * "how far", "cameras ahead"). Uses the browser's speech recognition where it has one (Chrome sends the
 * audio to Google to turn it into text), with a text box everywhere else. Answers out loud with the
 * phone's own voice.
 */
(function (R) {
  'use strict';
  if (!R.app) return;   // the map could not start (no WebGL)
  var A = R.app, S = A.S, $ = function (id) { return document.getElementById(id); };
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null, listening = false, hideT;

  // ---------- the co-pilot card ----------
  function show(title, sub, ms, talking) {
    var c = $('pilot');
    $('pilotTitle').textContent = title; $('pilotSub').textContent = sub || '';
    c.classList.toggle('talk', !!talking); c.hidden = false;
    clearTimeout(hideT);
    if (ms !== 0) hideT = setTimeout(function () { c.hidden = true; }, ms || 5000);
  }
  function hide() { $('pilot').hidden = true; }
  R.pilot = { show: show, hide: hide };
  $('pilot').onclick = function () { stop(); hide(); openTyped(); };

  // ---------- understanding what was said ----------
  var CATS = {
    coffee: { words: /\b(coffee|cafe|café|starbucks|latte)\b/, label: 'coffee' },
    hotel: { words: /\b(hotel|motel|inn|place to stay|lodging)\b/, label: 'hotel' },
    food: { words: /\b(restaurant|food|eat|lunch|dinner|breakfast|burger|pizza|tacos?)\b/, label: 'restaurant' }
  };
  function handle(raw) {
    var text = String(raw || '').trim();
    if (!text) return;
    var t = text.toLowerCase().replace(/[.!?]+$/, '');
    show('"' + text + '"', 'Working on it…', 8000, true);

    if (/^(cancel|stop|end|clear)( the)?( route| navigation| navigating| directions| trip)?( please)?$/.test(t)) {
      if (R.route.active()) { R.route.clear(); reply('Route ended.', 'Route cleared'); }
      else reply('There is no route right now.', 'No route to cancel');
      return;
    }
    if (/\b(how (far|long)|eta|when (do|will) (i|we) (get|arrive)|time left|arrive)\b/.test(t)) {
      var sm = R.route.summary();
      if (!sm) { reply('There is no route right now. Tell me where to go.', 'No route yet'); return; }
      reply(R.route.sayTime(sm.secs) + ' to ' + sm.name + ', ' + R.route.speak(sm.dist) + '. You arrive around ' + sm.eta + '.',
        R.route.fmtTime(sm.secs) + ' · ' + A.fmtDist(sm.dist) + ' · arrive ' + sm.eta);
      return;
    }
    if ((/\b(cameras?|radar|flock)\b/.test(t) || /\b(police|cops?)\b.*\b(ahead|around|near me|nearby)\b/.test(t)) && !/\b(go|take|navigate|drive|route) (me )?to\b/.test(t)) {
      if (R.route.active()) {
        var c = R.route.camsAhead();
        reply(c.cams || c.police ? R.route.camLine(c).replace(' on this route', ' left on this route').replace('·', 'and') + '.' : 'No mapped cameras or police left on this route.',
          R.route.camLine(c));
      } else {
        var n = R.chips.radarCount(3219);
        reply(n.cams + (n.cams === 1 ? ' camera' : ' cameras') + ' and ' + n.police + ' police spots within 2 miles of you.',
          n.cams + ' cameras · ' + n.police + ' police within 2 mi');
      }
      return;
    }
    var dest = t.replace(/^(hey |ok |okay )?(co-?pilot,? )?/, '')
      .replace(/^(please )?(can you |could you )?(take me|drive me|navigate|go|head|get me|route me|directions|give me directions|show me the way)( back)?( to| towards)?\s+/, '')
      .replace(/^(find|find me|where is|where's|search for|look for|i need|i want|show me)( the| a| an| some)?\s+/, '')
      .replace(/^the /, '').trim();
    var near = /^(nearest|closest|a |an |some )/.test(dest) || /\bnear (me|by|here)\b|\bnearby\b/.test(dest);
    for (var k in CATS) {
      if (CATS[k].words.test(dest) && (near || dest.split(' ').length <= 2)) { nearestCat(k); return; }
    }
    dest = dest.replace(/^(nearest|closest)\s+/, '').replace(/\s+(near me|nearby|near here)$/, '');
    if (!dest) { reply('Where should I take you?', 'Say a place or address'); return; }
    geocode(dest);
  }

  function reply(say, sub) { show(say.length > 60 ? sub : say, say.length > 60 ? '' : sub, 7000, true); A.say(say); }

  function nearestCat(k) {
    var label = CATS[k].label;
    show('Looking for ' + label, 'Nearest first…', 10000, true);
    R.chips.find(k).then(function (list) {
      if (!list.length) { reply('I could not find a ' + label + ' nearby.', 'Nothing found nearby'); return; }
      var p = list[0];
      go({ lat: p.lat, lon: p.lon, name: p.name }, 'Nearest ' + label + ' is ' + p.name + ', ' + R.route.speak(p.d) + ' away.');
    }).catch(function () { reply(navigator.onLine ? 'Search did not answer. Try again in a moment.' : 'No signal, so I can\'t search right now.', 'Search failed'); });
  }

  function geocode(q) {
    show('Looking up ' + q, 'Searching near you…', 12000, true);
    var c = A.center();
    var vb = [c.lon - 0.7, c.lat + 0.7, c.lon + 0.7, c.lat - 0.7].map(function (v) { return v.toFixed(3); }).join(',');
    fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=us&viewbox=' + vb + '&q=' + encodeURIComponent(q))
      .then(function (r) { return r.json(); })
      .then(function (rows) {
        if (!rows.length) { reply('I could not find ' + q + '. Try saying the city too.', 'Not found'); return; }
        rows.sort(function (a, b) { return A.dist(c, { lat: +a.lat, lon: +a.lon }) - A.dist(c, { lat: +b.lat, lon: +b.lon }); });
        var r0 = rows[0], name = r0.name || r0.display_name.split(',')[0];
        go({ lat: +r0.lat, lon: +r0.lon, name: name }, null);
      })
      .catch(function () { reply(navigator.onLine ? 'Search did not answer. Try again in a moment.' : 'No signal, so I can\'t search right now.', 'Search failed'); });
  }

  function go(dest, intro) {
    var was = R.route.active();
    if (intro) A.say(intro);
    show((was ? 'Rerouting to ' : 'Routing to ') + dest.name, 'Finding the way…', 12000, true);
    R.route.to(dest).catch(function () {});
  }

  // ---------- listening ----------
  function stop() { if (rec && listening) try { rec.abort(); } catch (e) {} listening = false; $('bVoice').classList.remove('listening'); }
  function listen() {
    A.unlockAudio();
    if (!SR) { openTyped(); return; }
    if (listening) { stop(); hide(); return; }
    try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {}
    rec = new SR();
    rec.lang = 'en-US'; rec.interimResults = true; rec.maxAlternatives = 1; rec.continuous = false;
    var final = '';
    rec.onresult = function (e) {
      var txt = '';
      for (var i = e.resultIndex; i < e.results.length; i++) { txt += e.results[i][0].transcript; if (e.results[i].isFinal) final = txt; }
      show('"' + txt + '"', 'Listening…', 0, true);
    };
    rec.onerror = function (e) {
      listening = false; $('bVoice').classList.remove('listening');
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { show('Microphone is blocked', 'Tap here to type instead', 7000); }
      else if (e.error === 'network') show('Voice needs a signal', 'Tap here to type instead', 7000);
      else if (e.error === 'no-speech') show('I did not hear anything', 'Tap the mic and try again, or tap here to type', 6000);
      else if (e.error !== 'aborted') show('Voice did not work', 'Tap here to type instead', 6000);
    };
    rec.onend = function () {
      var was = listening; listening = false; $('bVoice').classList.remove('listening');
      if (was && final) handle(final);
      else if (was && !final && !$('pilot').hidden && /Listening/.test($('pilotSub').textContent)) show('I did not catch that', 'Tap the mic and try again, or tap here to type', 6000);
    };
    try {
      rec.start(); listening = true; $('bVoice').classList.add('listening');
      show('Where to?', 'Listening… say a place, "nearest coffee" or "cancel route"', 0, true);
    } catch (e) { openTyped(); }
  }

  function openTyped() {
    A.openSheet('Co-pilot', function (b) {
      var f = A.el('form', 'search'), i = A.el('input'); i.type = 'search'; i.placeholder = 'Where to? e.g. Walmart in Gulfport';
      i.setAttribute('aria-label', 'Tell the co-pilot where to go');
      var g = A.el('button', 'btn', 'Go'); f.appendChild(i); f.appendChild(g); b.appendChild(f);
      f.onsubmit = function (e) { e.preventDefault(); var v = i.value; A.closeSheet(); handle(v); };
      var h = A.el('div', 'say-hint');
      ['Nearest coffee', 'Find a hotel', 'Restaurant near me', 'How far?', 'Cameras ahead?', 'Cancel route'].forEach(function (x) {
        var btn = A.el('button', null, x); btn.type = 'button';
        btn.onclick = function () { A.closeSheet(); handle(x); }; h.appendChild(btn);
      });
      b.appendChild(h);
      b.appendChild(A.el('p', 'small', SR ? 'Tip: tap the mic button and just say it. Voice uses your browser\'s speech service (Chrome sends it to Google).'
        : 'This browser has no voice typing, so type here. Answers are still spoken out loud.'));
      b.appendChild(A.el('p', 'small', 'Routes by OSRM on OpenStreetMap data. Places by Nominatim. Fix a wrong road at openstreetmap.org/fixthemap.'));
      setTimeout(function () { i.focus(); }, 60);
    });
  }

  $('bVoice').onclick = listen;
  R.copilot = { handle: handle, listen: listen, openTyped: openTyped };
})(window.RLM);
