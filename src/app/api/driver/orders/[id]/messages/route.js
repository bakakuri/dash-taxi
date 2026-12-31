import { rowId } from '@/lib/validate';
import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { listMessages, addMessage } from '@/lib/messages';

async function find(req, params) {
  const d = await requireDriver(req);
  const [o] = await q('SELECT id,status FROM orders WHERE id=$1 AND driver_id=$2', [rowId(params.id), d.id]);
  return o || fail(404, 'შეკვეთა ვერ მოიძებნა');
}
export const GET = route(async ({ req, params }) => ({ messages: await listMessages((await find(req, params)).id) }));
export const POST = route(async ({ req, params, body }) => addMessage(await find(req, params), 'driver', body.body));
