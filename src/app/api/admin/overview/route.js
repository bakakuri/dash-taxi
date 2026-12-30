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
    orders: await q(`SELECT o.id,o.status,o.tariff,o.price,o.from_label,o.to_label,o.customer_name,o.customer_phone,
      o.rating,o.created_at,d.name AS driver_name FROM orders o LEFT JOIN drivers d ON d.id=o.driver_id
      ORDER BY o.id DESC LIMIT 100`),
    drivers: await q(`SELECT id,name,phone,car,plate,class,status,
      (online AND seen_at > now() - interval '2 minutes') AS online
      FROM drivers ORDER BY (status='pending') DESC, id DESC LIMIT 200`),
    tariffs: await q('SELECT * FROM tariffs ORDER BY sort'),
  };
});
