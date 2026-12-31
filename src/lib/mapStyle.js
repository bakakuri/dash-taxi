// Dash-ის საკუთარი რუკის სტილი (OpenMapTiles სქემაზე). წარწერები ტელეფონის შრიფტით იხატება, ამიტომ ქართული ყოველთვის ჩანს.
const THEMES = {
  day: { land: '#f8f7f3', water: '#c3e2fc', green: '#e0f2d5', forest: '#d5ecca', sand: '#f7f0d8', urban: '#f5f3ee', building: '#e9e6df',
    road: '#ffffff', casing: '#e3e0d8', main: '#fff3c6', mainCasing: '#eeda9a', highway: '#ffe5a3', highwayCasing: '#e8c265',
    path: '#d3cdc0', rail: '#d6d2ca', text: '#575963', soft: '#918d85', halo: '#ffffff', border: '#c6bcd9', poi: '#9580e6' },
  night: { land: '#1f2430', water: '#1b3a5c', green: '#223432', forest: '#20302f', sand: '#2f3036', urban: '#232936', building: '#323a4c',
    road: '#434b60', casing: '#1a1e29', main: '#5a6384', mainCasing: '#1a1e29', highway: '#8d7438', highwayCasing: '#1a1e29',
    path: '#4b5264', rail: '#434a5a', text: '#dfe3ee', soft: '#949cb0', halo: '#1f2430', border: '#72679a', poi: '#b29dff' },
};
const NAME = ['coalesce', ['get', 'name:ka'], ['get', 'name']];
const FONT = ['Noto Sans Georgian', 'sans-serif'], BOLD = ['Noto Sans Georgian Bold', 'sans-serif'];
export const EMPTY = { type: 'FeatureCollection', features: [] };

const zoomed = (...stops) => ['interpolate', ['exponential', 1.6], ['zoom'], ...stops];
const classes = (...list) => ['match', ['get', 'class'], list, true, false];
const round = { 'line-cap': 'round', 'line-join': 'round' };

// მარშრუტის ფენები ორივე სტილში ერთია. level: 1 ნელი, 2 საცობი.
const jam = (free, slow, stuck) => ['match', ['get', 'level'], 2, stuck, 1, slow, free];
const ROUTE = [
  { id: 'done', type: 'line', source: 'done', layout: round, paint: { 'line-color': '#b7c3da', 'line-width': zoomed(10, 3, 18, 11) } },
  { id: 'route-casing', type: 'line', source: 'route', layout: round, paint: { 'line-color': jam('#2257c9', '#c77400', '#b3261e'), 'line-width': zoomed(10, 6, 18, 18) } },
  { id: 'route', type: 'line', source: 'route', layout: round, paint: { 'line-color': jam('#4a8cff', '#ffa928', '#f4514b'), 'line-width': zoomed(10, 4, 18, 13) } },
  { id: 'turn', type: 'line', source: 'turn', layout: round, paint: { 'line-color': '#ffd60a', 'line-width': zoomed(10, 3, 18, 10) } },
];
const geo = () => ({ type: 'geojson', data: EMPTY });
const routeSources = () => ({ route: geo(), done: geo(), turn: geo() });

