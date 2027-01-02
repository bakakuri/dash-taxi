import { q } from '@/lib/db';
import { route, rateLimit, fail } from '@/lib/http';
import { requireAdmin, safeEqual } from '@/lib/auth';
import { hasTotp, useCode, saveSecret } from '@/lib/security';
import { newSecret } from '@/lib/totp';

export const GET = route(async ({ req }) => {
  await requireAdmin(req);
  return {
    totp: await hasTotp(),
    logins: await q(`SELECT id,ok,name,note,ip,device, to_char(at AT TIME ZONE 'Asia/Tbilisi','DD.MM HH24:MI') AS at
      FROM admin_logins ORDER BY id DESC LIMIT 30`),
  };
});

// კოდის ჩართვა ორ ნაბიჯად: ჯერ გასაღები, მერე პირველი კოდით დადასტურება (რომ არ ჩაიკეტო).
export const POST = route(async ({ req, body }) => {
  const me = await requireAdmin(req);
  rateLimit('totp-setup', 20, 15 * 60_000);
  if (body.action === 'start') {
    if (await hasTotp()) fail(409, 'კოდი უკვე ჩართულია');
    if (!safeEqual(String(body.password ?? ''), process.env.ADMIN_PASSWORD ?? '')) fail(400, 'პაროლი არასწორია');
    const secret = newSecret();
    await saveSecret(secret);
    return { secret, url: `otpauth://totp/DashTaxi:admin?secret=${secret}&issuer=DashTaxi` };
  }
  if (body.action === 'confirm') {
    if (!(await useCode('admin_totp_new', body.code))) fail(400, 'კოდი არასწორია. შეამოწმე, რომ ტელეფონის საათი სწორია.');
    await q(`UPDATE secrets SET key='admin_totp' WHERE key='admin_totp_new' AND NOT EXISTS (SELECT 1 FROM secrets WHERE key='admin_totp')`);
    // სხვა მოწყობილობებზე ძველი შესვლები უქმდება.
    await q(`DELETE FROM sessions WHERE role='admin' AND token_hash<>$1`, [me.token_hash]);
    return;
  }
  if (body.action === 'off') {
    if (!(await useCode('admin_totp', body.code))) fail(400, 'კოდი არასწორია');
    await q(`DELETE FROM secrets WHERE key IN ('admin_totp','admin_totp_new')`);
    return;
  }
  fail(400, 'უცნობი მოქმედება');
});
