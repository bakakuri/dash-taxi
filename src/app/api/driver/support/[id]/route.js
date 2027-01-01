import { q } from '@/lib/db';
import { route, fail, rateLimit } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { rowId } from '@/lib/validate';
import { readThread, writeThread, visibleTo } from '@/lib/support';

async function find(req, params) {
  const d = await requireDriver(req);
  const [r] = await q(`SELECT r.id, r.resolved_at FROM reports r WHERE r.id=$1 AND r.driver_id=$2 AND ${visibleTo('driver')}`,
    [rowId(params.id), d.id]);
  return r || fail(404, 'შეტყობინება ვერ მოიძებნა');
}
export const GET = route(async ({ req, params }) => ({ messages: await readThread((await find(req, params)).id, 'driver', 'driver') }));
export const POST = route(async ({ req, params, body }) => {
  const r = await find(req, params);
  rateLimit(`support:driver:${r.id}`, 20, 60_000);
  if (r.resolved_at) fail(409, 'საკითხი დახურულია');
  await writeThread(r.id, 'driver', false, body.body);
});
