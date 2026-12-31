import { q, expireOrders } from '@/lib/db';
import { route } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { CAN_SERVE } from '@/lib/pricing';
import { straightKm } from '@/lib/geo';

export const GET = route(async ({ req }) => {
  const d = await requireDriver(req);
  await expireOrders();
  const me = { name: d.name, car: d.car, plate: d.plate, class: d.class, status: d.status, online: d.online };
  if (d.status !== 'approved') return { me, order: null, available: [], today: { count: 0, sum: 0 }, trips: [], rating: null };
  const [order] = await q(
    `SELECT id,status,tariff,price,distance_m,from_label,from_lat,from_lon,to_label,to_lat,to_lon,customer_name,customer_phone
     FROM orders WHERE driver_id=$1 AND status IN ('assigned','arrived','ongoing')`, [d.id]);
  let available = [];
  if (!order && d.online) {
    // მგზავრის სახელი და ნომერი მხოლოდ შეკვეთის აღების შემდეგ ჩანს.
    available = await q(
      `SELECT id,tariff,price,distance_m,from_label,from_lat,from_lon,to_label,to_lat,to_lon FROM orders
       WHERE status='searching' AND tariff = ANY($1) ORDER BY created_at LIMIT 20`, [CAN_SERVE[d.class]]);
    available = available.map((o) => ({ ...o,
      away_km: d.lat == null ? null : straightKm(d, { lat: o.from_lat, lon: o.from_lon }) }))
      .sort((a, b) => (a.away_km ?? 0) - (b.away_km ?? 0));
  }
  const [today] = await q(
    `SELECT count(*)::int AS count, COALESCE(sum(price),0)::int AS sum FROM orders
     WHERE driver_id=$1 AND status='completed'
       AND (finished_at AT TIME ZONE 'Asia/Tbilisi')::date = (now() AT TIME ZONE 'Asia/Tbilisi')::date`, [d.id]);
  const trips = await q(
    `SELECT id,price,from_label,to_label,to_char(finished_at AT TIME ZONE 'Asia/Tbilisi','DD.MM HH24:MI') AS at
     FROM orders WHERE driver_id=$1 AND status='completed' ORDER BY finished_at DESC LIMIT 20`, [d.id]);
  const [{ rating }] = await q('SELECT round(avg(rating),2)::float AS rating FROM orders WHERE driver_id=$1', [d.id]);
  return { me, order: order ?? null, available, today, trips, rating };
});
