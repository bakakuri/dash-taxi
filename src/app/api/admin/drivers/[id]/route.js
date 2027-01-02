import { rowId } from '@/lib/validate';
import { dispatch } from '@/lib/dispatch';
import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireAdmin, requireStaff } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { overdueSql, dueOf } from '@/lib/money';
import { classChecks, carModel } from '@/lib/classes';
import { classRules, unnamed } from '@/lib/classrules';
import { REQUEST_FIELDS } from '@/lib/carrequest';

export const POST = route(async ({ req, params, body }) => {
  await requireAdmin(req);
  if (!['approved', 'blocked'].includes(body.status)) fail(400, 'უცნობი სტატუსი');
  const id = rowId(params.id);
  // განაცხადის პირდაპირ დადასტურება მოთხოვნილ კლასს ამტკიცებს; დაბლოკვა მოთხოვნას ხურავს.
  if (body.status === 'approved') {
    await q(`UPDATE class_requests r SET status='approved', granted=d.class, decided_at=now() FROM drivers d
      WHERE r.driver_id=$1 AND d.id=r.driver_id AND d.status='pending' AND r.status='pending'`, [id]);
  } else {
    await q(`UPDATE class_requests SET status='rejected', decided_at=now() WHERE driver_id=$1 AND status='pending'`, [id]);
  }
  const rows = await q(`UPDATE drivers SET status=$2, online = online AND $2='approved' WHERE id=$1 RETURNING id`,
    [id, body.status]);
  if (!rows.length) fail(404, 'მძღოლი ვერ მოიძებნა');
  if (body.status === 'blocked') {
    await q('DELETE FROM push_subs WHERE driver_id=$1', [id]);
    await q(`UPDATE rides SET status='cancelled' WHERE driver_id=$1 AND status='open' AND departs_at > now()`, [id]);
    await q(`DELETE FROM messages WHERE order_id IN (SELECT id FROM orders WHERE driver_id=$1 AND status IN ('assigned','arrived'))`, [id]);
    await q(`UPDATE orders SET status='searching', driver_id=NULL, queued=false, accepted_at=NULL, arrived_at=NULL, arrived_far=false, created_at=now()
      WHERE driver_id=$1 AND status IN ('assigned','arrived')`, [id]);
    await q(`UPDATE orders SET offered_to=NULL, offered_at=NULL WHERE offered_to=$1 AND status='searching'`, [id]);
    // მიმდინარე მგზავრობა რჩება, რომ დაასრულოს; სხვა შემთხვევაში სესიები იხურება.
    await q(`DELETE FROM sessions WHERE driver_id=$1
      AND NOT EXISTS (SELECT 1 FROM orders WHERE driver_id=$1 AND status='ongoing')`, [id]);
    await dispatch(true);
  }
});

// მძღოლის ბარათი. ფული და დოკუმენტები მხოლოდ ადმინს.
export const GET = route(async ({ req, params }) => {
  const staff = await requireStaff(req);
  const id = rowId(params.id);
  const settings = await getSettings();
  const due = dueOf(settings);
  const [d] = await q(`SELECT d.id,d.name,d.phone,d.car,d.plate,d.class,d.color,d.car_year AS year,d.seats,d.ac,d.class_manual AS manual,d.tariffs_off AS off,d.status,d.vip,d.note,d.online,d.seen_at,d.lat,d.lon,d.created_at,
      d.balance, ${overdueSql('d.id', due)} AS overdue, (d.seen_at > now() - interval '2 minutes') AS fresh,
      ARRAY(SELECT kind FROM driver_docs x WHERE x.driver_id=d.id ORDER BY kind) AS docs
    FROM drivers d WHERE d.id=$1`, [id]);
  if (!d) fail(404, 'მძღოლი ვერ მოიძებნა');
  const [stats] = await q(`SELECT count(*) FILTER (WHERE status='completed')::int AS completed,
      count(*) FILTER (WHERE status='completed' AND finished_at > now() - interval '30 days')::int AS completed_30,
      COALESCE(sum(price - debt + discount) FILTER (WHERE status='completed' AND finished_at > now() - interval '30 days'),0)::int AS turnover_30,
      round(avg(rating),2)::float AS rating, count(rating)::int AS ratings
    FROM orders WHERE driver_id=$1`, [id]);
  const orders = await q(`SELECT id,status,price,from_label,to_label,rating,created_at FROM orders
    WHERE driver_id=$1 ORDER BY id DESC LIMIT 20`, [id]);
  let request = null, docDates = {};
  if (staff.role !== 'admin') {
    delete d.balance; delete d.overdue; delete stats.turnover_30; d.docs = []; d.note = '';
  } else {
    [request = null] = await q(`SELECT ${REQUEST_FIELDS} FROM class_requests WHERE driver_id=$1 AND status='pending'`, [id]);
    docDates = Object.fromEntries((await q('SELECT kind,uploaded_at FROM driver_docs WHERE driver_id=$1', [id])).map((r) => [r.kind, r.uploaded_at]));
  }
  // პირობები აქვე ითვლება, რომ კატალოგი ყოველ განახლებაზე არ გაიგზავნოს.
  const check = request && classChecks({ ...request, model: request.car }, classRules(settings));
  d.unnamed = unnamed(carModel(d.car, d.color));
  if (request) request.unnamed = unnamed(request.car);
  return { driver: d, stats, orders, request, docDates, check };
});
