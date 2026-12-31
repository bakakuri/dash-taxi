import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';

export const POST = route(async ({ req, params, body }) => {
  await requireAdmin(req);
  const values = ['base', 'per_km', 'per_min', 'min_price', 'hourly'].map((k) => {
    const v = Number(body[k]);
    if (!Number.isInteger(v) || v < 0 || v > 100000) fail(400, 'არასწორი თანხა');
    return v;
  });
  const rows = await q(`UPDATE tariffs SET base=$2,per_km=$3,per_min=$4,min_price=$5,hourly=$6,active=$7 WHERE id=$1 RETURNING id`,
    [params.id, ...values, body.active !== false]);
  if (!rows.length) fail(404, 'ტარიფი ვერ მოიძებნა');
});
