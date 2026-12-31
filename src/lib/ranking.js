// ვის შევთავაზოთ შეკვეთა.
// წესი: ყველაზე ახლო მძღოლი; რეიტინგი მანძილს მაქსიმუმ 20%-ით „ამოკლებს“, ამიტომ შორეული ახლოს ვერ აჯობებს.
import { q } from './db.js';
import { straightKm, roadKm } from './geo.js';
import { CAN_SERVE } from './pricing.js';

const RATING_WEIGHT = 0.2;
const SAME_PLACE_KM = 0.3; // უფრო ახლო მძღოლები თანაბრად ითვლება: წყვეტს რეიტინგი, შემდეგ ლოდინის ხანგრძლივობა
const NEXT_ORDER_KM = 1; // მგზავრობის დამთავრებელს ემატება, რომ თავისუფალს უპირატესობა ჰქონდეს
const ROAD_CHECK = 6; // რამდენ უახლოესზე ითვლება გზით მანძილი
const NEW_DRIVER = { stars: 4.8, weight: 5 }; // ერთმა ცუდმა შეფასებამ ახალი მძღოლი არ ჩააგდოს

export const vipKm = (s) => Math.min(5, Math.max(0, Number(s.vip_radius_km) || 0));

// შეკვეთის კანდიდატები სწორი ხაზით მანძილით. withDeclined: უარის მთქმელებიც.
export function candidates(order, drivers, radius, withDeclined = false) {
  const pickup = { lat: order.from_lat, lon: order.from_lon };
  return drivers.filter((d) => CAN_SERVE[d.class].includes(order.tariff) && (withDeclined || !order.declined.includes(d.id)))
    .map((d) => {
      const origin = d.busy ? { lat: d.to_lat, lon: d.to_lon } : { lat: d.lat, lon: d.lon };
      const extra = d.busy ? straightKm(d, origin) + NEXT_ORDER_KM : 0;
      return { ...d, origin, extra, km: straightKm(origin, pickup) + extra };
    })
    .filter((d) => d.km <= radius)
    .sort((a, b) => a.km - b.km);
}

// ბოლო 100 შეფასების საშუალო.
async function ratings(ids) {
  const rows = await q(`SELECT d.id, ((COALESCE(sum(x.rating), 0) + $2::numeric * $3) / (count(x.rating) + $3))::float AS stars
    FROM unnest($1::int[]) AS d(id)
    LEFT JOIN LATERAL (SELECT rating FROM orders WHERE driver_id = d.id AND rating IS NOT NULL ORDER BY id DESC LIMIT 100) x ON true
    GROUP BY d.id`, [ids, NEW_DRIVER.stars, NEW_DRIVER.weight]);
  return new Map(rows.map((r) => [r.id, r.stars]));
}

const near = (d) => Math.max(d.km, SAME_PLACE_KM);
// 3★ და ნაკლები შეღავათს არ იძლევა, 5★ სრულ 20%-ს.
const score = (d, stars) => near(d) * (1 - RATING_WEIGHT * Math.min(1, Math.max(0, (stars - 3) / 2)));

async function best(list) {
  const closest = Math.min(...list.map(near));
  const rivals = list.filter((d) => near(d) * (1 - RATING_WEIGHT) <= closest); // დანარჩენი ვერაფრით მოიგებს
  const stars = rivals.length > 1 ? await ratings(rivals.map((d) => d.id)) : new Map();
  return rivals.map((d) => ({ d, score: score(d, stars.get(d.id) ?? NEW_DRIVER.stars) }))
    .sort((a, b) => a.score - b.score || a.d.idle_since - b.d.idle_since)[0].d;
}

// გზით მანძილი უახლოესებზე (წყალსაცავის ან ხევის გაღმა მყოფი სწორი ხაზით ახლოს ჩანს).
async function byRoad(order, list, limited) {
  if (list.length < (limited ? 1 : 2)) return list; // ერთ კანდიდატზე გზის მანძილი მხოლოდ VIP ზღვრისთვისაა საჭირო
  try {
    const km = await roadKm(list.map((d) => d.origin), { lat: order.from_lat, lon: order.from_lon });
    return list.map((d, i) => ({ ...d, km: km[i] == null ? d.km * 2 : km[i] + d.extra }));
  } catch { return list; }
}

// საუკეთესო კანდიდატი, რომელსაც შეკვეთის აღება შეუძლია (eligible).
export async function choose(order, list, eligible, { maxKm, vip = false } = {}) {
  // ვინც ერთმანეთს 1-2 ვარსკვლავი დაუწერა, ისევ ერთად მხოლოდ სხვის არარსებობისას ხვდება.
  const bad = new Set((await q(`SELECT DISTINCT driver_id FROM orders WHERE customer_phone=$1 AND driver_id = ANY($2::int[])
    AND (rating <= 2 OR passenger_rating <= 2) AND created_at > now() - interval '90 days'`,
  [order.customer_phone, list.map((d) => d.id)])).map((r) => r.driver_id));
  const good = list.filter((d) => !bad.has(d.id));
  let groups = [await byRoad(order, good.slice(0, ROAD_CHECK), !!maxKm), good.slice(ROAD_CHECK)];
  if (!vip) groups.push(list.filter((d) => bad.has(d.id))); // ცუდი წყვილი VIP უპირატესობას არ იღებს
  if (maxKm) groups = groups.map((g) => g.filter((d) => d.km <= maxKm));
  for (let group of groups) {
    while (group.length) {
      const d = await best(group);
      if (await eligible(d)) return d;
      group = group.filter((x) => x.id !== d.id);
    }
  }
  return null;
}
