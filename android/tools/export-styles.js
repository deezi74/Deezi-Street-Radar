// Exports the web app's map looks (js/style.js) as MapLibre style files for the Android app.
// Run from the repo root: node android/tools/export-styles.js
// The car map uses the same themes, so a change to js/style.js shows up in the next APK build.
const fs = require('fs');
const path = require('path');
const S = require(path.resolve(__dirname, '../../js/style.js'));
const out = path.resolve(__dirname, '../app/src/main/assets/styles');
fs.mkdirSync(out, { recursive: true });
const list = [];
for (const t of S.themes) {
  for (const sat of [false, true]) {
    const st = S.build(t.id, true, sat);
    delete st.sky; // the web-only sky block is not part of the native style spec
    for (const k of Object.keys(st.sources)) delete st.sources[k].attribution;
    fs.writeFileSync(path.join(out, t.id + (sat ? '-sat' : '') + '.json'), JSON.stringify(st));
  }
  list.push({ id: t.id, name: t.name, dark: t.dark });
}
fs.writeFileSync(path.join(out, 'themes.json'), JSON.stringify(list));
console.log('exported', list.length, 'themes to', out);
