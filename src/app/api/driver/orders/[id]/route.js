import { awayKm, maxRadius } from '@/lib/dispatch';
import { rowId } from '@/lib/validate';
import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { CAN_SERVE } from '@/lib/pricing';
import { getSettings } from '@/lib/settings';

const STEPS = { arrived: ['assigned', 'arrived'], start: ['arrived', 'ongoing'] };

export const POST = route(async ({ req, params, body }) => {
  const d = await requireDriver(req);
  if (d.status !== 'approved') fail(403, 'ანგარიში ჯერ არ არის დადასტურებული');
  const id = rowId(params.id);
  let rows = [];
  if (body.action === 'accept') {
    if (!d.online) fail(409, 'ჯერ ჩაირთე ხაზზე');
    const settings = await getSettings();
    const limit = Number(settings.debt_limit) || 0;
    if (limit) {
      const [{ balance }] = await q('SELECT COALESCE(sum(amount),0)::int AS balance FROM ledger WHERE driver_id=$1', [d.id]);
      if (balance < -limit) fail(409, 'დავალიანება ლიმიტს აჭარბებს. შეავსე ბალანსი.');
    }
    try {
      // ერთი UPDATE: ორი მძღოლი ერთ შეკვეთას ვერ აიღებს.
      rows = await q(`UPDATE orders SET status='assigned', driver_id=$1, accepted_at=now()
        WHERE id=$2 AND status='searching' AND tariff = ANY($3) AND ${awayKm('$4', '$5')} <= $6::float8 RETURNING id`,
      [d.id, id, CAN_SERVE[d.class], d.lat, d.lon, maxRadius(settings)]);
    } catch (e) {
      if (e.code === '23505') fail(409, 'ჯერ დაასრულე მიმდინარე შეკვეთა');
      throw e;
    }
    if (!rows.length) fail(409, 'შეკვეთა უკვე აიღეს ან გაუქმდა');
  } else if (body.action === 'release') {
    rows = await q(`UPDATE orders SET status='searching', driver_id=NULL, accepted_at=NULL, created_at=now()
      WHERE id=$1 AND driver_id=$2 AND status IN ('assigned','arrived') RETURNING id`, [id, d.id]);
  } else if (body.action === 'rate') {
    const stars = Number(body.stars);
    if (![1, 2, 3, 4, 5].includes(stars)) fail(400, 'შეფასება 1-დან 5-მდე');
    rows = await q(`UPDATE orders SET passenger_rating=$3 WHERE id=$1 AND driver_id=$2 AND status='completed'
      AND passenger_rating IS NULL RETURNING id`, [id, d.id, stars]);
  } else if (body.action === 'complete') {
    // დასრულება და საკომისიო ერთი ბრძანებაა: ან ორივე ჩაიწერება, ან არცერთი. ითვლება გადასახდელი ფასიდან.
    rows = await q(`WITH done AS (
        UPDATE orders SET status='completed', finished_at=now()
        WHERE id=$1 AND driver_id=$2 AND status='ongoing' RETURNING id, price
      ), fee AS (
        INSERT INTO ledger (driver_id,order_id,amount,note)
        SELECT $2, id, -round(price * $3::numeric / 100)::int, 'საკომისიო №' || id FROM done WHERE $3::numeric > 0
      ) SELECT id FROM done`, [id, d.id, Number((await getSettings()).commission_percent) || 0]);
  } else if (Object.hasOwn(STEPS, body.action)) {
    const [from, to] = STEPS[body.action];
    rows = await q(`UPDATE orders SET status=$4 WHERE id=$1 AND driver_id=$2 AND status=$3 RETURNING id`, [id, d.id, from, to]);
  } else fail(400, 'უცნობი მოქმედება');
  if (!rows.length) fail(409, 'ეს მოქმედება ახლა შეუძლებელია');
  if (body.action === 'release') await q('DELETE FROM messages WHERE order_id=$1', [id]);
});
