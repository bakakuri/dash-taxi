import { q } from './db.js';

const SPANS = { day: '60 days', week: '26 weeks', month: '24 months' };

// მძღოლის ნამუშევარი დღეების, კვირების ან თვეების მიხედვით და ბალანსის ბოლო ოპერაციები.
export async function earnings(driverId, by) {
  const unit = Object.hasOwn(SPANS, by) ? by : 'day';
  const rows = await q(`SELECT to_char(date_trunc($2, o.finished_at AT TIME ZONE 'Asia/Tbilisi'),'YYYY-MM-DD') AS period,
      count(*)::int AS trips, sum(o.price - o.debt + o.discount)::int AS turnover,
      COALESCE(sum((SELECT -sum(l.amount) FROM ledger l WHERE l.order_id=o.id AND l.kind='commission')),0)::int AS commission
    FROM orders o WHERE o.driver_id=$1 AND o.status='completed' AND o.finished_at > now() - $3::interval
    GROUP BY 1 ORDER BY 1 DESC`, [driverId, unit, SPANS[unit]]);
  const entries = await q(`SELECT id,amount,kind,note,to_char(created_at AT TIME ZONE 'Asia/Tbilisi','DD.MM.YY HH24:MI') AS at
    FROM ledger WHERE driver_id=$1 ORDER BY id DESC LIMIT 60`, [driverId]);
  return { by: unit, rows, entries };
}
