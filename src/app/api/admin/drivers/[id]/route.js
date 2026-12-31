import { rowId } from '@/lib/validate';
import { dispatch } from '@/lib/dispatch';
import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';

export const POST = route(async ({ req, params, body }) => {
  await requireAdmin(req);
  if (!['approved', 'blocked'].includes(body.status)) fail(400, 'უცნობი სტატუსი');
  const id = rowId(params.id);
  const rows = await q(`UPDATE drivers SET status=$2, online = online AND $2='approved' WHERE id=$1 RETURNING id`,
    [id, body.status]);
  if (!rows.length) fail(404, 'მძღოლი ვერ მოიძებნა');
  if (body.status === 'blocked') {
    await q('DELETE FROM push_subs WHERE driver_id=$1', [id]);
    await q(`UPDATE rides SET status='cancelled' WHERE driver_id=$1 AND status='open' AND departs_at > now()`, [id]);
    await q(`DELETE FROM messages WHERE order_id IN (SELECT id FROM orders WHERE driver_id=$1 AND status IN ('assigned','arrived'))`, [id]);
    await q(`UPDATE orders SET status='searching', driver_id=NULL, queued=false, created_at=now()
      WHERE driver_id=$1 AND status IN ('assigned','arrived')`, [id]);
    await q(`UPDATE orders SET offered_to=NULL, offered_at=NULL WHERE offered_to=$1 AND status='searching'`, [id]);
    // მიმდინარე მგზავრობა რჩება, რომ დაასრულოს; სხვა შემთხვევაში სესიები იხურება.
    await q(`DELETE FROM sessions WHERE driver_id=$1
      AND NOT EXISTS (SELECT 1 FROM orders WHERE driver_id=$1 AND status='ongoing')`, [id]);
    await dispatch(true);
  }
});
