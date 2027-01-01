'use client';
import { useEffect, useRef } from 'react';
import { useFlatMap, addMarker, drawRoute, boundsOf, lngLat, CAR } from './mapBase';

// მგზავრის რუკა: მთავარი, შეკვეთისა და გაზიარების გვერდები.
// plain: აპში მასშტაბის ღილაკები ზედმეტია, თითებით იზრდება.
export default function Map({ config, from, to, car, path, stops, cars, onPick, plain }) {
  const { box, map, loaded, failed } = useFlatMap(config, { buttons: !plain, onClick: onPick });
  const view = useRef(''), last = useRef(null), angle = useRef(0);

  useEffect(() => { if (map) drawRoute(map, path); }, [map, loaded, path]);

  useEffect(() => {
    if (!map) return;
    const added = [];
    if (from) added.push(addMarker(map, 'from', from));
    stops?.forEach((s) => added.push(addMarker(map, 'stop', s)));
    if (to) added.push(addMarker(map, 'to', to));
    cars?.forEach((c) => added.push(addMarker(map, 'free', c, { html: CAR })));
    if (car) {
      // მანქანა მოძრაობის მიმართულებით ბრუნდება.
      const p = last.current, dx = p ? (car.lon - p.lon) * 0.75 : 0, dy = p ? car.lat - p.lat : 0;
      if (Math.hypot(dx, dy) > 0.00005) angle.current = (Math.atan2(dx, dy) * 180) / Math.PI;
      if (!p || Math.hypot(dx, dy) > 0.00005) last.current = car;
      added.push(addMarker(map, 'car', car, { html: CAR, rotation: angle.current, rotationAlignment: 'map' }));
    }
    return () => added.forEach((m) => m.remove());
  }, [map, from, to, car, stops, cars]);

  // ხედს ვცვლით მხოლოდ მაშინ, როცა მარშრუტი იცვლება ან მანქანა გამოჩნდება (მის მოძრაობაზე არა).
  useEffect(() => {
    if (!map) return;
    const key = JSON.stringify([from?.lat, from?.lon, to?.lat, to?.lon, path?.length, !!car]);
    if (key === view.current) return;
    view.current = key;
    const points = path?.length ? path.map(([lat, lon]) => [lon, lat]) : [from, to].filter(Boolean).map(lngLat);
    if (car) points.push(lngLat(car));
    const wide = box.current.clientWidth > 900;
    if (points.length > 1) map.fitBounds(boundsOf(points), { padding: { top: 60, bottom: wide ? 40 : 70, left: wide ? 540 : 40, right: 60 }, maxZoom: 15, duration: 600 });
    else if (points.length === 1) map.jumpTo({ center: points[0], zoom: 14 });
  }, [map, from, to, car, path]);

  return <div ref={box} className={`map ${failed ? 'map-failed' : ''}`} role="application" aria-label="რუკა">{failed ? 'რუკა ვერ ჩაიტვირთა' : null}</div>;
}
