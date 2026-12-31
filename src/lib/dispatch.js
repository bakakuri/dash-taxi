import { q, expireOrders } from './db.js';
import { straightKm } from './geo.js';
import { getSettings } from './settings.js';
import { CAN_SERVE } from './pricing.js';
import { inTurn } from './queue.js';
import { overdueSql, balanceSql, payHour } from './money.js';
import { prune } from './traffic.js';

export const offerSeconds = (s) => Math.min(120, Math.max(10, Number(s.offer_seconds) || 20));
const maxRadius = (s) => Number(s.dispatch_radius_km) || 100000;
const kmSql = (lat1, lon1, lat2, lon2) =>
  `sqrt(power((${lat1} - ${lat2}) * 111.2, 2) + power((${lon1} - ${lon2}) * 111.2 * cos(radians(${lat2})), 2))`;

// ყველა გახსნილი ეკრანის მოთხოვნაზე: ვადები, გადაუხდელების გათიშვა და შეკვეთების განაწილება.
export async function tick() {
  await expireOrders();
  if (Date.now() - (globalThis.__dtSwept ?? 0) > 30_000) {
    globalThis.__dtSwept = Date.now();
    const s = await getSettings();
    await q(`UPDATE drivers d SET online=false WHERE online AND ${overdueSql('d.id', payHour(s))} > 0`);
    await prune();
  }
  await dispatch();
}

// თითო შეკვეთა ერთდროულად მხოლოდ ერთ, ყველაზე ახლო თავისუფალ მძღოლს ეთავაზება.
export async function dispatch(force = false) {
  if (!force && Date.now() - (globalThis.__dtDispatched ?? 0) < 1000) return;
  globalThis.__dtDispatched = Date.now();
  await inTurn('dispatch', run);
}

async function run() {
  const s = await getSettings();
  // პასუხგაუცემელი შეთავაზება შემდეგ მძღოლზე გადადის.
  await q(`UPDATE orders SET declined = array_append(declined, offered_to), declined_at=now(), offered_to=NULL, offered_at=NULL
    WHERE status='searching' AND offered_to IS NOT NULL AND offered_at < now() - make_interval(secs => $1)`, [offerSeconds(s) + 3]);
  const waiting = await q(`SELECT id,tariff,from_lat,from_lon,declined,
      (declined_at < now() - interval '30 seconds') AS again
    FROM orders WHERE status='searching' AND offered_to IS NULL ORDER BY created_at LIMIT 200`);
  if (!waiting.length) return;

  // თავისუფალი მძღოლები და ისინი, ვინც მგზავრობას ამთავრებს (შემდეგი შეკვეთა დანიშნულების ადგილთან).
  let pool = await q(`SELECT d.id, d.class, COALESCE(c.to_lat, d.lat) AS lat, COALESCE(c.to_lon, d.lon) AS lon,
      (c.id IS NOT NULL) AS busy
    FROM drivers d
    LEFT JOIN orders c ON c.driver_id=d.id AND c.status IN ('assigned','arrived','ongoing') AND NOT c.queued
    WHERE d.online AND d.status='approved' AND d.lat IS NOT NULL AND d.seen_at > now() - interval '2 minutes'
      AND (c.id IS NULL OR (c.status='ongoing' AND c.kind <> 'hourly' AND ${kmSql('c.to_lat', 'c.to_lon', 'd.lat', 'd.lon')} <= $1
           AND NOT EXISTS (SELECT 1 FROM orders n WHERE n.driver_id=d.id AND n.status='assigned' AND n.queued)))
      AND NOT EXISTS (SELECT 1 FROM orders x WHERE x.offered_to=d.id AND x.status='searching')`,
    [Number(s.next_order_km) || 0]);

  const radius = maxRadius(s), limit = Number(s.debt_limit) || 0, hour = payHour(s), auto = s.auto_assign === '1';
  for (const o of waiting) {
    if (!pool.length) return;
    const near = pool.filter((d) => CAN_SERVE[d.class].includes(o.tariff))
      .map((d) => ({ ...d, km: straightKm(d, { lat: o.from_lat, lon: o.from_lon }) }))
      .filter((d) => d.km <= radius).sort((a, b) => a.busy - b.busy || a.km - b.km);
    let chosen;
    for (const d of near.filter((d) => !o.declined.includes(d.id))) {
      const [{ overdue, balance }] = await q(`SELECT ${overdueSql('$1', hour)} AS overdue, ${balanceSql('$1')} AS balance`, [d.id]);
      if (!overdue && (!limit || balance >= -limit)) { chosen = d; break; }
      pool = pool.filter((x) => x.id !== d.id);
    }
    if (!chosen) {
      // ყველამ უარი თქვა: ნახევარ წუთში წრე თავიდან იწყება.
      if (o.again && near.length) await q(`UPDATE orders SET declined='{}', declined_at=NULL WHERE id=$1`, [o.id]);
      continue;
    }
    pool = pool.filter((x) => x.id !== chosen.id);
    if (!auto) {
      await q(`UPDATE orders SET offered_to=$2, offered_at=now() WHERE id=$1 AND status='searching'`, [o.id, chosen.id]);
    } else {
      await q(`UPDATE orders SET status='assigned', driver_id=$2, queued=$3, accepted_at=now() WHERE id=$1 AND status='searching'`,
        [o.id, chosen.id, chosen.busy]).catch((e) => { if (e.code !== '23505') throw e; });
    }
  }
}
