/* Deezi Street Radar - round swipe picker (added Dec 13), used for themes, rides and voices.
 * Swipe sideways or tap an item. The item in the middle is the one picked.
 */
(function (R) {
  'use strict';
  // opts: items [{id, name, sub, art: function(el)}], selected, onPick(id), round (default true), pickOnSwipe
  function make(opts) {
    var wrap = document.createElement('div'); wrap.className = 'picker' + (opts.round === false ? ' flat' : '');
    var track = document.createElement('div'); track.className = 'ptrack'; track.setAttribute('role', 'listbox');
    var cur = opts.selected, buttons = {};
    opts.items.forEach(function (it) {
      var b = document.createElement('button'); b.className = 'pitem'; b.type = 'button';
      b.setAttribute('role', 'option'); b.dataset.id = it.id;
      var art = document.createElement('span'); art.className = 'part'; if (it.art) it.art(art);
      var nm = document.createElement('span'); nm.className = 'pname'; nm.textContent = it.name;
      b.appendChild(art); b.appendChild(nm);
      if (it.sub) { var sb = document.createElement('span'); sb.className = 'psub'; sb.textContent = it.sub; b.appendChild(sb); }
      b.onclick = function () { choose(it.id, true); center(it.id, true); };
      buttons[it.id] = b; track.appendChild(b);
    });
    var prev = document.createElement('button'); prev.className = 'parrow l'; prev.type = 'button'; prev.setAttribute('aria-label', 'Previous'); prev.textContent = '‹';
    var next = document.createElement('button'); next.className = 'parrow r'; next.type = 'button'; next.setAttribute('aria-label', 'Next'); next.textContent = '›';
    function step(d) {
      var ids = opts.items.map(function (x) { return x.id; }), i = ids.indexOf(cur);
      var j = Math.max(0, Math.min(ids.length - 1, i + d)); choose(ids[j], true); center(ids[j], true);
    }
    prev.onclick = function () { step(-1); }; next.onclick = function () { step(1); };
    wrap.appendChild(prev); wrap.appendChild(track); wrap.appendChild(next);

    function paint() {
      Object.keys(buttons).forEach(function (id) {
        buttons[id].classList.toggle('sel', id === cur); buttons[id].setAttribute('aria-selected', id === cur ? 'true' : 'false');
      });
    }
    function choose(id, fire) { if (id === cur && !fire) return; var changed = id !== cur; cur = id; paint(); if (fire && opts.onPick && (changed || opts.fireSame)) opts.onPick(id); }
    function center(id, smooth) {
      var b = buttons[id]; if (!b || !track.clientWidth) return;
      var left = b.offsetLeft - (track.clientWidth - b.offsetWidth) / 2;
      ignore = Date.now() + 600;
      if (track.scrollTo) track.scrollTo({ left: left, behavior: smooth ? 'smooth' : 'auto' }); else track.scrollLeft = left;
    }
    var st, ignore = 0;
    track.addEventListener('scroll', function () {
      if (!opts.pickOnSwipe) return;
      clearTimeout(st);
      st = setTimeout(function () {
        if (Date.now() < ignore) return;
        var mid = track.scrollLeft + track.clientWidth / 2, best = null, bd = 1e9;
        Object.keys(buttons).forEach(function (id) {
          var b = buttons[id], d = Math.abs(b.offsetLeft + b.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = id; }
        });
        if (best && best !== cur) choose(best, true);
      }, 140);
    }, { passive: true });
    paint();
    // once it is on screen, put the picked item in the middle
    setTimeout(function () { center(cur, false); }, 30);
    return { el: wrap, get: function () { return cur; }, set: function (id) { choose(id, false); center(id, true); } };
  }
  R.picker = { make: make };
})(window.RLM = window.RLM || {});
