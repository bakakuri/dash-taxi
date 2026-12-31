'use client';
import { useEffect, useRef } from 'react';
import { useFlatMap, addMarker, drawRoute, boundsOf, lngLat, CAR } from './mapBase';

// view: 'follow' მძღოლს მიჰყვება, 'overview' მთელ მარშრუტს აჩვენებს, 'free' მომხმარებელმა გადაწია.
export default function DriverMap({ config, me, from, to, stops, path, view, bottom, onDrag }) {
  const { box, map, loaded, failed } = useFlatMap(config, { zoom: 15, attribution: 'top-left', onDrag });
  const fitted = useRef(''), mode = useRef('');

  useEffect(() => { if (map) drawRoute(map, path); }, [map, loaded, path]);

  useEffect(() => {
    if (!map) return;
    const added = [];
    if (from) added.push(addMarker(map, 'from', from));
    stops?.forEach((s) => added.push(addMarker(map, 'stop', s)));
    if (to) added.push(addMarker(map, 'to', to));
    if (me) added.push(addMarker(map, 'me', me, { html: CAR, rotation: me.heading || 0, rotationAlignment: 'map' }));
    return () => added.forEach((m) => m.remove());
  }, [map, me, from, to, stops]);

  useEffect(() => {
    if (!map) return;
    const entered = mode.current !== view;
    mode.current = view;
    if (view === 'free') { fitted.current = ''; return; }
    const points = path?.length ? path.map(([lat, lon]) => [lon, lat]) : [from, to].filter(Boolean).map(lngLat);
    if (view === 'overview' && points.length) {
      const key = JSON.stringify([points[0], points.at(-1), points.length, bottom]);
      if (key === fitted.current) return;
      fitted.current = key;
      if (me) points.push(lngLat(me));
      map.fitBounds(boundsOf(points), { padding: { top: 90, bottom: bottom + 30, left: 50, right: 50 }, maxZoom: 15, duration: 500 });
    } else if (me || from) {
      const p = me || from;
      const key = JSON.stringify([view, p.lat, p.lon, bottom]);
      if (key === fitted.current) return;
      fitted.current = key;
      // ხელით შერჩეულ მასშტაბს არ ვცვლით. offset მანქანას ქვედა პანელს ზემოთ აჩენს.
      map.easeTo({ center: lngLat(p), zoom: entered ? 15 : map.getZoom(), offset: [0, -bottom / 2], duration: entered ? 0 : 500 });
    }
  }, [map, me, from, to, path, view, bottom]);

  return <div ref={box} className={`map ${failed ? 'map-failed' : ''}`} role="application" aria-label="რუკა">{failed ? 'რუკა ვერ ჩაიტვირთა' : null}</div>;
}
