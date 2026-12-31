import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { adminRides } from '@/lib/rides';

// საჩივრები და რეისები: ადმინისთვისაც და დისპეტჩერისთვისაც.
export const GET = route(async ({ req }) => {
  await requireStaff(req);
  return {
    reports: await q(`SELECT r.id, r.kind, r.body, r.created_at, r.resolved_at, o.id AS order_id, o.customer_name, o.customer_phone,
        o.from_label, o.to_label, d.name AS driver, d.phone AS driver_phone
      FROM reports r JOIN orders o ON o.id=r.order_id LEFT JOIN drivers d ON d.id=o.driver_id
      ORDER BY (r.resolved_at IS NULL) DESC, r.id DESC LIMIT 100`),
    rides: await adminRides(),
  };
});
