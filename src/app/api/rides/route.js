import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { currentPassenger } from '@/lib/auth';
import { upcomingRides, bookRide, closeRides } from '@/lib/rides';

export const GET = route(async () => {
  await closeRides();
  return { rides: await upcomingRides() };
});
export const POST = route(async ({ req, body }) => {
  rateLimit(`ride:${clientIp(req)}`, 60, 10 * 60_000);
  rateLimit(`ride:${String(body.phone).replace(/\D/g, '').slice(-9)}`, 6, 10 * 60_000);
  const me = await currentPassenger(req);
  if (!me) fail(401, 'შეკვეთისთვის საჭიროა რეგისტრაცია');
  // ერთი ანგარიში სხვადასხვა ნომრით რეისს ყალბი ჯავშნებით ვერ აავსებს.
  rateLimit(`ride:acct:${me.uid}`, 8, 3600_000);
  return bookRide(body);
});
