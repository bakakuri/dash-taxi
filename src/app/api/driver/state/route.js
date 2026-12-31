import { q, expireOrders } from '@/lib/db';
import { route } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { CAN_SERVE } from '@/lib/pricing';
import { awayKm, maxRadius, stageRadius } from '@/lib/dispatch';
import { getSettings } from '@/lib/settings';

const FIELDS = `id,status,kind,tariff,price,distance_m,stops,comment,details,scheduled_at,
  (company_id IS NOT NULL) AS invoice,from_label,from_lat,from_lon,to_label,to_lat,to_lon`;
// მგზავრის საშუალო შეფასება მძღოლებისგან
const PASSENGER = `(SELECT round(avg(p.passenger_rating),1)::float FROM orders p WHERE p.customer_phone=o.customer_phone)`;

export const GET = route(async ({ req }) => {
  const d = await requireDriver(req);
  await expireOrders();
  const me = { name: d.name, car: d.car, plate: d.plate, class: d.class, status: d.status, online: d.online, located: d.lat != null };
  const docs = (await q('SELECT kind FROM driver_docs WHERE driver_id=$1', [d.id])).map((r) => r.kind);
  if (d.status !== 'approved') return { me, docs, order: null, available: [], trips: [], rating: null };
  const [order] = await q(
    `SELECT ${FIELDS},customer_name,customer_phone, ${PASSENGER} AS passenger,
       (SELECT count(*)::int FROM messages m WHERE m.order_id=o.id AND m.sender='passenger') AS messages
     FROM orders o WHERE driver_id=$1 AND status IN ('assigned','arrived','ongoing')`, [d.id]);
  let available = [];
  if (!order && d.online && d.lat != null) {
    // მგზავრის სახელი და ნომერი მხოლოდ შეკვეთის აღების შემდეგ ჩანს.
    available = await q(`SELECT ${FIELDS}, away_km, ${PASSENGER} AS passenger
       FROM (SELECT *, ${awayKm('$2', '$3')} AS away_km FROM orders WHERE status='searching' AND tariff = ANY($1)) o
       WHERE away_km <= ${stageRadius('$4')} ORDER BY away_km, created_at LIMIT 20`,
      [CAN_SERVE[d.class], d.lat, d.lon, maxRadius(await getSettings())]);
    available = available.map(({ details, comment, ...o }) => ({ ...o, hours: details.hours }));
  }
  const day = `(finished_at AT TIME ZONE 'Asia/Tbilisi')::date`, now = `(now() AT TIME ZONE 'Asia/Tbilisi')::date`;
  const [sums] = await q(
    `SELECT count(*) FILTER (WHERE ${day} = ${now})::int AS count,
            COALESCE(sum(price) FILTER (WHERE ${day} = ${now}),0)::int AS sum,
            COALESCE(sum(price) FILTER (WHERE ${day} > ${now} - 7),0)::int AS week,
            COALESCE(sum(price) FILTER (WHERE ${day} > ${now} - 30),0)::int AS month
     FROM orders WHERE driver_id=$1 AND status='completed' AND finished_at > now() - interval '32 days'`, [d.id]);
  const trips = await q(
    `SELECT id,price,from_label,to_label,to_char(finished_at AT TIME ZONE 'Asia/Tbilisi','DD.MM HH24:MI') AS at
     FROM orders WHERE driver_id=$1 AND status='completed' ORDER BY finished_at DESC LIMIT 20`, [d.id]);
  const [{ rating }] = await q('SELECT round(avg(rating),2)::float AS rating FROM orders WHERE driver_id=$1 AND rating IS NOT NULL', [d.id]);
  const [{ balance }] = await q('SELECT COALESCE(sum(amount),0)::int AS balance FROM ledger WHERE driver_id=$1', [d.id]);
  return { me, docs, order: order ?? null, available, today: sums, trips, rating, balance };
});
