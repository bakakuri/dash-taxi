import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { words, matches } from '@/lib/search';
import { phone } from '@/lib/validate';

const SUMS = `count(*)::int AS orders, count(*) FILTER (WHERE o.status='completed')::int AS completed,
  count(*) FILTER (WHERE o.status='cancelled' AND o.cancelled_by IN ('passenger','noshow'))::int AS cancelled,
  COALESCE(sum(o.price) FILTER (WHERE o.status='completed'),0)::int AS spent, max(o.created_at) AS last_at,
  round(avg(o.passenger_rating),1)::float AS rating`;

// მგზავრი ნომრით გაირჩევა. ?phone= ერთის ბარათი, თორემ სია (ბოლო შეკვეთის მიხედვით).
export const GET = route(async ({ req, query }) => {
  await requireStaff(req);
  // „+“ მისამართში ჰარად იკითხება.
  const asked = query.get('phone')?.trim();
  if (asked) {
    const tel = phone(asked.startsWith('995') ? `+${asked}` : asked);
    const [sums] = await q(`SELECT ${SUMS} FROM orders o WHERE o.customer_phone=$1`, [tel]);
    const orders = await q(`SELECT id,status,price,from_label,from_lat,from_lon,to_label,to_lat,to_lon,kind,tariff,customer_name,created_at
      FROM orders WHERE customer_phone=$1 ORDER BY id DESC LIMIT 30`, [tel]);
    const [note] = await q('SELECT note FROM passengers WHERE phone=$1', [tel]);
    const [block] = await q('SELECT reason FROM blocked_phones WHERE phone=$1', [tel]);
    if (!orders.length && !note && !block) fail(404, 'ამ ნომრიდან შეკვეთა არ ყოფილა');
    return { phone: tel, name: orders[0]?.customer_name ?? '', ...sums, note: note?.note ?? '', blocked: block ? (block.reason || true) : false, list: orders };
  }
  const find = words(query.get('q'));
  const passengers = await q(`WITH recent AS (
      SELECT customer_phone, max(id) AS last FROM orders o
      WHERE ${matches(`concat_ws(' ', o.customer_name, o.customer_phone)`)} GROUP BY customer_phone ORDER BY last DESC LIMIT 100
    )
    SELECT r.customer_phone AS phone, (SELECT customer_name FROM orders WHERE id=r.last) AS name, ${SUMS},
      EXISTS (SELECT 1 FROM blocked_phones b WHERE b.phone=r.customer_phone) AS blocked
    FROM recent r JOIN orders o ON o.customer_phone=r.customer_phone
    GROUP BY r.customer_phone, r.last ORDER BY r.last DESC`, [find]);
  return { passengers };
});
