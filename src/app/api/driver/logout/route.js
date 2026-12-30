import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { endSession, requireDriver } from '@/lib/auth';

export const POST = route(async ({ req }) => {
  const d = await requireDriver(req).catch(() => null);
  if (d) await q('UPDATE drivers SET online=false WHERE id=$1', [d.id]);
  return endSession(req, 'driver');
});
