import { route, rateLimit, clientIp } from '@/lib/http';
import { quote } from '@/lib/trip';

export const POST = route(async ({ req, body }) => {
  rateLimit(`quote:${clientIp(req)}`, 600, 60_000);
  return quote(body);
});
