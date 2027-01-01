'use client';
import { useEffect, useRef } from 'react';
import { useFlatMap, addMarker, drawRoute, boundsOf, lngLat, CAR } from './mapBase';

// points: [{lat, lon, kind?, id?}], drivers: [{lat, lon, name, plate, busy}]. fit = გასაღები: შეცვლისას ხედი ერგება.
export default function AdminMap({ config, drivers = [], points = [], path, fit, onPick, onDriver, onPoint }) {
  const { box, map, loaded, failed } = useFlatMap(config, { zoom: 11, buttons: true, onClick: onPick });
  const calls = useRef({}), fitted = useRef(null);
  calls.current = { onDriver, onPoint };
  useEffect(() => { if (map) drawRoute(map, path); }, [map, loaded, path]);
  useEffect(() => {
    if (!map) return;
    const clickable = (marker, run) => {
      marker.getElement().style.cursor = 'pointer';
      marker.getElement().addEventListener('click', (e) => { e.stopPropagation(); run(); });
      return marker;
    };
    const added = drivers.map((d) => {
      const m = addMarker(map, `driver${d.busy ? ' busy' : ''}`, d, { html: CAR });
      // სახელები textContent-ით ჩაისმება, რომ HTML-ად არ წაიკითხოს.
      m.getElement().append(Object.assign(document.createElement('span'), { textContent: `${d.name} · ${d.plate}${d.busy ? ' · დაკავებული' : ''}` }));
      return calls.current.onDriver ? clickable(m, () => calls.current.onDriver(d)) : m;
    });
    points.forEach((p, i) => {
      const m = addMarker(map, p.kind || (i ? 'to' : 'from'), p);
      added.push(p.id && calls.current.onPoint ? clickable(m, () => calls.current.onPoint(p)) : m);
    });
    return () => added.forEach((m) => m.remove());
  }, [map, drivers, points]);
  useEffect(() => {
    if (!map || !fit || fitted.current === fit) return;
    const all = [...points, ...drivers].map(lngLat).concat((path ?? []).map(([lat, lon]) => [lon, lat]));
    if (!all.length) return;
    fitted.current = fit;
    if (all.length > 1) map.fitBounds(boundsOf(all), { padding: 40, maxZoom: 15, duration: 0 });
    else map.jumpTo({ center: all[0], zoom: 14 });
  }, [map, fit, points, drivers, path]);
  return <div ref={box} className={`map ${failed ? 'map-failed' : ''}`} role="application" aria-label="რუკა">{failed ? 'რუკა ვერ ჩაიტვირთა' : null}</div>;
}
