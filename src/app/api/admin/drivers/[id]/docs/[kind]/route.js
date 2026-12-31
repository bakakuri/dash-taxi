import { rowId } from '@/lib/validate';
import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';

export const GET = route(async ({ req, params }) => {
  await requireAdmin(req);
  const [doc] = await q('SELECT data FROM driver_docs WHERE driver_id=$1 AND kind=$2', [rowId(params.id), params.kind]);
  if (!doc) fail(404, 'ფოტო არ არის');
  return new Response(doc.data, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' } });
});
