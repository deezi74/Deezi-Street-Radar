/* Deezi Street Radar - voice styles for spoken directions (added Dec 13).
 * "Standard" is the original voice and is left exactly as it was. The others change the
 * pitch and speed of the phone's own voice and add a few lines of their own to turns,
 * new routes, arrivals and alerts. All lines here are this app's own.
 */
(function (R) {
  'use strict';
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  var STYLES = [
    { id: 'standard', name: 'Standard', blurb: 'The original voice', rate: 1.05, pitch: 1,
      sample: 'In 500 feet, turn right onto Main Street.' },
    { id: 'calm', name: 'Calm', blurb: 'Slow and easy', rate: 0.9, pitch: 0.95,
      pre: { turn: ['Easy now.', 'No rush.'], arrive: ['Nice and smooth.'], reroute: ['No problem.'], alert: ['Heads up.'] },
      sample: 'Easy now. In 500 feet, turn right onto Main Street.' },
    { id: 'hype', name: 'Hype', blurb: 'Loud and fired up', rate: 1.18, pitch: 1.15,
      pre: { turn: ['Let\'s go!', 'Here we go!', 'Big move!'], route: ['Buckle up!'], arrive: ['We made it!'], reroute: ['Plot twist!'], alert: ['Eyes up!'] },
      post: { arrive: ['Legendary drive.'] },
      sample: 'Here we go! In 500 feet, turn right onto Main Street.' },
    { id: 'cartoon', name: 'Cartoon', blurb: 'Squeaky and silly', rate: 1.2, pitch: 1.9,
      pre: { turn: ['Zoink!', 'Wheee!', 'Swoosh!'], route: ['Off we zoom!'], arrive: ['Ta-da!'], reroute: ['Whoopsie!'], alert: ['Uh oh!'] },
      sample: 'Zoink! In 500 feet, turn right onto Main Street.' },
    { id: 'radio', name: 'Dispatch', blurb: 'Like a police radio', rate: 1.1, pitch: 0.8,
      pre: { turn: ['Unit, be advised.', 'Copy.'], route: ['Dispatch here.'], arrive: ['Unit on scene.'], reroute: ['Copy, rerouting.'], alert: ['Be advised.'] },
      post: { arrive: ['Over.'] },
      sample: 'Unit, be advised. In 500 feet, turn right onto Main Street.' },
    { id: 'cowboy', name: 'Cowboy', blurb: 'Slow Old West drawl', rate: 0.88, pitch: 0.75,
      pre: { turn: ['Alright partner.', 'Steady now.'], route: ['Saddle up.'], arrive: ['Whoa there.'], reroute: ['Wrong trail, partner.'], alert: ['Watch yourself, partner.'] },
      post: { arrive: ['Welcome to town.'] },
      sample: 'Alright partner. In 500 feet, turn right onto Main Street.' }
  ];
  function get(id) { return STYLES.filter(function (s) { return s.id === id; })[0] || STYLES[0]; }
  // text for a style: kind is turn, route, arrive, reroute or alert; anything else is said as written
  function dress(id, text, kind) {
    var st = get(id);
    if (!kind || !st.pre) return text;
    var a = st.pre[kind] ? pick(st.pre[kind]) + ' ' : '', b = st.post && st.post[kind] ? ' ' + pick(st.post[kind]) : '';
    return a + text + b;
  }
  function utter(id, text) {
    var st = get(id), u = new SpeechSynthesisUtterance(text);
    u.rate = st.rate; u.pitch = st.pitch; u.lang = 'en-US';
    return u;
  }
  R.voices = { STYLES: STYLES, get: get, dress: dress, utter: utter };
})(window.RLM = window.RLM || {});
