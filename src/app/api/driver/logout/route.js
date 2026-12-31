import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { endSession, requireDriver } from '@/lib/auth';
import { dispatch } from '@/lib/dispatch';

export const POST = route(async ({ req }) => {
  const d = await requireDriver(req).catch(() => null);
  if (d) {
    await q('UPDATE drivers SET online=false WHERE id=$1', [d.id]);
    await q(`UPDATE orders SET offered_to=NULL, offered_at=NULL WHERE offered_to=$1 AND status='searching'`, [d.id]);
    await q('DELETE FROM push_subs WHERE driver_id=$1', [d.id]);
    await dispatch(true);
  }
  return endSession(req, 'driver');
});
