import { q, expireOrders } from './db.js';
import { candidates, choose, vipKm } from './ranking.js';
import { getSettings } from './settings.js';
import { inTurn } from './queue.js';
import { overdueSql, balanceSql, dueOf } from './money.js';
import { prune } from './traffic.js';
import { closeRides } from './rides.js';

// რამდენი გამოტოვებული შეთავაზების შემდეგ ითიშება მძღოლი (0 = არასდროს).
export const missedLimit = (s) => Math.min(20, Math.max(0, Math.trunc(Number(s.missed_limit)) || 0));
export const offerSeconds = (s) => Math.min(120, Math.max(10, Number(s.offer_seconds) || 20));
const maxRadius = (s) => Number(s.dispatch_radius_km) || 100000;
const kmSql = (lat1, lon1, lat2, lon2) =>
  `sqrt(power((${lat1} - ${lat2}) * 111.2, 2) + power((${lon1} - ${lon2}) * 111.2 * cos(radians(${lat2})), 2))`;

// ყველა გახსნილი ეკრანის მოთხოვნაზე: ვადები, გადაუხდელების გათიშვა და შეკვეთების განაწილება.
export async function tick() {
  await expireOrders();
  await closeRides();
  if (Date.now() - (globalThis.__dtSwept ?? 0) > 30_000) {
    globalThis.__dtSwept = Date.now();
    const s = await getSettings();
    await q(`UPDATE drivers d SET online=false WHERE online AND ${overdueSql('d.id', dueOf(s))} > 0`);
    await prune();
  }
  await dispatch();
}

// თითო შეკვეთა ერთდროულად მხოლოდ ერთ მძღოლს ეთავაზება; რიგს ადგენს ranking.js.
export async function dispatch(force = false) {
  if (!force && Date.now() - (globalThis.__dtDispatched ?? 0) < 1000) return;
  globalThis.__dtDispatched = Date.now();
  // რიგში ერთი მომლოდინე გაშვება საკმარისია: ის ყველა აქამდე მომხდარ ცვლილებას დაინახავს.
  // ამის გარეშე დატვირთვისას გაშვებები გროვდება და ახალი შეკვეთა წამობით ელოდება.
  globalThis.__dtNext ??= inTurn('dispatch', () => { globalThis.__dtNext = undefined; return run(); });
  await globalThis.__dtNext;
}

// მძღოლმა მგზავრობა დაასრულა ზუსტად მაშინ, როცა „შემდეგი“ ენიშნებოდა: ის მიმდინარე ხდება, თორემ გაიჭედება.
const UNSTICK = `UPDATE orders o SET queued=false, accepted_at=now() WHERE o.queued AND o.status='assigned'
  AND NOT EXISTS (SELECT 1 FROM orders c WHERE c.driver_id=o.driver_id AND c.status IN ('assigned','arrived','ongoing') AND NOT c.queued)`;

