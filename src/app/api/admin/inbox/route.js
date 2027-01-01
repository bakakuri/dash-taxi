import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { adminRides } from '@/lib/rides';

// საჩივრები და რეისები: ადმინისთვისაც და დისპეტჩერისთვისაც.
export const GET = route(async ({ req }) => {
  await requireStaff(req);
  return {
    reports: await q(`SELECT r.id, r.kind, r.body, r.author, r.created_at, r.resolved_at, o.id AS order_id, o.status AS order_status,
        o.price, o.customer_name, o.customer_phone, o.from_label, o.to_label,
        (SELECT y.uid FROM passengers y WHERE y.phone=o.customer_phone) AS uid,
        d.id AS driver_id, d.name AS driver, d.phone AS driver_phone, d.car, d.plate,
        (SELECT count(*)::int FROM report_messages x WHERE x.report_id=r.id AND x.side='passenger' AND NOT x.from_staff AND x.read_at IS NULL) AS unread_passenger,
        (SELECT count(*)::int FROM report_messages x WHERE x.report_id=r.id AND x.side='driver' AND NOT x.from_staff AND x.read_at IS NULL) AS unread_driver
      FROM reports r JOIN orders o ON o.id=r.order_id LEFT JOIN drivers d ON d.id=COALESCE(r.driver_id, o.driver_id)
      ORDER BY (r.resolved_at IS NULL) DESC, r.id DESC LIMIT 100`),
    rides: await adminRides(),
  };
});
