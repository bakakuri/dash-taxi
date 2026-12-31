import { q } from '@/lib/db';
import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { safeEqual, startSession, checkPassword } from '@/lib/auth';

// სახელის გარეშე: ადმინის პაროლი. სახელით: დისპეტჩერი.
export const POST = route(async ({ req, body }) => {
  rateLimit(`admin:${clientIp(req)}`, 8, 15 * 60_000);
  const password = String(body.password ?? '').slice(0, 200);
  const name = String(body.name ?? '').trim();
  if (name) {
    const [t] = await q('SELECT id,password FROM staff WHERE lower(name)=lower($1)', [name.slice(0, 40)]);
    if (!t || !(await checkPassword(password, t.password))) fail(401, 'სახელი ან პაროლი არასწორია');
    return startSession('dispatcher', null, t.id);
  }
  const expected = process.env.ADMIN_PASSWORD || '';
  if (expected.length < 10) fail(503, 'ADMIN_PASSWORD არ არის დაყენებული (მინ. 10 სიმბოლო)');
  if (!safeEqual(password, expected)) fail(401, 'პაროლი არასწორია');
  return startSession('admin');
});
