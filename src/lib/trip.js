import { q } from './db.js';
import { directions, straightKm, travelSeconds } from './geo.js';
import { fare } from './pricing.js';
import { getSettings } from './settings.js';
import { point, text } from './validate.js';
import { fail } from './http.js';
import { surgeAt } from './surge.js';
import { staffed } from './staffed.js';

export const KINDS = ['taxi', 'airport', 'intercity', 'delivery', 'hourly'];
const PLACE_RADIUS = { village: 1.5, airport: 1.5, city: 4 };

// ფიქსირებული ფასი მოქმედებს ცენტრსა და სიაში მყოფ სოფელს/ქალაქს/აეროპორტს შორის, ორივე მიმართულებით.
async function fixedPrices(from, to) {
  const s = await getSettings();
  if (s.fixed_on === '0') return {};
  const center = { lat: Number(s.center_lat), lon: Number(s.center_lon) }, radius = Number(s.center_radius_km);
  const places = await q(`SELECT kind,lat,lon,prices FROM places WHERE kind <> 'landmark' AND prices <> '{}'`);
  for (const [home, away] of [[from, to], [to, from]]) {
    if (straightKm(home, center) > radius) continue;
    const near = places.map((p) => ({ ...p, km: straightKm(p, away) }))
      .filter((p) => p.km <= PLACE_RADIUS[p.kind]).sort((a, b) => a.km - b.km)[0];
    if (near) return near.prices;
  }
  return {};
}

export async function findPromo(code) {
  const c = String(code ?? '').trim().toUpperCase();
  if (!c) return null;
  const [p] = await q(`SELECT * FROM promos WHERE code=$1 AND active AND (max_uses=0 OR used<max_uses)
    AND (expires_on IS NULL OR expires_on >= (now() AT TIME ZONE 'Asia/Tbilisi')::date)`, [c]);
  return p ?? null;
}
export const discountFor = (promo, full) =>
  !promo ? 0 : Math.min(full, Math.round((full * promo.percent) / 1000) * 10 + promo.amount);

// შეკვეთის მარშრუტი რუკისთვის; როცა მარშრუტის სერვისი არ პასუხობს, სწორ ხაზს არ ვხატავთ.
export async function tripPath(o) {
  if (o.kind === 'hourly' || o.to_lat == null) return [];
  const r = await directions({ lat: o.from_lat, lon: o.from_lon }, ...(o.stops ?? []), { lat: o.to_lat, lon: o.to_lon });
  return r.estimated ? [] : r.path;
}

// რამდენ წუთში მოვა მძღოლი. რიგში მყოფ შეკვეთაზე ჯერ მიმდინარე მგზავრობა უნდა დასრულდეს.
export async function arrivalMin(o) {
  const points = [{ lat: o.driver_lat, lon: o.driver_lon }];
  if (o.queued) {
    const [current] = await q(`SELECT kind, status, stops, from_lat, from_lon, to_lat, to_lon FROM orders
      WHERE driver_id=$1 AND status IN ('assigned','arrived','ongoing') AND NOT queued`, [o.driver_id]);
    if (current?.kind === 'hourly') return null; // საათობრივი როდის დასრულდება, უცნობია.
    if (current) {
      if (current.status !== 'ongoing') points.push({ lat: current.from_lat, lon: current.from_lon }, ...current.stops);
      points.push({ lat: current.to_lat, lon: current.to_lon });
    }
  }
  points.push({ lat: o.from_lat, lon: o.from_lon });
  return Math.max(1, Math.round((await travelSeconds(points)) / 60));
}

export async function quote(body) {
  const kind = KINDS.includes(body.kind) ? body.kind : 'taxi';
  const from = point(body.from, 'საიდან');
  const tariffRows = await staffed(await q('SELECT * FROM tariffs WHERE active ORDER BY sort'));
  let route, stops = [], to = from, fixed = {}, hours = 0;

  if (kind === 'hourly') {
    hours = Number(body.hours);
    if (!Number.isInteger(hours) || hours < 1 || hours > 12) fail(400, 'საათები 1-დან 12-მდე');
    route = { distanceM: 0, durationS: hours * 3600, path: [], estimated: false };
  } else {
    to = point(body.to, 'სად');
    const list = Array.isArray(body.stops) ? body.stops.filter(Boolean) : [];
    if (list.length > 3) fail(400, 'მაქსიმუმ 3 გაჩერება');
    stops = list.map((p) => ({ ...point(p, 'გაჩერება'), label: text(p.label, 'გაჩერება', 160) }));
    if (!stops.length && straightKm(from, to) < 0.1) fail(400, 'მისამართები ერთმანეთს ემთხვევა');
    const points = [from, ...stops, to];
    if (points.slice(1).reduce((sum, p, i) => sum + straightKm(points[i], p), 0) > 450) fail(400, 'მანძილი ძალიან დიდია');
    route = await directions(...points);
    if (!stops.length) fixed = await fixedPrices(from, to);
  }

  const promo = await findPromo(body.promo);
  const settings = await getSettings();
  const surge = surgeAt(settings, body.scheduledAt);
  const tariffs = tariffRows.map((t) => {
    const f = fare(t, settings, { kind, distanceM: route.distanceM, durationS: route.durationS, hours, stops: stops.length,
      scheduledAt: body.scheduledAt, fixed: fixed[t.id] });
    const discount = discountFor(promo, f.total);
    return { id: t.id, name: t.name, price: f.total - discount, full: f.total, discount,
      fixed: f.fixed, surge: f.surge, night: f.night, fare: f.parts };
  });
  return { ...route, kind, hours, from, to, stops, tariffs, surge,
    promo: promo?.code ?? null, promoInvalid: !!body.promo && !promo };
}
