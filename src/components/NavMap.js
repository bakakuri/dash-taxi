'use client';
import { useEffect, useRef, useState } from 'react';
import { Map as MapView, Marker, LngLatBounds, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { vectorStyle, rasterStyle, EMPTY } from '@/lib/mapStyle';

setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

const line = (coords) => (coords?.length > 1 ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } } : EMPTY);
const element = (className, html = '') => { const el = document.createElement('div'); el.className = className; el.innerHTML = html; return el; };
// ზემოდან დანახული ტაქსი.
const CAR = `<svg viewBox="0 0 40 70">
<rect x="1" y="23" width="6" height="4" rx="2" fill="#f2b705"/><rect x="33" y="23" width="6" height="4" rx="2" fill="#f2b705"/>
<rect x="5" y="3" width="30" height="64" rx="13" fill="#ffd023" stroke="#fff" stroke-width="2.5"/>
<rect x="10" y="6.5" width="6" height="3" rx="1.5" fill="#fffbe6"/><rect x="24" y="6.5" width="6" height="3" rx="1.5" fill="#fffbe6"/>
<path d="M9 23c5-5 17-5 22 0l-2.5 9h-17z" fill="#33415c"/>
<rect x="10.5" y="34" width="19" height="17" rx="5" fill="#ffe16a"/>
<rect x="13" y="39" width="14" height="7" rx="2.5" fill="#fff"/><path d="M16 42.5h8" stroke="#33415c" stroke-width="2" stroke-linecap="round"/>
<path d="M11.5 53h17l1.5 7c-5 3-15 3-20 0z" fill="#33415c"/>
<rect x="9" y="62" width="6" height="2.5" rx="1.2" fill="#e5484d"/><rect x="25" y="62" width="6" height="2.5" rx="1.2" fill="#e5484d"/>
</svg>`;
const many = (pieces) => ({ type: 'FeatureCollection', features: (pieces ?? []).filter((p) => p.coords.length > 1)
  .map((p) => ({ type: 'Feature', properties: { level: p.level }, geometry: { type: 'LineString', coordinates: p.coords } })) });

// car: {lon,lat,heading,speed}. follow: კამერა მანქანას უკან მიჰყვება.
export default function NavMap({ config, night, car, done, ahead, turn, pins, follow, onDrag, inset }) {
  const box = useRef(null), map = useRef(null), marker = useRef(null), frame = useRef(0), shown = useRef(null);
  const state = useRef({});
  state.current = { done, ahead, turn, follow, inset, onDrag, car };
  const [vector, setVector] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(config.vectorTiles, { signal: AbortSignal.timeout(6000) })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(() => live && setVector(true)).catch(() => live && setVector(false));
    return () => { live = false; };
  }, [config.vectorTiles]);

  const paint = () => {
    const m = map.current, s = state.current;
    if (!m?.getSource('route')) return;
    m.getSource('route').setData(many(s.ahead));
    m.getSource('done').setData(line(s.done));
    m.getSource('turn').setData(line(s.turn));
  };

  useEffect(() => {
    if (vector === null) return;
    const style = vector ? vectorStyle(config.vectorTiles, night) : rasterStyle(config.tiles, night);
    if (map.current) { map.current.setStyle(style, { diff: false }); return; }
    const at = state.current.car;
    const m = new MapView({ container: box.current, style, center: at ? [at.lon, at.lat] : [44.0914, 41.5953], zoom: 16,
      pitch: 55, maxPitch: 65, attributionControl: false });
    for (const type of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart']) {
      m.on(type, (e) => { if (e.originalEvent) state.current.onDrag?.(); });
    }
    m.on('style.load', paint);
    m.on('load', () => setReady(true));
    map.current = m;
    marker.current = new Marker({ element: element('nav-car', CAR), rotationAlignment: 'map', pitchAlignment: 'map' });
  }, [vector, night]);

  useEffect(() => () => { cancelAnimationFrame(frame.current); map.current?.remove(); map.current = null; }, []);

  useEffect(paint, [done, ahead, turn]);

  useEffect(() => {
    if (!map.current) return;
    const added = pins.map((p) => new Marker({ element: element(`nav-pin ${p.kind}`), anchor: 'bottom' }).setLngLat([p.lon, p.lat]).addTo(map.current));
    return () => added.forEach((a) => a.remove());
  }, [JSON.stringify(pins), ready]);

  // კამერა და მანქანა ერთად, რბილად გადაადგილდება წინა წერტილიდან ახალზე.
  useEffect(() => {
    const m = map.current;
    if (!m || !car) return;
    const from = shown.current ?? car, started = performance.now();
    const turnBy = ((car.heading - from.heading + 540) % 360) - 180;
    const zoom = car.speed > 70 ? 15.2 : car.speed > 40 ? 16 : 17;
    const view = { zoom: m.getZoom(), pitch: m.getPitch() };
    cancelAnimationFrame(frame.current);
    const step = (now) => {
      const t = Math.min(1, (now - started) / 900);
      const p = { lon: from.lon + (car.lon - from.lon) * t, lat: from.lat + (car.lat - from.lat) * t, heading: from.heading + turnBy * t, speed: car.speed };
      shown.current = p;
      marker.current.setLngLat([p.lon, p.lat]).setRotation(p.heading).addTo(m);
      if (state.current.follow === true) {
        const h = box.current.clientHeight;
        m.jumpTo({ center: [p.lon, p.lat], bearing: p.heading, zoom: view.zoom + (zoom - view.zoom) * t, pitch: view.pitch + (55 - view.pitch) * t,
          padding: { top: Math.round(h * 0.4), bottom: state.current.inset, left: 0, right: 0 } });
      }
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [car?.lon, car?.lat, car?.heading, follow, ready, vector]);

  // „მთელი მარშრუტი“: კამერა ზემოდან.
  useEffect(() => {
    const m = map.current;
    const points = ahead?.flatMap((p) => p.coords) ?? [];
    if (m && follow === 'overview' && points.length > 1) {
      const bounds = points.reduce((b, p) => b.extend(p), new LngLatBounds(points[0], points[0]));
      m.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); // მიყოლის რეჟიმის დაშორება fitBounds-ს არ უნდა დაემატოს
      m.fitBounds(bounds, { pitch: 0, bearing: 0, padding: { top: 190, bottom: inset + 30, left: 50, right: 70 }, maxZoom: 16 });
    }
  }, [follow === 'overview', !!ahead, ready]);

  return <div ref={box} className="nav-map" role="application" aria-label="ნავიგაციის რუკა" />;
}
