import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { tick } from '@/lib/dispatch';
import { overdueSql, payHour } from '@/lib/money';

// ძებნა ყველაფრით: ყველა სიტყვა უნდა ემთხვეოდეს რომელიმე ველს. ნომერი შეიძლება ჰარებით ან ტირეებით.
function words(text) {
  const t = text.trim().slice(0, 60);
  if (!t) return [];
  const parts = /^[\d\s+()-]+$/.test(t) ? [t.replace(/\D/g, '')] : t.split(/\s+/);
  return parts.filter(Boolean).map((w) => `%${w.replace(/[\\%_]/g, '\\$&')}%`);
}
const matches = (hay) => `NOT EXISTS (SELECT 1 FROM unnest($1::text[]) w WHERE ${hay} NOT ILIKE w)`;

const ORDER_TEXT = `concat_ws(' ', o.id, '№' || o.id, o.customer_name, o.customer_phone, o.from_label, o.to_label,
  (SELECT concat_ws(' ', x.name, x.phone, x.plate, x.car) FROM drivers x WHERE x.id = o.driver_id))`;
const DRIVER_TEXT = `concat_ws(' ', d.name, d.phone, d.plate, replace(replace(d.plate,'-',''),' ',''), d.car, '#' || d.id,
  CASE d.class WHEN 'eco' THEN 'ეკონომი' WHEN 'comfort' THEN 'კომფორტი' WHEN 'business' THEN 'ბიზნესი' ELSE 'მინივენი' END,
  CASE d.status WHEN 'pending' THEN 'ახალი დაუდასტურებელი' WHEN 'approved' THEN 'აქტიური' ELSE 'დაბლოკილი' END,
  CASE WHEN d.vip THEN 'VIP ვიპ ვიაიპი' END)`;
// ხაზზეა: ბოლო 2 წუთში გამოჩნდა, ან შეტყობინებები აქვს ჩართული და push_minutes არ გასულა (შეკვეთას იღებს).
const onlineSql = (away) => `(d.online AND (d.seen_at > now() - interval '2 minutes' OR (d.seen_at > now() - interval '${away} minutes'
  AND EXISTS (SELECT 1 FROM push_subs p WHERE p.driver_id=d.id))))`;

// რეიტინგები წუთში ერთხელ ითვლება: პანელი ყოველ 5 წამში ახლდება.
async function ratings() {
  const hit = globalThis.__dtRatings;
  if (hit && hit.until > Date.now()) return hit.map;
  const rows = await q('SELECT driver_id, round(avg(rating),2)::float AS rating FROM orders WHERE rating IS NOT NULL GROUP BY driver_id');
  const map = new Map(rows.map((r) => [r.driver_id, r.rating]));
  globalThis.__dtRatings = { map, until: Date.now() + 60_000 };
  return map;
}

export const GET = route(async ({ req, query }) => {
  const staff = await requireStaff(req);
  await tick();
  const find = words(query.get('q') || '');
  // შეკვეთების ძებნისას მძღოლების სია (რუკა, „მიაბი“) სრული რჩება.
  const tab = query.get('t');
  const orderFind = tab === 'drivers' ? [] : find, driverFind = tab && tab !== 'drivers' ? [] : find;
  const filter = staff.role === 'admin' || query.get('f') !== 'unpaid' ? query.get('f') : null;
  const settings = await getSettings();
  const hour = payHour(settings);
  const ONLINE = onlineSql(Math.min(60, Math.max(0, Math.trunc(Number(settings.push_minutes)) || 0)));
  const today = `finished_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Tbilisi') AT TIME ZONE 'Asia/Tbilisi'`;
  const [stats] = await q(`SELECT
    (SELECT count(*)::int FROM orders WHERE status IN ('searching','assigned','arrived','ongoing')) AS active,
    (SELECT count(*)::int FROM drivers d WHERE d.status='approved' AND ${ONLINE}) AS online,
    (SELECT count(*)::int FROM orders WHERE status='completed' AND ${today}) AS done,
    (SELECT COALESCE(sum(price),0)::int FROM orders WHERE status='completed' AND ${today}) AS turnover,
    (SELECT count(*)::int FROM drivers WHERE status='pending') AS pending,
    (SELECT count(*)::int FROM reports WHERE resolved_at IS NULL) AS reports,
    (SELECT count(*)::int FROM drivers d WHERE balance < 0 AND ${overdueSql('d.id', hour)} > 0) AS unpaid`);

  // სია: ყველა მიმდინარე და ბოლო 100; ძველები ძებნით.
  const orders = await q(`SELECT o.id,o.status,o.kind,o.tariff,o.price,o.wait_fee,o.debt,o.surge,o.queued,o.cancelled_by,
      o.from_label,o.to_label,o.stops,o.comment,o.details,o.scheduled_at,o.customer_name,o.customer_phone,o.rating,o.created_at,
      d.name AS driver_name,c.name AS company, ofd.name AS offered_name
    FROM orders o LEFT JOIN drivers d ON d.id=o.driver_id LEFT JOIN companies c ON c.id=o.company_id
    LEFT JOIN drivers ofd ON ofd.id=o.offered_to AND o.status='searching'
    WHERE ${orderFind.length ? matches(ORDER_TEXT) : `o.id IN (SELECT id FROM orders WHERE status IN ('scheduled','searching','assigned','arrived','ongoing')
      UNION (SELECT id FROM orders ORDER BY id DESC LIMIT 100))`}
    ORDER BY (o.status IN ('searching','scheduled')) DESC, o.id DESC LIMIT ${orderFind.length ? 100 : 1000}`, orderFind.length ? [orderFind] : []);

  const where = [];
  if (driverFind.length) where.push(matches(DRIVER_TEXT));
  if (filter === 'online') where.push(ONLINE);
  else if (filter === 'pending') where.push(`d.status='pending'`);
  else if (filter === 'blocked') where.push(`d.status='blocked'`);
  else if (filter === 'unpaid') where.push('d.balance < 0');
  if (!where.length) {
    where.push(`d.id IN (SELECT d.id FROM drivers d WHERE d.status='pending' OR ${ONLINE}
      UNION (SELECT id FROM drivers ORDER BY id DESC LIMIT 200))`);
  }
  const drivers = await q(`SELECT d.id,d.name,d.phone,d.car,d.plate,d.class,d.status,d.vip,d.lat,d.lon,
      (${ONLINE}) AS online,
      ARRAY(SELECT kind FROM driver_docs x WHERE x.driver_id=d.id ORDER BY kind) AS docs,
      d.balance, ${overdueSql('d.id', hour)} AS overdue,
      EXISTS (SELECT 1 FROM orders a WHERE a.driver_id=d.id AND a.status IN ('assigned','arrived','ongoing')) AS busy
    FROM drivers d WHERE ${where.join(' AND ')}
    ORDER BY (d.status='pending') DESC, (${ONLINE}) DESC NULLS LAST, d.id DESC LIMIT 1500`, driverFind.length ? [driverFind] : []);

  const stars = await ratings();
  for (const d of drivers) d.rating = stars.get(d.id) ?? null;

  // დისპეტჩერს ფული და დოკუმენტები არ ეჩვენება.
  if (staff.role !== 'admin') {
    delete stats.turnover; delete stats.unpaid; stats.pending = 0;
    for (const d of drivers) { delete d.balance; delete d.overdue; d.docs = []; }
  }
  return { role: staff.role, staffName: staff.name ?? null, stats, orders, drivers, tariffs: await q('SELECT * FROM tariffs ORDER BY sort') };
});
