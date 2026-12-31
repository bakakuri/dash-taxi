import { dispatch } from '@/lib/dispatch';
import { rowId } from '@/lib/validate';
import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireStaff } from '@/lib/auth';

export const POST = route(async ({ req, params }) => {
  await requireStaff(req);
  const rows = await q(`UPDATE orders SET status='cancelled', cancelled_by='admin', finished_at=now()
    WHERE id=$1 AND status IN ('scheduled','searching','assigned','arrived','ongoing') RETURNING id`, [rowId(params.id)]);
  if (!rows.length) fail(409, 'შეკვეთა უკვე დასრულებულია');
  await dispatch(true);
});
