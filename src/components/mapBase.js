'use client';
// ყველა რუკის საერთო ნაწილი: სტილი, ტაქსის ნიშანი და ბრტყელი რუკის საფუძველი.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Map as MapView, Marker, LngLatBounds, AttributionControl, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './map.css';
import { vectorStyle, rasterStyle, EMPTY } from '@/lib/mapStyle';

setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

export const element = (className, html = '') => { const el = document.createElement('div'); el.className = className; el.innerHTML = html; return el; };
// ზემოდან დანახული ტაქსი.
export const CAR = `<svg viewBox="0 0 40 70">
<rect x="1" y="23" width="6" height="4" rx="2" fill="#f2b705"/><rect x="33" y="23" width="6" height="4" rx="2" fill="#f2b705"/>
<rect x="5" y="3" width="30" height="64" rx="13" fill="#ffd023" stroke="#fff" stroke-width="2.5"/>
<rect x="10" y="6.5" width="6" height="3" rx="1.5" fill="#fffbe6"/><rect x="24" y="6.5" width="6" height="3" rx="1.5" fill="#fffbe6"/>
<path d="M9 23c5-5 17-5 22 0l-2.5 9h-17z" fill="#33415c"/>
<rect x="10.5" y="34" width="19" height="17" rx="5" fill="#ffe16a"/>
<rect x="13" y="39" width="14" height="7" rx="2.5" fill="#fff"/><path d="M16 42.5h8" stroke="#33415c" stroke-width="2" stroke-linecap="round"/>
<path d="M11.5 53h17l1.5 7c-5 3-15 3-20 0z" fill="#33415c"/>
<rect x="9" y="62" width="6" height="2.5" rx="1.2" fill="#e5484d"/><rect x="25" y="62" width="6" height="2.5" rx="1.2" fill="#e5484d"/>
</svg>`;

// ვექტორული რუკა; თუ მისი სერვისი მიუწვდომელია, ჩვეულებრივი ფილები.
const checks = new globalThis.Map();
function reachable(url) {
  if (!checks.has(url)) {
    checks.set(url, fetch(url, { signal: AbortSignal.timeout(6000) })
      .then((r) => (r.ok ? r.json() : Promise.reject())).then(() => true)
      .catch(() => { checks.delete(url); return false; }));
  }
  return checks.get(url);
}
export function useMapStyle(config, night = false) {
  const [vector, setVector] = useState(null);
  useEffect(() => {
    if (!config) return;
    let live = true;
    reachable(config.vectorTiles).then((v) => live && setVector(v));
    return () => { live = false; };
  }, [config?.vectorTiles]);
  // საკუთარ ფილებზე სარეზერვო გარე რუკა არ არის (config.tiles ცარიელია).
  return useMemo(() => (vector === null || !config ? null : vector || !config.tiles
    ? vectorStyle(new URL(config.vectorTiles, location.href).href, night) : rasterStyle(config.tiles, night)),
    [vector, night, config?.vectorTiles, config?.tiles]);
}

// ბრტყელი, ჩრდილოეთით მიმართული რუკა (მგზავრის, მძღოლის მთავარი და ადმინის ეკრანები).
export function useFlatMap(config, { zoom = 13, attribution = 'bottom-right', buttons = false, onClick, onDrag } = {}) {
  const box = useRef(null), instance = useRef(null), handlers = useRef({});
  handlers.current = { onClick, onDrag };
  const style = useMapStyle(config);
  const [map, setMap] = useState(null);
  const [loaded, setLoaded] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!style || instance.current) return;
    let m;
    try {
      m = new MapView({ container: box.current, style, center: [44.0914, 41.5953], zoom, attributionControl: false,
        dragRotate: false, pitchWithRotate: false, touchPitch: false });
    } catch { setFailed(true); return; } // ძველ ტელეფონზე WebGL-ის გარეშე გვერდი მაინც მუშაობს
    m.touchZoomRotate.disableRotation();
    m.addControl(new AttributionControl({ compact: true }), attribution);
    if (buttons) m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    m.on('click', (e) => handlers.current.onClick?.({ lat: e.lngLat.lat, lon: e.lngLat.lng }));
    m.on('dragstart', (e) => { if (e.originalEvent) handlers.current.onDrag?.(); });
    m.on('style.load', () => setLoaded((n) => n + 1));
    // ვიწრო ეკრანზე წყაროს წარწერა ⓘ ღილაკში იკეცება, რომ რუკას არ ფარავდეს.
    m.once('load', () => {
      if (box.current.clientWidth > 640) return;
      const credit = box.current.querySelector('.maplibregl-ctrl-attrib');
      credit?.classList.remove('maplibregl-compact-show');
      credit?.removeAttribute('open');
    });
    instance.current = m;
    setMap(m);
  }, [style]);
  useEffect(() => () => { instance.current?.remove(); instance.current = null; }, []);

  return { box, map, loaded, failed };
}

export const lngLat = (p) => [p.lon, p.lat];
export const boundsOf = (points) => points.reduce((b, p) => b.extend(p), new LngLatBounds(points[0], points[0]));
export const addMarker = (map, kind, p, { html = '', ...options } = {}) =>
  new Marker({ element: element(`mk mk-${kind}`, html), anchor: kind === 'to' || kind === 'stop' ? 'bottom' : 'center', ...options })
    .setLngLat(lngLat(p)).addTo(map);

// path: [[lat,lon], ...] როგორც /api/quote აბრუნებს.
export function drawRoute(map, path) {
  map.getSource('route')?.setData(path?.length > 1
    ? { type: 'Feature', properties: { level: 0 }, geometry: { type: 'LineString', coordinates: path.map(([lat, lon]) => [lon, lat]) } }
    : EMPTY);
}
