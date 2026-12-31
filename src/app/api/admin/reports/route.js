import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';

export const GET = route(async ({ req }) => {
  await requireAdmin(req);
  const day = `(o.finished_at AT TIME ZONE 'Asia/Tbilisi')::date`;
  const since = `o.status='completed' AND o.finished_at > now() - interval '31 days' AND ${day} > (now() AT TIME ZONE 'Asia/Tbilisi')::date - 30`;
  return {
    days: await q(`SELECT to_char(${day},'YYYY-MM-DD') AS day, count(*)::int AS trips, sum(price)::int AS turnover,
      sum(discount)::int AS discount FROM orders o WHERE ${since} GROUP BY 1 ORDER BY 1 DESC`),
    drivers: await q(`SELECT d.name, d.phone, count(*)::int AS trips, sum(o.price - o.debt + o.discount)::int AS turnover,
      sum(o.discount)::int AS promo,
      COALESCE(sum((SELECT -sum(l.amount) FROM ledger l WHERE l.order_id=o.id AND l.kind='commission')),0)::int AS commission
      FROM orders o JOIN drivers d ON d.id=o.driver_id WHERE ${since} GROUP BY d.id ORDER BY turnover DESC`),
    invoices: await q(`SELECT c.name AS company, to_char(${day},'YYYY-MM-DD') AS day, o.customer_name AS passenger,
      o.from_label, o.to_label, o.price FROM orders o JOIN companies c ON c.id=o.company_id
      WHERE o.status='completed' AND o.finished_at > now() - interval '63 days' AND ${day} > (now() AT TIME ZONE 'Asia/Tbilisi')::date - 62 ORDER BY c.name, o.finished_at`),
  };
});
