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
    }
  };
  var THEMES = [
    { id: 'night', name: 'Neon night', dark: true },
    { id: 'vice', name: 'Vice sunset', dark: true },
    { id: 'classic', name: 'Classic radar', dark: true },
    { id: 'day', name: 'Day map', dark: false }
  ];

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
        paint: { 'raster-saturation': -0.15, 'raster-brightness-max': theme === 'day' ? 1 : 0.85, 'raster-fade-duration': 150 } });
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

    // road casings, then roads
    ROADS.forEach(function (r) {
      layers.push({ id: 'road-case-' + r[0], type: 'line', source: 'omt', 'source-layer': 'transportation',
        minzoom: r[4], filter: ['all', cls(r[1]), ['!=', ['get', 'brunnel'], 'tunnel']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.casing, 'line-width': w(r[3] * 1.5), 'line-opacity': p.glow === 0 && theme === 'day' ? 0.9 : 0.8 } });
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
      paint: { 'text-color': theme === 'day' ? '#333' : group, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.4 } });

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
        aeroway: 1, 'buildings-flat': 1, 'buildings-3d': 1 };
      layers.forEach(function (l) {
        if (hideIds[l.id]) { l.layout = l.layout || {}; l.layout.visibility = 'none'; }
        else if (l.type === 'line' && /^road-(case-)?(path|service|minor)$/.test(l.id)) { l.paint['line-opacity'] = 0.35; }
        else if (l.type === 'line' && /^road-/.test(l.id)) { l.paint['line-opacity'] = /case/.test(l.id) ? 0.5 : 0.75; }
      });
    }

    var dark = theme !== 'day';
    var sources = {
      omt: { type: 'vector', url: TILES,
        attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" target="_blank">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors</a>' }
    };
    if (sat) sources.sat = { type: 'raster', tiles: [SAT], tileSize: 256, maxzoom: 16,
      attribution: 'Imagery: <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank">USGS The National Map</a>' };
    return {
      version: 8,
      sky: {
        'sky-color': dark ? (theme === 'vice' ? '#2a1450' : '#0a0f1a') : '#9fd3ff',
        'horizon-color': dark ? (theme === 'vice' ? '#ff7a59' : '#1d3550') : '#e8f4ff',
        'fog-color': p.bg, 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.7
      },
      light: { anchor: 'viewport', color: '#ffffff', intensity: dark ? 0.35 : 0.5, position: [1.2, 210, 35] },
      name: 'Deezi Street Radar ' + theme,
      glyphs: GLYPHS,
      sources: sources,
      layers: layers
    };
  }

  var api = { build: build, palettes: PALETTES, themes: THEMES, TILES: TILES, GLYPHS: GLYPHS,
    FONTS: ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic'] };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RLMStyle = api;
})(this);