async function run() {
  await q(UNSTICK);
  const s = await getSettings();
  // პასუხგაუცემელი შეთავაზება შემდეგ მძღოლზე გადადის. ზედიზედ რამდენიმეს გამომტოვებელი ხაზიდან ვარდება.
  await q(`WITH late AS (
      UPDATE orders SET declined = array_append(declined, offered_to), declined_at=now(), offered_to=NULL, offered_at=NULL
      WHERE status='searching' AND offered_to IS NOT NULL AND offered_at < now() - make_interval(secs => $1)
      RETURNING declined[cardinality(declined)] AS driver_id
    )
    UPDATE drivers SET missed = missed + 1, online = online AND ($2::int = 0 OR missed + 1 < $2::int)
    WHERE id IN (SELECT driver_id FROM late)`, [offerSeconds(s) + 3, missedLimit(s)]);
  const waiting = await q(`SELECT id,tariff,from_lat,from_lon,declined,customer_phone, price - debt + discount AS value,
      (declined_at < now() - interval '30 seconds') AS again
    FROM orders WHERE status='searching' AND offered_to IS NULL ORDER BY created_at LIMIT 200`);
  if (!waiting.length) return;

  // თავისუფალი მძღოლები და ისინი, ვინც მგზავრობას ამთავრებს (შემდეგი შეკვეთა დანიშნულების ადგილთან).
  // შეტყობინებებჩართული მძღოლი საიტის დახურვის შემდეგაც push_minutes წუთს ითვლება, ბოლო ადგილით.
  const away = Math.min(60, Math.max(0, Math.trunc(Number(s.push_minutes)) || 0));
  const pool = await q(`SELECT d.id, d.class, d.tariffs_off, d.vip, d.lat, d.lon, c.to_lat, c.to_lon, (c.id IS NOT NULL) AS busy,
      (d.seen_at < now() - interval '45 seconds') AS asleep,
      GREATEST(COALESCE(d.online_since, d.created_at), COALESCE((SELECT f.finished_at FROM orders f
        WHERE f.driver_id=d.id AND f.status='completed' ORDER BY f.finished_at DESC LIMIT 1), d.created_at)) AS idle_since
    FROM drivers d
    LEFT JOIN orders c ON c.driver_id=d.id AND c.status IN ('assigned','arrived','ongoing') AND NOT c.queued
    WHERE d.online AND d.status='approved' AND d.lat IS NOT NULL
      AND (d.seen_at > now() - interval '2 minutes' OR (d.seen_at > now() - make_interval(mins => $2::int)
           AND EXISTS (SELECT 1 FROM push_subs p WHERE p.driver_id=d.id)))
      AND (c.id IS NULL OR (c.status='ongoing' AND c.kind <> 'hourly' AND ${kmSql('c.to_lat', 'c.to_lon', 'd.lat', 'd.lon')} <= $1
           AND NOT EXISTS (SELECT 1 FROM orders n WHERE n.driver_id=d.id AND n.status='assigned' AND n.queued)))
      AND NOT EXISTS (SELECT 1 FROM orders x WHERE x.offered_to=d.id AND x.status='searching')`,
    [Number(s.next_order_km) || 0, away]);

  const radius = maxRadius(s), limit = Number(s.debt_limit) || 0, due = dueOf(s), auto = s.auto_assign === '1';
  const free = new Map(pool.map((d) => [d.id, d]));
  // ვალიანი მძღოლი შეთავაზებას არ იღებს.
  const eligible = async (d) => {
    const [{ overdue, balance }] = await q(`SELECT ${overdueSql('$1', due)} AS overdue, ${balanceSql('$1')} AS balance`, [d.id]);
    const ok = !overdue && (!limit || balance >= -limit);
    if (!ok) free.delete(d.id);
    return ok;
  };
  const give = async (o, d) => {
    free.delete(d.id);
    if (!auto) {
      // ჩაძინებულ ტელეფონს გასაღვიძებლად 20 წამით მეტი ეძლევა.
      await q(`UPDATE orders SET offered_to=$2, offered_at=now() + make_interval(secs => $3) WHERE id=$1 AND status='searching'`,
        [o.id, d.id, d.asleep ? 20 : 0]);
    } else {
      // „შემდეგია“ თუ არა, ჩაწერის მომენტში დგინდება: სანამ ვარჩევდით, მძღოლს შეიძლება დაესრულებინა.
      await q(`UPDATE orders SET status='assigned', driver_id=$2, accepted_at=now(), queued = EXISTS (SELECT 1 FROM orders c
          WHERE c.driver_id=$2 AND c.status IN ('assigned','arrived','ongoing') AND NOT c.queued)
        WHERE id=$1 AND status='searching'`, [o.id, d.id]).catch((e) => { if (e.code !== '23505') throw e; });
    }
  };

  // ჯერ VIP: ახლომყოფ VIP მძღოლს ერგება მომლოდინე შეკვეთებიდან ყველაზე ძვირი.
  const taken = new Set();
  const vip = vipKm(s), minPrice = Number(s.vip_min_price) || 0;
  if (vip && pool.some((d) => d.vip)) {
    for (const o of [...waiting].sort((a, b) => b.value - a.value || a.id - b.id)) {
      if (o.value < minPrice) break;
      const list = candidates(o, [...free.values()].filter((d) => d.vip), Math.min(vip, radius));
      const d = list.length && await choose(o, list, eligible, { maxKm: vip, vip: true });
      if (d) { await give(o, d); taken.add(o.id); }
    }
  }

  for (const o of waiting) {
    if (!free.size) return;
    if (taken.has(o.id)) continue;
    const near = candidates(o, [...free.values()], radius);
    const d = near.length && await choose(o, near, eligible);
    if (d) await give(o, d);
    // ყველამ უარი თქვა: ნახევარ წუთში წრე თავიდან იწყება.
    else if (o.again && candidates(o, [...free.values()], radius, true).length) {
      await q(`UPDATE orders SET declined='{}', declined_at=NULL WHERE id=$1`, [o.id]);
    }
  }
}
