import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { createOrder } from '@/lib/orders';
import { currentPassenger } from '@/lib/auth';

export const POST = route(async ({ req, body }) => {
  // მობილური ოპერატორები ბევრ მომხმარებელს ერთ IP-ს აძლევენ, ამიტომ მკაცრი ლიმიტი ნომერზეა.
  rateLimit(`order:${clientIp(req)}`, 200, 10 * 60_000);
  rateLimit(`order:${String(body.phone).replace(/\D/g, '').slice(-9)}`, 6, 10 * 60_000);
  // კომპანიის კოდის გამოცნობა იზღუდება.
  if (body.companyCode) rateLimit(`company:${clientIp(req)}`, 30, 3600_000);
  const me = await currentPassenger(req);
  if (!me && req.headers.get('user-agent')?.includes('DashClient')) fail(401, 'შეკვეთისთვის საჭიროა რეგისტრაცია');
  const { token } = await createOrder(body, { account: me?.uid });
  return { token };
});
