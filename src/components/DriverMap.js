'use client';
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const pin = (cls) => L.divIcon({ className: '', html: `<span class="pin ${cls}"></span>`, iconSize: [30, 30], iconAnchor: [15, 15] });
const arrow = (deg) => L.divIcon({
  className: '', iconSize: [52, 52], iconAnchor: [26, 26],
  html: `<span class="me"><svg viewBox="0 0 24 24" style="transform:rotate(${deg}deg)"><path d="M12 3l7 17-7-4-7 4z"/></svg></span>`,
});

// view: 'follow' მძღოლს მიჰყვება, 'overview' მთელ მარშრუტს აჩვენებს, 'free' მომხმარებელმა გადაწია.
export default function DriverMap({ tiles, me, from, to, stops, path, view, bottom, onDrag }) {
  const box = useRef(null), map = useRef(null), layer = useRef(null), drag = useRef(onDrag), fitted = useRef(''), mode = useRef('');
  drag.current = onDrag;

  useEffect(() => {
    const m = L.map(box.current, { zoomControl: false, attributionControl: false }).setView([41.5953, 44.0914], 15);
    L.control.attribution({ position: 'topleft', prefix: false }).addTo(m);
    m.on('dragstart', () => drag.current?.());
    map.current = m;
    layer.current = L.layerGroup().addTo(m);
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; fitted.current = ''; };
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
    if (path?.length) {
      L.polyline(path, { color: '#fff', weight: 11 }).addTo(layer.current);
      L.polyline(path, { color: '#1d6fe0', weight: 7, className: 'route' }).addTo(layer.current);
    }
    if (from) L.marker([from.lat, from.lon], { icon: pin('from'), keyboard: false }).addTo(layer.current);
    if (to) L.marker([to.lat, to.lon], { icon: pin('to'), keyboard: false }).addTo(layer.current);
    stops?.forEach((s) => L.marker([s.lat, s.lon], { icon: pin('stop'), keyboard: false }).addTo(layer.current));
    if (me) L.marker([me.lat, me.lon], { icon: arrow(me.heading || 0), keyboard: false, zIndexOffset: 1000 }).addTo(layer.current);
  }, [me, from, to, stops, path]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const entered = mode.current !== view;
    mode.current = view;
    if (view === 'free') { fitted.current = ''; return; }
    const pts = path?.length ? [...path] : [from, to].filter(Boolean).map((p) => [p.lat, p.lon]);
    if (view === 'overview' && pts.length) {
      const key = JSON.stringify([pts[0], pts.at(-1), pts.length, bottom]);
      if (key === fitted.current) return;
      fitted.current = key;
      if (me) pts.push([me.lat, me.lon]);
      m.fitBounds(pts, { paddingTopLeft: [50, 90], paddingBottomRight: [50, bottom + 30], maxZoom: 16 });
    } else if (me || from) {
      const p = me || from;
      const key = JSON.stringify([view, p.lat, p.lon, bottom]);
      if (key === fitted.current) return;
      fitted.current = key;
      // ხელით შერჩეულ მასშტაბს არ ვცვლით, სანამ მიყოლის რეჟიმი გრძელდება.
      const z = entered ? 16 : m.getZoom();
      // ცენტრს ვწევთ ისე, რომ მანქანა ქვედა პანელს ზემოთ ჩანდეს.
      m.setView(m.unproject(m.project([p.lat, p.lon], z).add([0, bottom / 2]), z), z);
    }
  }, [me, from, to, path, view, bottom]);

  return <div ref={box} className="map" role="application" aria-label="რუკა" />;
}
