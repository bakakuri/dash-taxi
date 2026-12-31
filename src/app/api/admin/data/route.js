import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';
import { getSettings } from '@/lib/settings';

export const GET = route(async ({ req }) => {
  await requireAdmin(req);
  return {
    settings: await getSettings(),
    places: await q('SELECT * FROM places ORDER BY kind,name'),
    promos: await q(`SELECT *, to_char(expires_on,'YYYY-MM-DD') AS expires_on FROM promos ORDER BY code`),
    companies: await q(`SELECT c.*, COALESCE((SELECT sum(price) FROM orders o WHERE o.company_id=c.id AND o.status='completed'
      AND date_trunc('month', o.finished_at AT TIME ZONE 'Asia/Tbilisi') = date_trunc('month', now() AT TIME ZONE 'Asia/Tbilisi')),0)::int AS spent
      FROM companies c ORDER BY c.name`),
    fees: await q(`SELECT id,phone,amount,(paid_order IS NOT NULL) AS added, to_char(created_at AT TIME ZONE 'Asia/Tbilisi','DD.MM HH24:MI') AS at
      FROM fees WHERE paid_at IS NULL ORDER BY id DESC LIMIT 200`),
    addresses: await q(`SELECT a.id,a.name,a.city,a.lat,a.lon,d.name AS driver FROM addresses a LEFT JOIN drivers d ON d.id=a.driver_id
      WHERE a.source <> 'osm' ORDER BY a.id DESC LIMIT 200`),
    blocked: await q('SELECT phone,reason FROM blocked_phones ORDER BY created_at DESC'),
    staff: await q('SELECT id,name FROM staff ORDER BY name'),
  };
});
