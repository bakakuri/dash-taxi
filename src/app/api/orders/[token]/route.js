import { q } from '@/lib/db';
import { tick } from '@/lib/dispatch';
import { getSettings } from '@/lib/settings';
import { route, fail } from '@/lib/http';
import { visibleTo, unreadSql } from '@/lib/support';
import { arrivalMin } from '@/lib/trip';

export const GET = route(async ({ params }) => {
  await tick();
  const s = await getSettings();
  const [o] = await q(
    `SELECT o.status, o.kind, o.scheduled_at, o.stops, o.comment, o.share_token, o.discount, o.queued, o.wait_fee, o.debt, o.surge, o.night, o.cancelled_by,
            EXTRACT(EPOCH FROM now() - GREATEST(o.arrived_at, o.scheduled_at))::int AS waited,
            o.arrived_far,
            (o.company_id IS NULL AND ((o.status='arrived' AND NOT o.arrived_far) OR (o.status='assigned' AND NOT o.queued
               AND o.accepted_at < now() - make_interval(mins => $2::int)))) AS charged,
            (o.company_id IS NOT NULL) AS invoice,
            (SELECT count(*)::int FROM messages m WHERE m.order_id=o.id AND m.sender='driver') AS messages,
            o.tariff, t.name AS tariff_name, o.price, o.rating, o.details->>'hours' AS hours,
            o.id, (SELECT count(*)::int FROM reports r WHERE r.order_id=o.id AND r.author='passenger') AS reports,
            o.from_label, o.from_lat, o.from_lon, o.to_label, o.to_lat, o.to_lon, o.extras,
            d.name AS driver_name, d.phone AS driver_phone, d.car, d.plate,
            (SELECT round(avg(x.rating),1)::float FROM orders x WHERE x.driver_id=d.id AND x.rating IS NOT NULL) AS driver_rating,
            o.driver_id, (o.status='assigned' AND d.seen_at > now() - interval '2 minutes'
               AND (o.scheduled_at IS NULL OR o.scheduled_at <= now())) AS located,
            CASE WHEN o.status IN ('assigned','arrived','ongoing') THEN d.lat END AS driver_lat,
            CASE WHEN o.status IN ('assigned','arrived','ongoing') THEN d.lon END AS driver_lon
     FROM orders o JOIN tariffs t ON t.id=o.tariff LEFT JOIN drivers d ON d.id=o.driver_id
     WHERE o.token=$1`, [params.token, Number(s.cancel_free_min) || 0]);
  if (!o) fail(404, 'შეკვეთა ვერ მოიძებნა');
  if (!['assigned', 'arrived', 'ongoing'].includes(o.status)) delete o.driver_phone;
  // რა დაჯდება ახლა გაუქმება და როგორ ითვლება ლოდინი.
  o.cancel_fee = o.charged ? Number(s.cancel_fee) || 0 : 0;
  o.wait = o.status === 'arrived' && !o.arrived_far && o.kind !== 'hourly' && Number(s.wait_per_min)
    ? { waited: Math.max(0, o.waited ?? 0), free: Number(s.wait_free_min) || 0, perMin: Number(s.wait_per_min) } : null;
  o.eta = o.located && o.driver_lat != null ? await arrivalMin(o) : null;
  delete o.charged; delete o.waited; delete o.arrived_far; delete o.located; delete o.driver_id;
  o.support = await q(`SELECT r.id, r.kind, r.resolved_at IS NOT NULL AS closed, CASE WHEN r.author='passenger' THEN r.body END AS body,
      ${unreadSql('passenger')} AS unread
    FROM reports r WHERE r.order_id=$1 AND ${visibleTo('passenger')} ORDER BY r.id`, [o.id]);
  delete o.id;
  return o;
});
