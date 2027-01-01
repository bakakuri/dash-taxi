import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { tick } from '@/lib/dispatch';
import { overdueSql, dueOf } from '@/lib/money';

// მოსაკრებელი: ყველა მძღოლი, ბოლო სრული გასწორების შემდეგ ნამუშევარი და გადასახდელი.
export const GET = route(async ({ req }) => {
  await requireAdmin(req);
  await tick(); // გასული რეისების მოსაკრებელი აქ უკვე უნდა ჩანდეს
  const s = await getSettings(), due = dueOf(s);
  const drivers = await q(`SELECT d.id, d.name, d.phone, d.plate, d.status, d.balance,
      CASE WHEN d.balance < 0 THEN ${overdueSql('d.id', due)} ELSE 0 END AS overdue,
      to_char(d.settled_at AT TIME ZONE 'Asia/Tbilisi','DD.MM') AS paid_at,
      w.trips + r.trips AS trips, (w.earned + r.earned)::int AS earned
    FROM drivers d
    CROSS JOIN LATERAL (SELECT count(*)::int AS trips, COALESCE(sum(price - debt + discount),0) AS earned FROM orders
      WHERE driver_id=d.id AND status='completed' AND finished_at > COALESCE(d.settled_at,'-infinity')) w
    CROSS JOIN LATERAL (SELECT count(DISTINCT x.id)::int AS trips, COALESCE(sum(x.price * b.seats),0) AS earned FROM rides x
      JOIN ride_bookings b ON b.ride_id=x.id AND b.cancelled_at IS NULL
      WHERE x.driver_id=d.id AND x.status='done' AND x.departs_at > COALESCE(d.settled_at - interval '1 hour','-infinity')) r
    ORDER BY overdue DESC, d.balance, d.name`);
  return { drivers, percent: Number(s.commission_percent) || 0, ridePercent: Number(s.ride_commission_percent) || 0, ...due };
});
