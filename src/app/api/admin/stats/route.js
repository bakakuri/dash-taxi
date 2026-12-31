import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';

// ბოლო 30 დღე. დრო თბილისისაა; წინასწარი შეკვეთა ითვლება დანიშნულ საათში.
const WHEN = `(COALESCE(scheduled_at, created_at) AT TIME ZONE 'Asia/Tbilisi')`;
const SINCE = `created_at > now() - interval '30 days'`;
// „უპასუხო“: მძღოლი ვერ მოიძებნა, ან მგზავრმა აღებამდე გააუქმა.
const UNANSWERED = `(status='expired' OR (status='cancelled' AND cancelled_by='passenger' AND accepted_at IS NULL))`;

export const GET = route(async ({ req }) => {
  await requireAdmin(req);
  const [totals] = await q(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE status='completed')::int AS completed,
      count(*) FILTER (WHERE status='expired')::int AS expired,
      count(*) FILTER (WHERE status='cancelled' AND cancelled_by='passenger' AND accepted_at IS NULL)::int AS left_waiting,
      count(*) FILTER (WHERE status='cancelled' AND cancelled_by='passenger' AND accepted_at IS NOT NULL)::int AS left_driver,
      count(*) FILTER (WHERE status='cancelled' AND cancelled_by='admin')::int AS by_admin,
      count(*) FILTER (WHERE status='cancelled' AND cancelled_by='noshow')::int AS noshow,
      round(avg(EXTRACT(EPOCH FROM accepted_at - created_at)) FILTER (WHERE accepted_at IS NOT NULL AND scheduled_at IS NULL))::int AS accept_seconds
    FROM orders WHERE ${SINCE}`);
  const group = (part) => q(`SELECT EXTRACT(${part} FROM ${WHEN})::int AS key, count(*)::int AS orders,
      count(*) FILTER (WHERE ${UNANSWERED})::int AS unanswered FROM orders WHERE ${SINCE} GROUP BY 1 ORDER BY 1`);
  const [rides] = await q(`SELECT count(DISTINCT r.id)::int AS rides, COALESCE(sum(b.seats),0)::int AS seats
    FROM rides r LEFT JOIN ride_bookings b ON b.ride_id=r.id AND b.cancelled_at IS NULL
    WHERE r.status='done' AND r.departs_at > now() - interval '30 days'`);
  return { totals, hours: await group('HOUR'), weekdays: await group('ISODOW'), rides };
});
