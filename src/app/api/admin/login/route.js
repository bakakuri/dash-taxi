import { q } from '@/lib/db';
import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { safeEqual, startSession, checkPassword } from '@/lib/auth';
import { hasTotp, useCode, logLogin } from '@/lib/security';

// სახელის გარეშე: ადმინის პაროლი (და კოდი, თუ ჩართულია). სახელით: დისპეტჩერი.
export const POST = route(async ({ req, body }) => {
  rateLimit(`admin:${clientIp(req)}`, 8, 15 * 60_000);
  const password = String(body.password ?? '').slice(0, 200);
  const name = String(body.name ?? '').trim().slice(0, 40);
  const deny = async (note, message, extra) => { await logLogin(req, { ok: false, name, note }); fail(401, message, extra); };
  const seen = (session) => logLogin(req, { ok: true, name, session });
  if (name) {
    const [t] = await q('SELECT id,password FROM staff WHERE lower(name)=lower($1)', [name]);
    if (!t || !(await checkPassword(password, t.password))) await deny('პაროლი', 'სახელი ან პაროლი არასწორია');
    return startSession('dispatcher', null, t.id, null, seen);
  }
  const expected = process.env.ADMIN_PASSWORD || '';
  if (expected.length < 10) fail(503, 'ADMIN_PASSWORD არ არის დაყენებული (მინ. 10 სიმბოლო)');
  if (!safeEqual(password, expected)) await deny('პაროლი', 'პაროლი არასწორია');
  if (await hasTotp()) {
    if (!body.code) fail(401, 'ჩაწერე კოდი ტელეფონის აპიდან', { needCode: true });
    // საერთო ზღვარი: ვინც პაროლი იცის, კოდს ბევრი მისამართიდან ვერ გამოიცნობს.
    rateLimit('totp', 30, 15 * 60_000);
    if (!(await useCode('admin_totp', body.code))) await deny('კოდი', 'კოდი არასწორია', { needCode: true });
  }
  return startSession('admin', null, null, null, seen);
});
