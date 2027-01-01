import { q } from '@/lib/db';
import { route, fail, rateLimit } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { rowId, text } from '@/lib/validate';
import { visibleTo, unreadSql } from '@/lib/support';

// მძღოლის საჩივრები და შეკვეთები, რომლებზეც შეუძლია ახლის დაწერა.
export const GET = route(async ({ req }) => {
  const d = await requireDriver(req);
  return {
    threads: await q(`SELECT r.id, r.kind, r.order_id, r.resolved_at IS NOT NULL AS closed, r.created_at, o.from_label, o.to_label,
        CASE WHEN r.author='driver' THEN r.body END AS body, ${unreadSql('driver')} AS unread
      FROM reports r JOIN orders o ON o.id=r.order_id WHERE r.driver_id=$1 AND ${visibleTo('driver')}
      ORDER BY (r.resolved_at IS NULL) DESC, r.id DESC LIMIT 30`, [d.id]),
    orders: await q(`SELECT id, from_label, to_label, to_char(created_at AT TIME ZONE 'Asia/Tbilisi','DD.MM HH24:MI') AS at
      FROM orders WHERE driver_id=$1 ORDER BY id DESC LIMIT 20`, [d.id]),
  };
});

export const POST = route(async ({ req, body }) => {
  const d = await requireDriver(req);
  rateLimit(`report:driver:${d.id}`, 10, 60 * 60_000);
  if (!['lost', 'complaint', 'other'].includes(body.kind)) fail(400, 'აირჩიე ტიპი');
  const rows = await q(`INSERT INTO reports (order_id,driver_id,author,kind,body)
    SELECT o.id, $2, 'driver', $3, $4 FROM orders o WHERE o.id=$1 AND o.driver_id=$2
      AND (SELECT count(*) FROM reports r WHERE r.order_id=o.id AND r.author='driver') < 3 RETURNING id`,
  [rowId(body.order_id), d.id, body.kind, text(body.body, 'შეტყობინება', 1000, 5)]);
  if (!rows.length) fail(409, 'ამ შეკვეთაზე შეტყობინება ვერ გაიგზავნა');
  return { id: rows[0].id };
});
