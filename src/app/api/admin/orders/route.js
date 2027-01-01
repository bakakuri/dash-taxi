import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { words, matches, ORDER_TEXT } from '@/lib/search';

const STATES = {
  all: 'true',
  completed: `o.status='completed'`,
  cancelled: `o.status IN ('cancelled','expired')`,
};
const DAY = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const PAGE = 50;

// შეკვეთების ისტორია: სტატუსით, თარიღებით (თბილისის დროით) და ძებნით. before = წინა გვერდის ბოლო №.
export const GET = route(async ({ req, query }) => {
  const staff = await requireStaff(req);
  const state = query.get('state');
  const where = [Object.hasOwn(STATES, state) ? STATES[state] : STATES.all], args = [];
  const add = (value, sql) => { args.push(value); where.push(sql(`$${args.length}`)); };
  const day = `(o.created_at AT TIME ZONE 'Asia/Tbilisi')::date`;
  const date = (key, op) => {
    const v = query.get(key);
    if (DAY.test(v ?? '') && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v) add(v, (p) => `${day} ${op} ${p}::date`);
  };
  date('from', '>=');
  date('to', '<=');
  const find = words(query.get('q'));
  if (find.length) add(find, (p) => matches(ORDER_TEXT, p));

  // ჯამი მთელ შერჩევაზეა და არა მხოლოდ ნაჩვენებ გვერდზე.
  const [total] = await q(`SELECT count(*)::int AS count, count(*) FILTER (WHERE status='completed')::int AS completed,
      COALESCE(sum(price) FILTER (WHERE status='completed'),0)::bigint::text AS turnover FROM orders o WHERE ${where.join(' AND ')}`, args);
  total.turnover = Number(total.turnover);
  if (staff.role !== 'admin') delete total.turnover;

  const before = Number(query.get('before'));
  if (Number.isInteger(before) && before > 0 && before < 2_000_000_000) add(before, (p) => `o.id < ${p}`);
  const limit = query.get('all') === '1' ? 2000 : PAGE;
  const orders = await q(`SELECT o.id,o.status,o.kind,o.price,o.cancelled_by,o.from_label,o.to_label,o.customer_name,o.customer_phone,
      (SELECT y.uid FROM passengers y WHERE y.phone=o.customer_phone) AS uid,
      o.created_at,o.scheduled_at,o.rating, d.name AS driver_name
    FROM orders o LEFT JOIN drivers d ON d.id=o.driver_id WHERE ${where.join(' AND ')} ORDER BY o.id DESC LIMIT ${limit + 1}`, args);
  return { orders: orders.slice(0, limit), more: orders.length > limit, total };
});
