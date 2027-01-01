import { q } from '@/lib/db';
import { route, rateLimit, fail } from '@/lib/http';
import { rowId } from '@/lib/validate';
import { readThread, writeThread, visibleTo } from '@/lib/support';

const find = async (params) => (await q(`SELECT r.id, r.resolved_at FROM reports r JOIN orders o ON o.id=r.order_id
  WHERE o.token=$1 AND r.id=$2 AND ${visibleTo('passenger')}`, [params.token, rowId(params.id)]))[0] || fail(404, 'შეტყობინება ვერ მოიძებნა');

export const GET = route(async ({ params }) => ({ messages: await readThread((await find(params)).id, 'passenger', 'passenger') }));
export const POST = route(async ({ req, params, body }) => {
  rateLimit(`support:${params.token}`, 20, 60_000);
  const r = await find(params);
  if (r.resolved_at) fail(409, 'საკითხი დახურულია');
  await writeThread(r.id, 'passenger', false, body.body);
});