export function vectorStyle(url, night) {
  const c = night ? THEMES.night : THEMES.day;
  const fill = (id, layer, color, filter, extra = {}) => ({ id, type: 'fill', source: 'omt', 'source-layer': layer,
    ...(filter && { filter }), paint: { 'fill-color': color, ...extra } });
  const road = (id, filter, color, width, extra = {}, minzoom = 5) => ({ id, type: 'line', source: 'omt', 'source-layer': 'transportation',
    filter, minzoom, layout: round, paint: { 'line-color': color, 'line-width': width, ...extra } });
  const label = (id, layer, size, color, extra = {}) => ({ id, type: 'symbol', source: 'omt', 'source-layer': layer, ...extra,
    layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': size, ...extra.layout },
    paint: { 'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': 1.6 } });

  const minor = classes('minor', 'service'), mid = classes('secondary', 'tertiary'), major = classes('trunk', 'primary'), top = classes('motorway');
  const w = { minor: zoomed(12, 0.8, 15, 4, 19, 26), mid: zoomed(9, 1, 15, 7, 19, 34), major: zoomed(7, 1.2, 15, 9, 19, 40) };
  const casing = (w2) => w2.map((v, i) => (i > 2 && i % 2 === 0 ? v * 1.28 + 1 : v));

  return {
    version: 8,
    sources: { omt: { type: 'vector', url }, ...routeSources() },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': c.land } },
      fill('urban', 'landuse', c.urban, classes('residential', 'commercial', 'industrial', 'retail')),
      fill('grass', 'landcover', c.green, classes('grass', 'farmland', 'wetland')),
      fill('wood', 'landcover', c.forest, classes('wood')),
      fill('sand', 'landcover', c.sand, classes('sand', 'rock')),
      fill('park', 'park', c.green, null, { 'fill-opacity': 0.6 }),
      fill('water', 'water', c.water),
      { id: 'river', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': c.water, 'line-width': zoomed(8, 0.6, 16, 6) } },
      { id: 'border', type: 'line', source: 'omt', 'source-layer': 'boundary', filter: ['<=', ['get', 'admin_level'], 4],
        paint: { 'line-color': c.border, 'line-width': ['match', ['get', 'admin_level'], 2, 2.2, 0.8], 'line-dasharray': [3, 2] } },
      road('minor-casing', minor, c.casing, casing(w.minor), {}, 13),
      road('mid-casing', mid, c.casing, casing(w.mid), {}, 10),
      road('major-casing', major, c.mainCasing, casing(w.major), {}, 8),
      road('top-casing', top, c.highwayCasing, casing(w.major), {}, 6),
      road('path', classes('path', 'track'), c.path, zoomed(13, 0.6, 18, 3), { 'line-dasharray': [2, 1.5] }, 13),
      road('rail', classes('rail'), c.rail, zoomed(10, 0.6, 18, 3), { 'line-dasharray': [4, 2] }, 10),
      road('minor', minor, c.road, w.minor, {}, 12),
      road('mid', mid, c.road, w.mid, {}, 9),
      road('major', major, c.main, w.major, {}, 6),
      road('top', top, c.highway, w.major, {}, 4),
      { id: 'building', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 14.5,
        paint: { 'fill-extrusion-color': c.building, 'fill-extrusion-opacity': 0.55,
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15.5, ['coalesce', ['get', 'render_height'], 4]],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0] } },
      ...ROUTE,
      { id: 'oneway', type: 'symbol', source: 'omt', 'source-layer': 'transportation', minzoom: 16, filter: ['==', ['get', 'oneway'], 1],
        layout: { 'symbol-placement': 'line', 'symbol-spacing': 90, 'text-field': '→', 'text-font': FONT, 'text-size': 15, 'text-keep-upright': false },
        paint: { 'text-color': c.soft } },
      label('house', 'housenumber', 10, c.soft, { minzoom: 17.6, layout: { 'text-field': ['get', 'housenumber'] } }),
      label('road-name', 'transportation_name', zoomed(13, 11, 18, 16), c.text, { minzoom: 12,
        layout: { 'symbol-placement': 'line', 'text-font': BOLD, 'text-rotation-alignment': 'map', 'text-pitch-alignment': 'viewport' } }),
      { id: 'poi-dot', type: 'circle', source: 'omt', 'source-layer': 'poi', minzoom: 16.8, filter: ['<=', ['get', 'rank'], 8],
        paint: { 'circle-radius': 3, 'circle-color': c.poi, 'circle-stroke-width': 1.5, 'circle-stroke-color': c.halo } },
      label('poi', 'poi', 11, c.soft, { minzoom: 16.8, filter: ['<=', ['get', 'rank'], 8], layout: { 'text-anchor': 'top', 'text-offset': [0, 0.6], 'text-max-width': 8 } }),
      label('peak', 'mountain_peak', 11, c.soft, { minzoom: 11 }),
      label('village', 'place', zoomed(9, 11, 15, 17), c.text, { minzoom: 9, filter: classes('village', 'hamlet', 'suburb', 'neighbourhood') }),
      label('town', 'place', zoomed(6, 12, 14, 22), c.text, { filter: classes('city', 'town'), layout: { 'text-font': BOLD } }),
    ],
  };
}

// სარეზერვო: თუ ვექტორული რუკა მიუწვდომელია, ჩვეულებრივი ფილები.
export function rasterStyle(tiles, night) {
  return {
    version: 8,
    sources: { raster: { type: 'raster', tiles: [tiles], tileSize: 256, maxzoom: 19, attribution: '© OpenStreetMap' }, ...routeSources() },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': night ? '#171a21' : '#eae6dd' } },
      { id: 'raster', type: 'raster', source: 'raster', paint: night ? { 'raster-brightness-max': 0.45, 'raster-saturation': -0.4 } : {} },
      ...ROUTE,
    ],
  };
}
