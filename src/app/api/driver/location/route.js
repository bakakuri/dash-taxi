import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { point } from '@/lib/validate';

export const POST = route(async ({ req, body }) => {
  const d = await requireDriver(req);
  if (d.status !== 'approved') fail(403, 'ანგარიში ჯერ არ არის დადასტურებული');
  const online = typeof body.online === 'boolean' ? body.online : d.online;
  const p = body.lat == null ? null : point(body, 'მდებარეობა');
  await q(`UPDATE drivers SET online=$2, lat=COALESCE($3,lat), lon=COALESCE($4,lon), seen_at=now() WHERE id=$1`,
    [d.id, online, p?.lat ?? null, p?.lon ?? null]);
});
