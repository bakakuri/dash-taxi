import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { dueOf } from '@/lib/money';

// ბრუნვა, მოსაკრებელი (კომპანიის შემოსავალი) და მიღებული გადახდები პერიოდებად. დღეები თბილისის დროით.
const TODAY = `(now() AT TIME ZONE 'Asia/Tbilisi')::date`;
const PERIODS = ['today', 'yesterday', 'week', 'month'];
const when = (period, col) => {
  const day = `(${col} AT TIME ZONE 'Asia/Tbilisi')::date`;
  return {
    today: `${day} = ${TODAY}`, yesterday: `${day} = ${TODAY} - 1`, week: `${day} > ${TODAY} - 7`,
    month: `date_trunc('month', ${col} AT TIME ZONE 'Asia/Tbilisi') = date_trunc('month', now() AT TIME ZONE 'Asia/Tbilisi')`,
  }[period];
};
const columns = (name, sum, col, filter = 'true') => PERIODS.map((p) =>
  `COALESCE(${sum} FILTER (WHERE ${filter} AND ${when(p, col)}),0)::int AS ${name}_${p}`).join(',');
// მგზავრობის ღირებულება, საიდანაც მოსაკრებელი ითვლება (ძველი გაუქმების საფასურის გარეშე, ფასდაკლებამდე).
const TRIPS = `${columns('trips', 'count(*)', 'finished_at')}, ${columns('turnover', 'sum(price - debt + discount)', 'finished_at')}`;
const FEES = columns('fee', '-sum(amount)', 'created_at', `kind='commission'`);
const DONE = `status='completed' AND finished_at > now() - interval '33 days'`;
const RECENT = `created_at > now() - interval '33 days'`;

export const GET = route(async ({ req }) => {
  await requireAdmin(req);
  const s = await getSettings();
  const due = dueOf(s);
  const [trips] = await q(`SELECT ${TRIPS} FROM orders WHERE ${DONE}`);
  const [money] = await q(`SELECT ${FEES}, ${columns('paid', 'sum(amount)', 'created_at', `kind='payment' AND amount > 0`)} FROM ledger WHERE ${RECENT}`);
  const byDriver = await q(`WITH t AS (SELECT driver_id, ${TRIPS} FROM orders WHERE ${DONE} GROUP BY driver_id),
      f AS (SELECT driver_id, ${FEES} FROM ledger WHERE ${RECENT} GROUP BY driver_id)
    SELECT d.id, d.name, d.car, d.plate, t.*, f.* FROM drivers d
    LEFT JOIN t ON t.driver_id=d.id LEFT JOIN f ON f.driver_id=d.id
    WHERE t.driver_id IS NOT NULL OR f.driver_id IS NOT NULL`);
  const [balances] = await q(`SELECT COALESCE(-sum(balance) FILTER (WHERE balance < 0),0)::int AS owed,
    COALESCE(sum(balance) FILTER (WHERE balance > 0),0)::int AS credit FROM drivers`);
  const drivers = await q('SELECT id,name,balance FROM drivers WHERE balance > 0 ORDER BY balance DESC LIMIT 500');
  const entries = await q(`SELECT l.id,l.amount,l.kind,l.note,d.id AS driver_id,d.name,
      to_char(l.created_at AT TIME ZONE 'Asia/Tbilisi','DD.MM HH24:MI') AS at
    FROM ledger l JOIN drivers d ON d.id=l.driver_id ORDER BY l.id DESC LIMIT 80`);
  return {
    sums: { ...trips, ...money }, byDriver: byDriver.map(({ driver_id, ...d }) => d), ...balances, drivers, entries,
    percent: Number(s.commission_percent) || 0, payDay: due.day, payHour: due.hour,
  };
});
