import { route, rateLimit, clientIp } from '@/lib/http';
import { createOrder } from '@/lib/orders';

export const POST = route(async ({ req, body }) => {
  // მობილური ოპერატორები ბევრ მომხმარებელს ერთ IP-ს აძლევენ, ამიტომ მკაცრი ლიმიტი ნომერზეა.
  rateLimit(`order:${clientIp(req)}`, 200, 10 * 60_000);
  rateLimit(`order:${String(body.phone).replace(/\D/g, '').slice(-9)}`, 6, 10 * 60_000);
  // კომპანიის კოდის გამოცნობა იზღუდება.
  if (body.companyCode) rateLimit(`company:${clientIp(req)}`, 30, 3600_000);
  const { token } = await createOrder(body);
  return { token };
});
