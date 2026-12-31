import { q } from './db.js';

const SPANS = { day: '60 days', week: '26 weeks', month: '24 months' };

// მძღოლის ნამუშევარი დღეების, კვირების ან თვეების მიხედვით და ბალანსის ბოლო ოპერაციები.
export async function earnings(driverId, by) {
  const unit = Object.hasOwn(SPANS, by) ? by : 'day';
  // დასრულებული მგზავრობები და რეისები ერთად.
  const rows = await q(`SELECT to_char(date_trunc($2, at AT TIME ZONE 'Asia/Tbilisi'),'YYYY-MM-DD') AS period,
      count(*)::int AS trips, sum(turnover)::int AS turnover, sum(commission)::int AS commission
    FROM (
      SELECT o.finished_at AS at, o.price - o.debt + o.discount AS turnover,
        COALESCE((SELECT -sum(l.amount) FROM ledger l WHERE l.order_id=o.id AND l.kind='commission'),0) AS commission
      FROM orders o WHERE o.driver_id=$1 AND o.status='completed' AND o.finished_at > now() - $3::interval
      UNION ALL
      SELECT r.departs_at, r.price * sum(b.seats),
        COALESCE((SELECT -sum(l.amount) FROM ledger l WHERE l.ride_id=r.id),0)
      FROM rides r JOIN ride_bookings b ON b.ride_id=r.id AND b.cancelled_at IS NULL
      WHERE r.driver_id=$1 AND r.status='done' AND r.departs_at > now() - $3::interval GROUP BY r.id
    ) work GROUP BY 1 ORDER BY 1 DESC`, [driverId, unit, SPANS[unit]]);
  const entries = await q(`SELECT id,amount,kind,note,to_char(created_at AT TIME ZONE 'Asia/Tbilisi','DD.MM.YY HH24:MI') AS at
    FROM ledger WHERE driver_id=$1 ORDER BY id DESC LIMIT 60`, [driverId]);
  return { by: unit, rows, entries };
}
