import { dispatch } from '@/lib/dispatch';
import { rowId } from '@/lib/validate';
import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { directions } from '@/lib/geo';

export const POST = route(async ({ req, params }) => {
  await requireStaff(req);
  const rows = await q(`UPDATE orders SET status='cancelled', cancelled_by='admin', finished_at=now()
    WHERE id=$1 AND status IN ('scheduled','searching','assigned','arrived','ongoing') RETURNING id`, [rowId(params.id)]);
  if (!rows.length) fail(409, 'შეკვეთა უკვე დასრულებულია');
  await dispatch(true);
});

// ერთი შეკვეთის სრული ბარათი.
export const GET = route(async ({ req, params }) => {
  const staff = await requireStaff(req);
  const id = rowId(params.id);
  const [o] = await q(`SELECT o.*, t.name AS tariff_name, d.name AS driver_name, d.phone AS driver_phone, d.car, d.plate,
      c.name AS company, ofd.name AS offered_name, cardinality(o.declined) AS declines,
      (SELECT y.uid FROM passengers y WHERE y.phone=o.customer_phone) AS uid,
      CASE WHEN o.status IN ('assigned','arrived','ongoing') THEN d.lat END AS driver_lat,
      CASE WHEN o.status IN ('assigned','arrived','ongoing') THEN d.lon END AS driver_lon
    FROM orders o JOIN tariffs t ON t.id=o.tariff LEFT JOIN drivers d ON d.id=o.driver_id
    LEFT JOIN companies c ON c.id=o.company_id LEFT JOIN drivers ofd ON ofd.id=o.offered_to AND o.status='searching'
    WHERE o.id=$1`, [id]);
  if (!o) fail(404, 'შეკვეთა ვერ მოიძებნა');
  delete o.declined;
  const messages = await q('SELECT sender, body, created_at FROM messages WHERE order_id=$1 ORDER BY id', [id]);
  const reports = await q('SELECT id,kind,body,author,resolved_at,created_at FROM reports WHERE order_id=$1 ORDER BY id', [id]);
  // ფული მხოლოდ ადმინს.
  const money = staff.role === 'admin' ? await q('SELECT amount, kind, note FROM ledger WHERE order_id=$1 ORDER BY id', [id]) : [];
  const points = [{ lat: o.from_lat, lon: o.from_lon }, ...o.stops, { lat: o.to_lat, lon: o.to_lon }];
  const path = o.kind === 'hourly' ? [] : await directions(...points).then((r) => r.path).catch(() => []);
  return { order: o, messages, reports, money, path };
});
