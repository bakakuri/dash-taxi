import { q, expireOrders } from '@/lib/db';
import { route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';

export const GET = route(async ({ req, query }) => {
  const find = (query.get('q') || '').trim().slice(0, 40);
  const like = `%${find.replace(/[\\%_]/g, '\\$&')}%`;
  await requireAdmin(req);
  await expireOrders();
  const today = `finished_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Tbilisi') AT TIME ZONE 'Asia/Tbilisi'`;
  const [stats] = await q(`SELECT
    (SELECT count(*)::int FROM orders WHERE status IN ('searching','assigned','arrived','ongoing')) AS active,
    (SELECT count(*)::int FROM drivers WHERE online AND status='approved' AND seen_at > now() - interval '2 minutes') AS online,
    (SELECT count(*)::int FROM orders WHERE status='completed' AND ${today}) AS done,
    (SELECT COALESCE(sum(price),0)::int FROM orders WHERE status='completed' AND ${today}) AS turnover,
    (SELECT count(*)::int FROM drivers WHERE status='pending') AS pending`);
  return {
    stats,
    orders: await q(`SELECT o.id,o.status,o.kind,o.tariff,o.price,o.from_label,o.to_label,o.stops,o.comment,o.details,
      o.scheduled_at,o.customer_name,o.customer_phone,o.rating,o.created_at,d.name AS driver_name,c.name AS company
      FROM orders o LEFT JOIN drivers d ON d.id=o.driver_id LEFT JOIN companies c ON c.id=o.company_id
      WHERE ${find ? `o.customer_phone LIKE $1 OR o.customer_name ILIKE $1 OR o.id::text = $2`
        : `o.id IN (SELECT id FROM orders WHERE status IN ('scheduled','searching','assigned','arrived','ongoing')
             UNION (SELECT id FROM orders ORDER BY id DESC LIMIT 100))`}
      ORDER BY (o.status IN ('searching','scheduled')) DESC, o.id DESC LIMIT ${find ? 100 : 1000}`, find ? [like, find] : []),
    drivers: await q(`SELECT d.id,d.name,d.phone,d.car,d.plate,d.class,d.status,d.lat,d.lon,
      (d.online AND d.seen_at > now() - interval '2 minutes') AS online,
      ARRAY(SELECT kind FROM driver_docs x WHERE x.driver_id=d.id ORDER BY kind) AS docs,
      (SELECT COALESCE(sum(amount),0)::int FROM ledger l WHERE l.driver_id=d.id) AS balance,
      (SELECT round(avg(rating),2)::float FROM orders r WHERE r.driver_id=d.id AND r.rating IS NOT NULL) AS rating,
      EXISTS (SELECT 1 FROM orders a WHERE a.driver_id=d.id AND a.status IN ('assigned','arrived','ongoing')) AS busy
      FROM drivers d WHERE ${find ? `d.name ILIKE $1 OR d.phone LIKE $1 OR d.plate ILIKE $1`
        : `d.id IN (SELECT id FROM drivers WHERE status='pending' OR (online AND seen_at > now() - interval '2 minutes')
             UNION (SELECT id FROM drivers ORDER BY id DESC LIMIT 200))`}
      ORDER BY (d.status='pending') DESC, (d.online AND d.seen_at > now() - interval '2 minutes') DESC NULLS LAST, d.id DESC LIMIT 1500`, find ? [like] : []),
    tariffs: await q('SELECT * FROM tariffs ORDER BY sort'),
  };
});
