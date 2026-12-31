import { route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';
import { earnings } from '@/lib/earnings';
import { rowId } from '@/lib/validate';

export const GET = route(async ({ req, params, query }) => {
  await requireAdmin(req);
  return earnings(rowId(params.id), query.get('by'));
});
