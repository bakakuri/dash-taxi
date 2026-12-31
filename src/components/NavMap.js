'use client';
import { useEffect, useRef, useState } from 'react';
import { Map as MapView, Marker, LngLatBounds } from 'maplibre-gl';
import { useMapStyle, element, CAR } from './mapBase';
import { EMPTY } from '@/lib/mapStyle';

const line = (coords) => (coords?.length > 1 ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } } : EMPTY);
const many = (pieces) => ({ type: 'FeatureCollection', features: (pieces ?? []).filter((p) => p.coords.length > 1)
  .map((p) => ({ type: 'Feature', properties: { level: p.level }, geometry: { type: 'LineString', coordinates: p.coords } })) });

// car: {lon,lat,heading,speed}. follow: კამერა მანქანას უკან მიჰყვება.
export default function NavMap({ config, night, car, done, ahead, turn, pins, follow, onDrag, inset }) {
  const box = useRef(null), map = useRef(null), marker = useRef(null), frame = useRef(0), shown = useRef(null);
  const state = useRef({});
  state.current = { done, ahead, turn, follow, inset, onDrag, car };
  const style = useMapStyle(config, night);
  const [ready, setReady] = useState(false);

  const paint = () => {
    const m = map.current, s = state.current;
    if (!m?.getSource('route')) return;
    m.getSource('route').setData(many(s.ahead));
    m.getSource('done').setData(line(s.done));
    m.getSource('turn').setData(line(s.turn));
  };

  useEffect(() => {
    if (!style) return;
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
  }, [style]);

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
  }, [car?.lon, car?.lat, car?.heading, follow, ready, style]);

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
