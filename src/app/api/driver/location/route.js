import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireDriver, canWork } from '@/lib/auth';
import { point } from '@/lib/validate';
import { getSettings } from '@/lib/settings';
import { overdueSql, balanceSql, payHour, UNPAID } from '@/lib/money';
import { dispatch } from '@/lib/dispatch';
import { record } from '@/lib/traffic';

export const POST = route(async ({ req, body }) => {
  const d = await requireDriver(req);
  if (d.status !== 'approved' && (body.online !== undefined || !(await canWork(d)))) fail(403, 'ანგარიში ჯერ არ არის დადასტურებული');
  // მდებარეობის განახლება ხაზზე ყოფნას არ ცვლის: გამორთული მძღოლი ძველმა მოთხოვნამ არ ჩართოს.
  const set = typeof body.online === 'boolean' ? body.online : null;
  if (body.online === true) {
    const s = await getSettings();
    const [{ overdue, balance }] = await q(`SELECT ${overdueSql('$1', payHour(s))} AS overdue, ${balanceSql('$1')} AS balance`, [d.id]);
    if (overdue) fail(403, UNPAID);
    // ლიმიტს გადაცილებულს შეკვეთა მაინც არ მიუვა: ჯობს თავიდანვე იცოდეს.
    const limit = Number(s.debt_limit) || 0;
    if (limit && balance < -limit) fail(403, 'დავალიანება ლიმიტს აჭარბებს. შეავსე ბალანსი.');
  }
  const p = body.lat == null ? null : point(body, 'მდებარეობა');
  await q(`UPDATE drivers SET online=COALESCE($2::boolean, online),
      online_since = CASE WHEN $2::boolean AND NOT online THEN now() ELSE online_since END,
      missed = CASE WHEN $2::boolean THEN 0 ELSE missed END,
      -- ძველი (2 წუთზე ხნის) წერტილი ახალ seen_at-თან ერთად არ რჩება, რომ შეკვეთა ძველი ადგილით არ შესთავაზოს.
      lat=COALESCE($3, CASE WHEN seen_at > now() - interval '2 minutes' THEN lat END),
      lon=COALESCE($4, CASE WHEN seen_at > now() - interval '2 minutes' THEN lon END), seen_at=now() WHERE id=$1`,
    [d.id, set, p?.lat ?? null, p?.lon ?? null]);
  if (p && (set ?? d.online)) await record(d.id, { ...p, speed: body.speed, heading: body.heading });
  if (body.online === false) {
    await q(`UPDATE orders SET offered_to=NULL, offered_at=NULL WHERE offered_to=$1 AND status='searching'`, [d.id]);
  }
  if (typeof body.online === 'boolean') await dispatch(true);
});
