'use client';
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const icon = (cls) => L.divIcon({ className: '', html: `<span class="pin ${cls}"></span>`, iconSize: [30, 30], iconAnchor: [15, 15] });

export default function Map({ tiles, from, to, car, path, stops, cars, onPick }) {
  const box = useRef(null), map = useRef(null), layer = useRef(null), pick = useRef(onPick), view = useRef('');
  pick.current = onPick;

  useEffect(() => {
    const m = L.map(box.current, { zoomControl: false }).setView([41.5953, 44.0914], 14); // წალკა
    L.control.zoom({ position: 'topright' }).addTo(m);
    m.on('click', (e) => pick.current?.({ lat: e.latlng.lat, lon: e.latlng.lng }));
    map.current = m;
    layer.current = L.layerGroup().addTo(m);
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; view.current = ''; };
  }, []);

  useEffect(() => {
    if (!tiles || !map.current) return;
    const t = L.tileLayer(tiles, { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map.current);
    return () => { t.remove(); };
  }, [tiles]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layer.current.clearLayers();
    if (path?.length) L.polyline(path, { color: '#17171a', weight: 6, className: 'route' }).addTo(layer.current);
    if (from) L.marker([from.lat, from.lon], { icon: icon('from'), keyboard: false }).addTo(layer.current);
    if (to) L.marker([to.lat, to.lon], { icon: icon('to'), keyboard: false }).addTo(layer.current);
    stops?.forEach((s) => L.marker([s.lat, s.lon], { icon: icon('stop'), keyboard: false }).addTo(layer.current));
    cars?.forEach((c) => L.marker([c.lat, c.lon], { icon: icon('free'), keyboard: false, interactive: false }).addTo(layer.current));
    if (car) L.marker([car.lat, car.lon], { icon: icon('car'), keyboard: false }).addTo(layer.current);
    // ხედს ვცვლით მხოლოდ მაშინ, როცა მარშრუტი იცვლება (მანქანის მოძრაობაზე არა).
    const key = JSON.stringify([from?.lat, from?.lon, to?.lat, to?.lon, path?.length, !from && !to && !!car]);
    if (key === view.current) return;
    view.current = key;
    const pts = path?.length ? path : (from || to ? [from, to] : [car]).filter(Boolean).map((p) => [p.lat, p.lon]);
    const wide = box.current.clientWidth > 900;
    if (pts.length > 1) m.fitBounds(pts, { paddingTopLeft: [wide ? 540 : 40, 40], paddingBottomRight: [60, 40] });
    else if (pts.length === 1) m.setView(pts[0], 15);
  }, [from, to, car, path, stops, cars]);

  return <div ref={box} className="map" role="application" aria-label="რუკა" />;
}
