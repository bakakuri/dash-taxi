import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { rowId } from '@/lib/validate';
import { readThread, writeThread } from '@/lib/support';

const SIDES = ['passenger', 'driver'];
async function find(req, params, side) {
  await requireStaff(req);
  if (!SIDES.includes(side)) fail(400, 'აირჩიე ვის წერ');
  const id = rowId(params.id);
  // მძღოლი საჩივარზე პირველ მიწერაზე მაგრდება: შეკვეთა რომ სხვას გადაეცეს, საუბარი იმავე მძღოლს რჩება.
  const [r] = await q('SELECT r.id, COALESCE(r.driver_id, o.driver_id) AS driver_id FROM reports r JOIN orders o ON o.id=r.order_id WHERE r.id=$1', [id]);
  return r || fail(404, 'შეტყობინება ვერ მოიძებნა');
}

export const GET = route(async ({ req, params, query }) => {
  const side = query.get('side');
  return { messages: await readThread((await find(req, params, side)).id, side, 'staff') };
});
export const POST = route(async ({ req, params, body, query }) => {
  const side = query.get('side');
  const r = await find(req, params, side);
  if (side === 'driver') {
    if (!r.driver_id) fail(409, 'ამ შეკვეთას მძღოლი არ ჰყავს');
    await q('UPDATE reports SET driver_id=$2 WHERE id=$1 AND driver_id IS NULL', [r.id, r.driver_id]);
  }
  await writeThread(r.id, side, true, body.body);
});
