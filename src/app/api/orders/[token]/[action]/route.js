import { getSettings } from '@/lib/settings';
import { dispatch } from '@/lib/dispatch';
import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';

export const POST = route(async ({ params, body }) => {
  let rows;
  if (params.action === 'cancel') {
    // თუ მძღოლი უკვე მოვიდა ან დიდი ხანია გზაშია, გაუქმების საფასური ჩაიწერება (ნაღდ შეკვეთაზე).
    const settings = await getSettings();
    rows = await q(`WITH was AS (
        SELECT id,customer_phone,driver_id,status,queued,accepted_at,company_id FROM orders
        WHERE token=$1 AND status IN ('scheduled','searching','assigned','arrived') FOR UPDATE
      ), done AS (
        UPDATE orders SET status='cancelled', cancelled_by='passenger', finished_at=now() FROM was WHERE orders.id=was.id RETURNING orders.id
      ), fee AS (
        INSERT INTO fees (phone,amount,from_order,driver_id)
        SELECT customer_phone, $2::int, id, driver_id FROM was WHERE $2::int > 0 AND company_id IS NULL
          AND (status='arrived' OR (status='assigned' AND NOT queued AND accepted_at < now() - make_interval(mins => $3::int)))
        ON CONFLICT (from_order) DO NOTHING
      ) SELECT id FROM done`, [params.token, Number(settings.cancel_fee) || 0, Number(settings.cancel_free_min) || 0]);
    if (rows.length) await dispatch(true);
  } else if (params.action === 'rate') {
    const stars = Number(body.stars);
    if (![1, 2, 3, 4, 5].includes(stars)) fail(400, 'შეფასება 1-დან 5-მდე');
    rows = await q(`UPDATE orders SET rating=$2 WHERE token=$1 AND status='completed' AND rating IS NULL RETURNING id`,
      [params.token, stars]);
  } else fail(404, 'არ არსებობს');
  if (!rows.length) fail(409, 'ეს მოქმედება ახლა შეუძლებელია');
});
