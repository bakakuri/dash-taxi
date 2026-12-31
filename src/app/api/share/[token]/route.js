import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';

// ახლობლისთვის გასაზიარებელი ხედი: ტელეფონები, ფასი და მართვის ღილაკები არ ჩანს.
export const GET = route(async ({ params }) => {
  const [o] = await q(
    `SELECT o.status, o.kind, o.from_label, o.from_lat, o.from_lon, o.to_label, o.to_lat, o.to_lon, o.stops,
            split_part(d.name,' ',1) AS driver_name, d.car, d.plate,
            CASE WHEN o.status IN ('assigned','arrived','ongoing') THEN d.lat END AS driver_lat,
            CASE WHEN o.status IN ('assigned','arrived','ongoing') THEN d.lon END AS driver_lon
     FROM orders o LEFT JOIN drivers d ON d.id=o.driver_id
     WHERE o.share_token=$1 AND (o.finished_at IS NULL OR o.finished_at > now() - interval '2 hours')`, [params.token]);
  if (!o) fail(404, 'ბმული აღარ მოქმედებს');
  return o;
});
