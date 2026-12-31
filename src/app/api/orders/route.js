import { route, rateLimit, clientIp } from '@/lib/http';
import { createOrder } from '@/lib/orders';

export const POST = route(async ({ req, body }) => {
  rateLimit(`order:${clientIp(req)}`, 6, 10 * 60_000);
  const { token } = await createOrder(body);
  return { token };
});
