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
    blocked: await q('SELECT phone,reason FROM blocked_phones ORDER BY created_at DESC'),
  };
});
