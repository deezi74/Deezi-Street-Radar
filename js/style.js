/* Deezi Street Radar - map style builder.
 * Builds a MapLibre style on OpenFreeMap vector tiles (OpenMapTiles schema).
 * Two looks: "night" (dark, neon roads, GTA radar feel) and "day" (paper map feel).
 * Works in the browser (window.RLMStyle) and in Node (module.exports) for validation.
 */
(function (root) {
  'use strict';

  var TILES = 'https://tiles.openfreemap.org/planet';
  var GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
  var FONT = ['Noto Sans Regular'];
  var FONT_B = ['Noto Sans Bold'];
  // Satellite: USGS The National Map orthoimagery (US public domain, no key). Zoom 16 is its sharpest level.
  var SAT = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}';

  var PALETTES = {
    night: {
      bg: '#14171c', land: '#171b21', resid: '#1b2027', wood: '#16261c', grass: '#182a1f',
      park: '#163322', water: '#0d2638', waterLine: '#123a55', sand: '#2a2a22',
      bldg: '#232a33', bldgTop: '#2c3541', bldgLine: '#323c48',
      casing: '#0b0d10', minor: '#3a424d', service: '#2c333c', tertiary: '#5b6573',
      secondary: '#7d8796', primary: '#22e3ff', trunk: '#22e3ff', motorway: '#ff3df2',
      rail: '#4a4f58', path: '#3b4a42',
      label: '#e8edf2', labelHalo: '#0b0d10', roadLabel: '#c9d3de', waterLabel: '#5fb6e6',
      place: '#ffffff', glow: 0.35
    },
    day: {
      bg: '#e9e5da', land: '#ece8de', resid: '#e4ded0', wood: '#bcd7a6', grass: '#c9e2b3',
      park: '#b9dca2', water: '#8cc4e4', waterLine: '#79b6da', sand: '#efe2b8',
      bldg: '#d6cfc1', bldgTop: '#e2dbcd', bldgLine: '#c4bcab',
      casing: '#a9a394', minor: '#ffffff', service: '#f7f5ef', tertiary: '#fff7d6',
      secondary: '#ffe9a8', primary: '#ffd36b', trunk: '#ffb347', motorway: '#f08a3c',
      rail: '#9a958a', path: '#b9b2a2',
      label: '#2b2b2b', labelHalo: '#ffffff', roadLabel: '#3d3d3d', waterLabel: '#2a6f99',
      place: '#1c1c1c', glow: 0
    },
    vice: {
      bg: '#1a1230', land: '#1d1435', resid: '#231842', wood: '#173a3a', grass: '#1a4040',
      park: '#1b4a44', water: '#0e3550', waterLine: '#1b5f86', sand: '#4a3352',
      bldg: '#2c2050', bldgTop: '#5a3a7a', bldgLine: '#3b2b66',
      casing: '#0f0a1e', minor: '#4a3a6e', service: '#36295a', tertiary: '#7a5fa8',
      secondary: '#ff9e5e', primary: '#ff5fa2', trunk: '#ff5fa2', motorway: '#2ff3e0',
      rail: '#5a4a7a', path: '#4b3d66',
      label: '#fff0fa', labelHalo: '#120b24', roadLabel: '#ffd6ec', waterLabel: '#6fe0ff',
      place: '#ffffff', glow: 0.45
    },
    classic: {
      bg: '#2b2f33', land: '#30353a', resid: '#343a40', wood: '#2f3d32', grass: '#334236',
      park: '#36503b', water: '#3b5f7a', waterLine: '#4a7494', sand: '#4b4a3e',
      bldg: '#40464d', bldgTop: '#5a626b', bldgLine: '#4a5159',
      casing: '#1f2225', minor: '#6c737b', service: '#565c63', tertiary: '#9aa1a8',
      secondary: '#b9bfc5', primary: '#d8dcdf', trunk: '#e6e9eb', motorway: '#f2c14e',
      rail: '#5c6167', path: '#4f5a52',
      label: '#f4f5f6', labelHalo: '#1f2225', roadLabel: '#e0e3e6', waterLabel: '#a9d2ef',
      place: '#ffffff', glow: 0
    },
    // added Dec 13: four more looks
    west: {   // Old West: sepia paper, ink roads, rust highways
      bg: '#d9c39a', land: '#dcc69d', resid: '#d2b98c', wood: '#b9a170', grass: '#c8b07e',
      park: '#bda46f', water: '#9fb3a8', waterLine: '#7f968a', sand: '#e6d2a6',
      bldg: '#c2a677', bldgTop: '#a88b5c', bldgLine: '#8e7349',
      casing: '#5b4329', minor: '#efe0bd', service: '#e6d3ab', tertiary: '#f3e3bc',
      secondary: '#e9c98c', primary: '#d9a45b', trunk: '#c4823e', motorway: '#a3532a',
      rail: '#5b4329', path: '#8e7349',
      label: '#3b2a17', labelHalo: '#ead8b2', roadLabel: '#4a3520', waterLabel: '#3f5c52',
      place: '#2b1d0e', glow: 0
    },
    waste: {   // wasteland: dark olive ground, toxic green roads
      bg: '#14180f', land: '#171c11', resid: '#1d2314', wood: '#1f2a14', grass: '#232e15',
      park: '#263316', water: '#13221e', waterLine: '#1f3a30', sand: '#3a3520',
      bldg: '#262b1c', bldgTop: '#3a4128', bldgLine: '#323823',
      casing: '#080a05', minor: '#3d4628', service: '#2d331e', tertiary: '#6a7a38',
      secondary: '#93a844', primary: '#b6ff3a', trunk: '#b6ff3a', motorway: '#ffb000',
      rail: '#4a4a30', path: '#3f4a2a',
      label: '#e6f5c8', labelHalo: '#080a05', roadLabel: '#d4eaa6', waterLabel: '#7fc9a6',
      place: '#f4ffd9', glow: 0.4
    },
    holiday: {   // holiday: deep pine night, candy-red and gold roads, snowy parks
      bg: '#0e1f1a', land: '#10231d', resid: '#142a23', wood: '#0f3326', grass: '#173b2d',
      park: '#e8f1f4', water: '#0f2a40', waterLine: '#1d4a6b', sand: '#d8e4ea',
      bldg: '#1c3a2f', bldgTop: '#7a1f2b', bldgLine: '#24493b',
      casing: '#06110d', minor: '#3a5a4c', service: '#2a463b', tertiary: '#cfe3ea',
      secondary: '#ffd166', primary: '#ff3b4f', trunk: '#ff3b4f', motorway: '#ffd166',
      rail: '#5a7a6c', path: '#4a6a5c',
      label: '#fff8e8', labelHalo: '#06110d', roadLabel: '#ffe9e9', waterLabel: '#9fd6ff',
      place: '#ffffff', glow: 0.4
    },
    street: {   // plain street look: light grey land, white roads, like an everyday car map
      bg: '#f2f3f5', land: '#f2f3f5', resid: '#eceef1', wood: '#d3e8cc', grass: '#dcecd5',
      park: '#cfe7c6', water: '#aad3f2', waterLine: '#8fc2ea', sand: '#f5ecd2',
      bldg: '#e1e3e8', bldgTop: '#d2d5dc', bldgLine: '#cfd2d8',
      casing: '#c3c8d0', minor: '#ffffff', service: '#ffffff', tertiary: '#ffffff',
      secondary: '#ffffff', primary: '#fde293', trunk: '#fbd06b', motorway: '#f6b95a',
      rail: '#b9bec6', path: '#c9ced6',
      label: '#3c4043', labelHalo: '#ffffff', roadLabel: '#5f6368', waterLabel: '#3a77a8',
      place: '#202124', glow: 0
    }
  };
  var THEMES = [
    { id: 'night', name: 'Neon night', dark: true },
    { id: 'vice', name: 'Vice sunset', dark: true },
    { id: 'classic', name: 'Classic radar', dark: true },
    { id: 'day', name: 'Day map', dark: false },
    { id: 'west', name: 'Old West', dark: false },
    { id: 'waste', name: 'Wasteland', dark: true },
    { id: 'holiday', name: 'Holiday lights', dark: true },
    { id: 'street', name: 'Plain street', dark: false }
  ];
  // sky colors for the new looks (the first four keep their original sky)
  var SKY = {
    west: ['#f0c98a', '#e8b36a'], waste: ['#1c2210', '#6a7a20'],
    holiday: ['#07121f', '#2a4a6a'], street: ['#cfe6ff', '#f4f8ff']
  };
  // neon outline color for buildings in each look (added Dec 14)
  var BLDG_GLOW = { night: '#ff3df2', vice: '#2ff3e0', classic: '#c9d1da', day: '#9c9282', west: '#6b4a26',
    waste: '#b6ff3a', holiday: '#ffd166', street: '#b9bec6' };
  function isLight(theme) { var t = THEMES.filter(function (x) { return x.id === theme; })[0]; return t ? !t.dark : false; }

  function cls(list) { return ['match', ['get', 'class'], list, true, false]; }

  // width by zoom, scaled
  function w(base) {
    return ['interpolate', ['exponential', 1.5], ['zoom'],
      5, base * 0.25, 10, base * 0.8, 13, base * 1.6, 16, base * 5, 19, base * 16];
  }

  var ROADS = [
    // [id, classes, colorKey, baseWidth, minzoom]
    ['path', ['path', 'track'], 'path', 0.5, 14],
    ['service', ['service'], 'service', 0.8, 13],
    ['minor', ['minor'], 'minor', 1.1, 11],
    ['tertiary', ['tertiary'], 'tertiary', 1.5, 9],
    ['secondary', ['secondary'], 'secondary', 1.8, 8],
    ['primary', ['primary'], 'primary', 2.1, 6],
    ['trunk', ['trunk'], 'trunk', 2.4, 5],
    ['motorway', ['motorway'], 'motorway', 2.6, 4]
  ];

  function build(theme, threeD, sat) {
    var p = PALETTES[theme] || PALETTES.night;
    var layers = [];

    layers.push({ id: 'bg', type: 'background', paint: { 'background-color': p.bg } });
    if (sat) {
      layers.push({ id: 'sat', type: 'raster', source: 'sat',
        paint: { 'raster-saturation': -0.15, 'raster-brightness-max': isLight(theme) ? 1 : 0.85, 'raster-fade-duration': 150 } });
    }

    layers.push({ id: 'landuse-resid', type: 'fill', source: 'omt', 'source-layer': 'landuse',
      filter: cls(['residential', 'suburb', 'neighbourhood', 'commercial', 'retail', 'industrial']),
      paint: { 'fill-color': p.resid, 'fill-opacity': 0.7 } });
    layers.push({ id: 'landcover-wood', type: 'fill', source: 'omt', 'source-layer': 'landcover',
      filter: cls(['wood', 'forest']), paint: { 'fill-color': p.wood, 'fill-opacity': 0.8 } });
    layers.push({ id: 'landcover-grass', type: 'fill', source: 'omt', 'source-layer': 'landcover',
      filter: cls(['grass', 'farmland', 'wetland', 'scrub']), paint: { 'fill-color': p.grass, 'fill-opacity': 0.6 } });
    layers.push({ id: 'landcover-sand', type: 'fill', source: 'omt', 'source-layer': 'landcover',
      filter: cls(['sand', 'beach']), paint: { 'fill-color': p.sand, 'fill-opacity': 0.8 } });
    layers.push({ id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park',
      paint: { 'fill-color': p.park, 'fill-opacity': 0.75 } });

    layers.push({ id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water',
      paint: { 'fill-color': p.water } });
    layers.push({ id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway',
      paint: { 'line-color': p.waterLine, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 16, 3] } });

    layers.push({ id: 'aeroway', type: 'fill', source: 'omt', 'source-layer': 'aeroway', minzoom: 11,
      filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': p.service, 'fill-opacity': 0.6 } });

    // flat buildings (2D)
    layers.push({ id: 'buildings-flat', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13,
      layout: { visibility: threeD ? 'none' : 'visible' },
      paint: { 'fill-color': p.bldg, 'fill-outline-color': p.bldgLine } });

    // glowing building outlines, so buildings stand out on every look (added Dec 14)
    var bg = BLDG_GLOW[theme] || '#ff3df2';
    if (!isLight(theme)) {
      layers.push({ id: 'buildings-glow', type: 'line', source: 'omt', 'source-layer': 'building', minzoom: 14,
        paint: { 'line-color': bg, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 2, 18, 6], 'line-blur': 3,
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.15, 16, 0.4] } });
    }
    layers.push({ id: 'buildings-line', type: 'line', source: 'omt', 'source-layer': 'building', minzoom: 14,
      paint: { 'line-color': bg, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.6, 18, 1.8],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.45, 16, 0.95] } });

    // road casings, then roads
    ROADS.forEach(function (r) {
      layers.push({ id: 'road-case-' + r[0], type: 'line', source: 'omt', 'source-layer': 'transportation',
        minzoom: r[4], filter: ['all', cls(r[1]), ['!=', ['get', 'brunnel'], 'tunnel']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.casing, 'line-width': w(r[3] * 1.5), 'line-opacity': p.glow === 0 && isLight(theme) ? 0.9 : 0.8 } });
    });
    if (p.glow) {
      // neon glow under major roads (night only)
      layers.push({ id: 'road-glow', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 5,
        filter: cls(['motorway', 'trunk', 'primary']),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['match', ['get', 'class'], 'motorway', p.motorway, p.primary],
          'line-width': w(7), 'line-blur': w(4), 'line-opacity': p.glow
        } });
    }
    ROADS.forEach(function (r) {
      var paint = { 'line-color': p[r[2]], 'line-width': w(r[3]) };
      if (r[0] === 'path') paint['line-dasharray'] = [2, 1.5];
      layers.push({ id: 'road-' + r[0], type: 'line', source: 'omt', 'source-layer': 'transportation',
        minzoom: r[4], filter: ['all', cls(r[1]), ['!=', ['get', 'brunnel'], 'tunnel']],
        layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: paint });
    });
    layers.push({ id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 10,
      filter: cls(['rail', 'transit']),
      paint: { 'line-color': p.rail, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 2], 'line-dasharray': [3, 2] } });

    // 3D buildings
    layers.push({ id: 'buildings-3d', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 13,
      layout: { visibility: threeD ? 'visible' : 'none' },
      paint: {
        'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, p.bldg, 40, p.bldgTop],
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, ['coalesce', ['get', 'render_height'], 6]],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.92
      } });

    // businesses and places (OpenMapTiles poi layer); police come from the checked list instead
    var group = ['match', ['get', 'class'],
      ['restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'ice_cream', 'bakery'], '#ff9e3d',
      ['fuel'], '#ffd400',
      ['hospital', 'pharmacy', 'doctors', 'dentist', 'veterinary'], '#ff4d6d',
      ['lodging', 'campsite'], '#b78cff',
      ['school', 'college', 'library', 'kindergarten'], '#9be15d',
      ['bank', 'atm'], '#2bdc6a',
      ['town_hall', 'post', 'fire_station', 'courthouse', 'prison'], '#c0c7d0',
      ['place_of_worship', 'cemetery'], '#9aa4b1',
      ['attraction', 'museum', 'park', 'beach', 'marina', 'harbor', 'stadium', 'theatre', 'cinema', 'zoo'], '#2ff3e0',
      '#4fa3ff'];
    var poiFilter = ['all', ['!=', ['get', 'class'], 'police'], ['has', 'name']];
    layers.push({ id: 'poi-dot', type: 'circle', source: 'omt', 'source-layer': 'poi', minzoom: 14,
      filter: ['all', poiFilter, ['any', ['>=', ['zoom'], 16], ['<=', ['coalesce', ['get', 'rank'], 99], 20]]],
      paint: { 'circle-color': group, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 2.5, 17, 5],
        'circle-stroke-color': p.labelHalo, 'circle-stroke-width': 1.2, 'circle-pitch-alignment': 'viewport' } });
    layers.push({ id: 'poi-label', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 15,
      filter: ['all', poiFilter, ['any', ['>=', ['zoom'], 16.5], ['<=', ['coalesce', ['get', 'rank'], 99], 20]]],
      layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': FONT, 'text-size': 11.5,
        'text-anchor': 'left', 'text-offset': [0.8, 0], 'text-max-width': 9, 'text-optional': true, 'text-padding': 3 },
      paint: { 'text-color': isLight(theme) ? '#333' : group, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.4 } });

    // house numbers, only when zoomed right in (added Dec 13)
    layers.push({ id: 'housenumber', type: 'symbol', source: 'omt', 'source-layer': 'housenumber', minzoom: 17,
      layout: { 'text-field': ['get', 'housenumber'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 17, 10, 19, 13],
        'text-padding': 2, 'text-allow-overlap': false },
      paint: { 'text-color': p.roadLabel, 'text-opacity': 0.85, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.2 } });

    // labels
    layers.push({ id: 'water-name', type: 'symbol', source: 'omt', 'source-layer': 'water_name', minzoom: 9,
      layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Italic'],
        'text-size': 12 },
      paint: { 'text-color': p.waterLabel, 'text-halo-color': p.labelHalo, 'text-halo-width': 1 } });
    layers.push({ id: 'road-name', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
      layout: { 'text-field': ['coalesce', ['get', 'name'], ['get', 'ref']], 'text-font': FONT,
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 18, 14], 'symbol-placement': 'line',
        'text-max-angle': 30, 'text-padding': 4 },
      paint: { 'text-color': p.roadLabel, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.4 } });
    layers.push({ id: 'place-minor', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 11,
      filter: cls(['suburb', 'neighbourhood', 'hamlet', 'quarter']),
      layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': FONT_B,
        'text-size': 11, 'text-transform': 'uppercase', 'text-letter-spacing': 0.12 },
      paint: { 'text-color': p.label, 'text-opacity': 0.75, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.2 } });
    layers.push({ id: 'place-major', type: 'symbol', source: 'omt', 'source-layer': 'place',
      filter: cls(['city', 'town', 'village']),
      layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': FONT_B,
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 11, 12, 16, 15, 20], 'text-transform': 'uppercase',
        'text-letter-spacing': 0.1 },
      paint: { 'text-color': p.place, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.6 } });

    if (sat) {
      var hideIds = { 'landuse-resid': 1, 'landcover-wood': 1, 'landcover-grass': 1, 'landcover-sand': 1, park: 1, water: 1,
        aeroway: 1, 'buildings-flat': 1, 'buildings-3d': 1, 'buildings-glow': 1, 'buildings-line': 1 };
      layers.forEach(function (l) {
        if (hideIds[l.id]) { l.layout = l.layout || {}; l.layout.visibility = 'none'; }
        else if (l.type === 'line' && /^road-(case-)?(path|service|minor)$/.test(l.id)) { l.paint['line-opacity'] = 0.35; }
        else if (l.type === 'line' && /^road-/.test(l.id)) { l.paint['line-opacity'] = /case/.test(l.id) ? 0.5 : 0.75; }
      });
    }

    var dark = !isLight(theme);
    var sources = {
      omt: { type: 'vector', url: TILES,
        attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" target="_blank">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors</a>' }
    };
    if (sat) sources.sat = { type: 'raster', tiles: [SAT], tileSize: 256, maxzoom: 16,
      attribution: 'Imagery: <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank">USGS The National Map</a>' };
    var sky = SKY[theme];
    return {
      version: 8,
      sky: {
        'sky-color': sky ? sky[0] : dark ? (theme === 'vice' ? '#2a1450' : '#0a0f1a') : '#9fd3ff',
        'horizon-color': sky ? sky[1] : dark ? (theme === 'vice' ? '#ff7a59' : '#1d3550') : '#e8f4ff',
        'fog-color': p.bg, 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.7
      },
      light: { anchor: 'viewport', color: '#ffffff', intensity: dark ? 0.35 : 0.5, position: [1.2, 210, 35] },
      name: 'Deezi Street Radar ' + theme,
      glyphs: GLYPHS,
      sources: sources,
      layers: layers
    };
  }

  // small round map picture for the theme pickers (drawn from the theme's own colors)
  function preview(theme) {
    var p = PALETTES[theme] || PALETTES.night;
    var road = function (d, c, wdt) { return '<path d="' + d + '" stroke="' + p.casing + '" stroke-width="' + (wdt + 3) + '" fill="none" stroke-linecap="round"/>' +
      '<path d="' + d + '" stroke="' + c + '" stroke-width="' + wdt + '" fill="none" stroke-linecap="round"/>'; };
    return '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<rect width="100" height="100" fill="' + p.land + '"/>' +
      '<path d="M0 72 C 25 66 40 82 64 76 S 100 70 100 70 V100 H0z" fill="' + p.water + '"/>' +
      '<rect x="8" y="10" width="26" height="22" rx="3" fill="' + p.park + '"/>' +
      '<rect x="58" y="12" width="16" height="14" rx="2" fill="' + p.bldgTop + '"/><rect x="76" y="30" width="14" height="16" rx="2" fill="' + p.bldg + '"/>' +
      '<rect x="12" y="42" width="14" height="12" rx="2" fill="' + p.bldg + '"/>' +
      road('M-5 40 L105 52', p.minor, 3) + road('M44 -5 L52 105', p.secondary, 4) + road('M-5 18 C 30 26 70 4 105 14', p.primary, 5) +
      road('M80 -5 L66 105', p.motorway, 6) + '</svg>';
  }

  var api = { build: build, preview: preview, isLight: isLight, bldgGlow: function (t) { return BLDG_GLOW[t] || '#ff3df2'; }, palettes: PALETTES, themes: THEMES, TILES: TILES, GLYPHS: GLYPHS,
    FONTS: ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic'] };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RLMStyle = api;
})(this);
