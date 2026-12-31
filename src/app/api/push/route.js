import { q } from '@/lib/db';
import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { vapid, subscribe } from '@/lib/push';

export const GET = route(async () => ({ key: (await vapid()).publicKey }));

// ვის ეკუთვნის გამოწერა: შესულ მძღოლს, შეკვეთის ბმულის ან რეისის ჯავშნის მფლობელს.
export const POST = route(async ({ req, body }) => {
  rateLimit(`push:${clientIp(req)}`, 60, 10 * 60_000);
  let target;
  if (body.order) {
    const [o] = await q(`SELECT id FROM orders WHERE token=$1 AND status IN ('scheduled','searching','assigned','arrived','ongoing')`, [String(body.order)]);
    target = { order: (o || fail(404, 'შეკვეთა ვერ მოიძებნა')).id };
  } else if (body.booking) {
    const [b] = await q('SELECT id FROM ride_bookings WHERE token=$1 AND cancelled_at IS NULL', [String(body.booking)]);
    target = { booking: (b || fail(404, 'ჯავშანი ვერ მოიძებნა')).id };
  } else {
    const d = await requireDriver(req);
    if (d.status !== 'approved') fail(403, 'ანგარიში ჯერ არ არის დადასტურებული');
    target = { driver: d.id };
  }
  await subscribe(body.subscription, target, body.lang);
});
