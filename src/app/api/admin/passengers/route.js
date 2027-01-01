import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { words, matches } from '@/lib/search';
import { phone } from '@/lib/validate';

const SUMS = `count(o.id)::int AS orders, count(*) FILTER (WHERE o.status='completed')::int AS completed,
  count(*) FILTER (WHERE o.status='cancelled' AND o.cancelled_by IN ('passenger','noshow'))::int AS cancelled,
  COALESCE(sum(o.price) FILTER (WHERE o.status='completed'),0)::int AS spent,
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
    const [me] = await q('SELECT uid, name, note, pin IS NOT NULL AS registered FROM passengers WHERE phone=$1', [tel]);
    const [block] = await q('SELECT reason FROM blocked_phones WHERE phone=$1', [tel]);
    if (!me && !block) fail(404, 'ამ ნომრიდან შეკვეთა არ ყოფილა');
    return { phone: tel, uid: me?.uid ?? null, registered: !!me?.registered, name: me?.name || orders[0]?.customer_name || '', ...sums,
      note: me?.note ?? '', blocked: block ? (block.reason || true) : false, list: orders };
  }
  // სია: შეკვეთის მქონენიც და მხოლოდ დარეგისტრირებულებიც, ბოლო აქტივობის მიხედვით.
  const find = words(query.get('q'));
  const passengers = await q(`WITH recent AS (
      SELECT p.phone, p.uid, p.name, p.pin IS NOT NULL AS registered,
        GREATEST(p.registered_at, (SELECT created_at FROM orders WHERE customer_phone=p.phone ORDER BY id DESC LIMIT 1)) AS last_at
      FROM passengers p
      WHERE (p.pin IS NOT NULL OR EXISTS (SELECT 1 FROM orders WHERE customer_phone=p.phone))
        AND ${matches(`concat_ws(' ', 'ID', p.uid, p.name, p.phone, (SELECT string_agg(DISTINCT customer_name, ' ') FROM orders WHERE customer_phone=p.phone))`)}
      ORDER BY last_at DESC LIMIT 100
    )
    SELECT r.phone, r.uid, r.registered, r.last_at,
      COALESCE(NULLIF(r.name, ''), (SELECT customer_name FROM orders WHERE customer_phone=r.phone ORDER BY id DESC LIMIT 1)) AS name, ${SUMS},
      EXISTS (SELECT 1 FROM blocked_phones b WHERE b.phone=r.phone) AS blocked
    FROM recent r LEFT JOIN orders o ON o.customer_phone=r.phone
    GROUP BY r.phone, r.uid, r.name, r.registered, r.last_at ORDER BY r.last_at DESC`, [find]);
  return { passengers };
});
