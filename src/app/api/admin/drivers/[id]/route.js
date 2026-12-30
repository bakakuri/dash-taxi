import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';

export const POST = route(async ({ req, params, body }) => {
  await requireAdmin(req);
  if (!['approved', 'blocked'].includes(body.status)) fail(400, 'უცნობი სტატუსი');
  const id = Number(params.id) || 0;
  const rows = await q(`UPDATE drivers SET status=$2, online = online AND $2='approved' WHERE id=$1 RETURNING id`,
    [id, body.status]);
  if (!rows.length) fail(404, 'მძღოლი ვერ მოიძებნა');
  if (body.status === 'blocked') {
    await q(`UPDATE orders SET status='searching', driver_id=NULL, created_at=now()
      WHERE driver_id=$1 AND status IN ('assigned','arrived')`, [id]);
    await q(`DELETE FROM sessions WHERE driver_id=$1`, [id]);
  }
});
