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
  if (!await currentPassenger(req)) fail(401, 'შეკვეთისთვის საჭიროა რეგისტრაცია');
  return bookRide(body);
});
