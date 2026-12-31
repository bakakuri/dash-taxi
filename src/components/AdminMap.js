'use client';
import { useEffect } from 'react';
import { useFlatMap, addMarker, CAR } from './mapBase';

export default function AdminMap({ config, drivers = [], points = [], onPick }) {
  const { box, map, failed } = useFlatMap(config, { zoom: 11, buttons: true, onClick: onPick });
  useEffect(() => {
    if (!map) return;
    const added = drivers.map((d) => {
      const m = addMarker(map, `driver${d.busy ? ' busy' : ''}`, d, { html: CAR });
      // სახელები textContent-ით ჩაისმება, რომ HTML-ად არ წაიკითხოს.
      m.getElement().append(Object.assign(document.createElement('span'), { textContent: `${d.name} · ${d.plate}${d.busy ? ' · დაკავებული' : ''}` }));
      return m;
    });
    points.forEach((p, i) => added.push(addMarker(map, i ? 'to' : 'from', p)));
    return () => added.forEach((m) => m.remove());
  }, [map, drivers, points]);
  return <div ref={box} className={`map ${failed ? 'map-failed' : ''}`} role="application" aria-label="რუკა">{failed ? 'რუკა ვერ ჩაიტვირთა' : null}</div>;
}
