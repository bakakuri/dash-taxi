import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { safeEqual, startSession } from '@/lib/auth';

export const POST = route(async ({ req, body }) => {
  rateLimit(`admin:${clientIp(req)}`, 8, 15 * 60_000);
  const expected = process.env.ADMIN_PASSWORD || '';
  if (expected.length < 10) fail(503, 'ADMIN_PASSWORD არ არის დაყენებული (მინ. 10 სიმბოლო)');
  if (!safeEqual(String(body.password ?? ''), expected)) fail(401, 'პაროლი არასწორია');
  return startSession('admin');
});
