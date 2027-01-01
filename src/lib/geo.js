// რუკის ყველა სერვისი საკუთარია. გარე მისამართი მხოლოდ გარემოს ცვლადით ჩაირთვება (იხ. .env.example).
const PHOTON = () => process.env.PHOTON_URL;
const ENGINE = () => process.env.OSRM_URL || 'http://osrm:5000';

const cache = (globalThis.__dtGeo ??= new Map());
// აქ მხოლოდ პატარა პასუხები ინახება; სავსე მეხსიერებიდან ყველაზე ძველი ამოვარდება.
function remember(key, data, ms) {
  if (cache.size >= 2000) cache.delete(cache.keys().next().value);
  cache.set(key, { data, until: Date.now() + ms });
}
// keep: false — დიდი მარშრუტები (მძღოლის ყოველი ადგილიდან ახალია) მეხსიერებაში არ რჩება,
// თორემ რამდენიმე ასეული მოთხოვნა 1 GB სერვერს ავსებს.
async function getJson(url, { ms = 5000, keep = true } = {}) {
  const hit = cache.get(url);
  if (hit && hit.until > Date.now()) return hit.data;
  const res = await fetch(url, { cache: 'no-store', headers: { 'User-Agent': 'DashTaxi/0.1' }, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`geo ${res.status}`);
  const data = await res.json();
  if (keep) remember(url, data, 3600_000);
  return data;
}

const osrm = (path, options) => getJson(ENGINE() + path, options);

// რამდენიმე წერტილიდან ერთამდე გზით მანძილი, კმ. null = გზა ვერ მოიძებნა.
export async function roadKm(origins, to) {
  const coords = [...origins, to].map((p) => `${p.lon.toFixed(4)},${p.lat.toFixed(4)}`).join(';');
  const data = await osrm(`/table/v1/driving/${coords}?sources=${origins.map((_, i) => i).join(';')}&destinations=${origins.length}&annotations=distance`, { ms: 1500 });
  return data.distances.map(([m]) => (m == null ? null : m / 1000));
}

// უახლოესი სამანქანო გზა: ქუჩის სახელი და მანძილი მეტრებში.
export async function nearest({ lat, lon }) {
  const w = (await osrm(`/nearest/v1/driving/${lon.toFixed(5)},${lat.toFixed(5)}?number=1`)).waypoints[0];
  return { name: w.name || '', distance: w.distance };
}

const label = (p) => [...new Set([p.name, [p.street, p.housenumber].filter(Boolean).join(' '), p.city || p.county]
  .filter(Boolean))].join(', ');
const toPlace = (f) => ({ label: label(f.properties), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] });

export async function search(text) {
  if (!PHOTON()) return [];
  const url = `${PHOTON()}/api/?q=${encodeURIComponent(text)}&limit=6&lat=41.5953&lon=44.0914&bbox=39.9,41,46.8,43.7`;
  return (await getJson(url)).features.map(toPlace).filter((p) => p.label);
}
export async function reverse({ lat, lon }) {
  if (!PHOTON()) return '';
  const data = await getJson(`${PHOTON()}/reverse?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`);
  return data.features[0] ? toPlace(data.features[0]).label : '';
}

export function straightKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// მარშრუტი OSRM-დან რამდენიმე წერტილზე; თუ სერვისი არ პასუხობს, მიახლოებითი მანძილი.
export async function directions(...points) {
  const coords = points.map((p) => `${p.lon},${p.lat}`).join(';');
  // ერთი და იგივე მარშრუტი ნაჩვენებ და შეკვეთილ ფასში ერთნაირად უნდა დაითვალოს.
  const hit = cache.get(`route:${coords}`);
  if (hit && hit.until > Date.now()) return hit.data;
  let route;
  try {
    // ქვემოთ მხოლოდ შემოკლებული შედეგი ინახება, ამიტომ ნედლი პასუხი ორჯერ არ გროვდება.
    const data = await osrm(`/route/v1/driving/${coords}?overview=simplified&geometries=geojson`, { keep: false });
    const r = data.routes[0];
    route = { distanceM: Math.round(r.distance), durationS: Math.round(r.duration),
      path: r.geometry.coordinates.map(([lon, lat]) => [lat, lon]), estimated: false };
  } catch {
    const km = points.slice(1).reduce((sum, p, i) => sum + straightKm(points[i], p), 0) * 1.35;
    route = { distanceM: Math.round(km * 1000), durationS: Math.round((km / 25) * 3600),
      path: points.map((p) => [p.lat, p.lon]), estimated: true };
  }
  remember(`route:${coords}`, route, route.estimated ? 300_000 : 3600_000);
  return route;
}

// მგზავრობის დრო წამებში წერტილების გავლით. მძღოლი სულ მოძრაობს, ამიტომ პასუხს მეხსიერებაში არ ვინახავთ.
export async function travelSeconds(points) {
  const coords = points.map((p) => `${p.lon.toFixed(4)},${p.lat.toFixed(4)}`).join(';');
  try {
    return (await osrm(`/route/v1/driving/${coords}?overview=false`, { ms: 1500, keep: false })).routes[0].duration;
  } catch {
    const km = points.slice(1).reduce((sum, p, i) => sum + straightKm(points[i], p), 0) * 1.35;
    return (km / 25) * 3600;
  }
}

// მარშრუტი ნავიგაციისთვის: ზუსტი ხაზი და ყველა მანევრი, ალტერნატივებიანად. სერვისის გარეშე მხოლოდ მიმართულება რჩება.
export async function navigate(points) {
  const coords = points.map((p) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
  try {
    const alternatives = points.length === 2 ? '&alternatives=true' : '';
    const data = await osrm(`/route/v1/driving/${coords}?steps=true&overview=full&geometries=geojson${alternatives}`, { keep: false });
    return data.routes.map((r) => ({
      path: r.geometry.coordinates, distanceM: Math.round(r.distance), durationS: Math.round(r.duration), estimated: false,
      steps: r.legs.flatMap((leg, i) => leg.steps
        // შუალედურ გაჩერებაზე „მიხვედით/დაიწყეთ“ წყვილს ერთ ნიშნულად ვტოვებთ.
        .filter((s) => !(i > 0 && s.maneuver.type === 'depart'))
        .map((s) => ({
          distance: s.distance, duration: s.duration, name: s.name || s.ref || '',
          type: s.maneuver.type, modifier: s.maneuver.modifier, exit: s.maneuver.exit,
          stop: s.maneuver.type === 'arrive' && i < r.legs.length - 1,
          lanes: s.intersections?.[0]?.lanes?.map((l) => ({ valid: l.valid, turns: l.indications })),
        }))),
    }));
  } catch {
    const path = points.map((p) => [p.lon, p.lat]);
    const km = points.slice(1).reduce((sum, p, i) => sum + straightKm(points[i], p), 0);
    return [{ path, steps: [], distanceM: Math.round(km * 1000), durationS: Math.round((km / 30) * 3600), estimated: true }];
  }
}
