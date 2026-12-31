import { q, expireOrders } from '@/lib/db';
import { route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';

export const GET = route(async ({ req }) => {
  await requireAdmin(req);
  await expireOrders();
  const today = `(finished_at AT TIME ZONE 'Asia/Tbilisi')::date = (now() AT TIME ZONE 'Asia/Tbilisi')::date`;
  const [stats] = await q(`SELECT
    (SELECT count(*)::int FROM orders WHERE status IN ('searching','assigned','arrived','ongoing')) AS active,
    (SELECT count(*)::int FROM drivers WHERE online AND status='approved' AND seen_at > now() - interval '2 minutes') AS online,
    (SELECT count(*)::int FROM orders WHERE status='completed' AND ${today}) AS done,
    (SELECT COALESCE(sum(price),0)::int FROM orders WHERE status='completed' AND ${today}) AS turnover`);
  return {
    stats,
    orders: await q(`SELECT o.id,o.status,o.kind,o.tariff,o.price,o.from_label,o.to_label,o.stops,o.comment,o.details,
      o.scheduled_at,o.customer_name,o.customer_phone,o.rating,o.created_at,d.name AS driver_name,c.name AS company
      FROM orders o LEFT JOIN drivers d ON d.id=o.driver_id LEFT JOIN companies c ON c.id=o.company_id
      ORDER BY (o.status IN ('searching','scheduled')) DESC, o.id DESC LIMIT 100`),
    drivers: await q(`SELECT d.id,d.name,d.phone,d.car,d.plate,d.class,d.status,d.lat,d.lon,
      (d.online AND d.seen_at > now() - interval '2 minutes') AS online,
      ARRAY(SELECT kind FROM driver_docs x WHERE x.driver_id=d.id ORDER BY kind) AS docs,
      (SELECT COALESCE(sum(amount),0)::int FROM ledger l WHERE l.driver_id=d.id) AS balance,
      (SELECT round(avg(rating),2)::float FROM orders r WHERE r.driver_id=d.id) AS rating,
      EXISTS (SELECT 1 FROM orders a WHERE a.driver_id=d.id AND a.status IN ('assigned','arrived','ongoing')) AS busy
      FROM drivers d ORDER BY (d.status='pending') DESC, d.id DESC LIMIT 200`),
    tariffs: await q('SELECT * FROM tariffs ORDER BY sort'),
  };
});
