import { q, expireOrders } from '@/lib/db';
import { route, fail } from '@/lib/http';

export const GET = route(async ({ params }) => {
  await expireOrders();
  const [o] = await q(
    `SELECT o.status, o.kind, o.scheduled_at, o.stops, o.comment, o.share_token, o.discount,
            (o.company_id IS NOT NULL) AS invoice,
            (SELECT count(*)::int FROM messages m WHERE m.order_id=o.id AND m.sender='driver') AS messages,
            o.tariff, t.name AS tariff_name, o.price, o.rating,
            o.from_label, o.from_lat, o.from_lon, o.to_label, o.to_lat, o.to_lon,
            d.name AS driver_name, d.phone AS driver_phone, d.car, d.plate,
            CASE WHEN o.status IN ('assigned','arrived','ongoing') THEN d.lat END AS driver_lat,
            CASE WHEN o.status IN ('assigned','arrived','ongoing') THEN d.lon END AS driver_lon
     FROM orders o JOIN tariffs t ON t.id=o.tariff LEFT JOIN drivers d ON d.id=o.driver_id
     WHERE o.token=$1`, [params.token]);
  if (!o) fail(404, 'შეკვეთა ვერ მოიძებნა');
  if (!['assigned', 'arrived', 'ongoing'].includes(o.status)) delete o.driver_phone;
  return o;
});
