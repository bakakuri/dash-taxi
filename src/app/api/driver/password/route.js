import { q } from '@/lib/db';
import { route, rateLimit, fail } from '@/lib/http';
import { requireDriver, checkPassword, hashPassword, endOtherSessions } from '@/lib/auth';
import { text } from '@/lib/validate';

export const POST = route(async ({ req, body }) => {
  const d = await requireDriver(req);
  rateLimit(`pw:${d.id}`, 8, 15 * 60_000);
  if (!(await checkPassword(String(body.old ?? ''), d.password))) fail(400, 'ძველი პაროლი არასწორია');
  await q('UPDATE drivers SET password=$2 WHERE id=$1', [d.id, await hashPassword(text(body.password, 'ახალი პაროლი (მინ. 8)', 100, 8))]);
  await endOtherSessions(req, d.id);
});
