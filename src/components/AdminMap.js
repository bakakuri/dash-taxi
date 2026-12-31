'use client';
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const pin = (cls) => L.divIcon({ className: '', html: `<span class="pin ${cls}"></span>`, iconSize: [30, 30], iconAnchor: [15, 15] });
// სახელები textContent-ით ჩაისმება, რომ HTML-ად არ წაიკითხოს.
const label = (s) => Object.assign(document.createElement('span'), { textContent: s });

export default function AdminMap({ tiles, drivers = [], points = [], onPick }) {
  const box = useRef(null), map = useRef(null), layer = useRef(null), pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    const m = L.map(box.current).setView([41.5953, 44.0914], 12);
    m.on('click', (e) => pick.current?.({ lat: e.latlng.lat, lon: e.latlng.lng }));
    map.current = m;
    layer.current = L.layerGroup().addTo(m);
    return () => { m.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    if (!tiles) return;
    const t = L.tileLayer(tiles, { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map.current);
    return () => { t.remove(); };
  }, [tiles]);
  useEffect(() => {
    layer.current.clearLayers();
    drivers.forEach((d) => L.marker([d.lat, d.lon], { icon: pin(d.busy ? 'car busy' : 'car') })
      .bindTooltip(label(`${d.name} · ${d.plate}${d.busy ? ' · დაკავებული' : ''}`), { permanent: true, direction: 'top', offset: [0, -12] })
      .addTo(layer.current));
    points.forEach((p, i) => L.marker([p.lat, p.lon], { icon: pin(i ? 'to' : 'from') }).addTo(layer.current));
  }, [drivers, points]);
  return <div ref={box} className="map" role="application" aria-label="რუკა" />;
}
