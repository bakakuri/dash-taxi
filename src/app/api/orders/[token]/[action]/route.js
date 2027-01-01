import { getSettings } from '@/lib/settings';
import { dispatch } from '@/lib/dispatch';
import { q } from '@/lib/db';
import { route, fail, rateLimit, clientIp } from '@/lib/http';
import { text } from '@/lib/validate';

export const POST = route(async ({ req, params, body }) => {
  let rows;
  if (params.action === 'cancel') {
    // თუ მძღოლი უკვე მოვიდა ან დიდი ხანია გზაშია, გაუქმების საფასური ჩაიწერება (ნაღდ შეკვეთაზე).
    const settings = await getSettings();
    rows = await q(`WITH was AS (
        SELECT id,COALESCE((SELECT p.phone FROM passengers p WHERE p.uid=account_uid), customer_phone) AS payer,driver_id,status,queued,accepted_at,company_id,arrived_far FROM orders
        WHERE token=$1 AND status IN ('scheduled','searching','assigned','arrived') FOR UPDATE
      ), done AS (
        UPDATE orders SET status='cancelled', cancelled_by='passenger', finished_at=now() FROM was WHERE orders.id=was.id RETURNING orders.id
      ), fee AS (
        INSERT INTO fees (phone,amount,from_order,driver_id)
        SELECT payer, $2::int, id, driver_id FROM was WHERE $2::int > 0 AND company_id IS NULL
          AND ((status='arrived' AND NOT arrived_far) OR (status='assigned' AND NOT queued AND accepted_at < now() - make_interval(mins => $3::int)))
        ON CONFLICT (from_order) DO NOTHING
      ) SELECT id FROM done`, [params.token, Number(settings.cancel_fee) || 0, Number(settings.cancel_free_min) || 0]);
    if (rows.length) await dispatch(true);
  } else if (params.action === 'report') {
    // საჩივარი ან დარჩენილი ნივთი: მგზავრისგან ერთ შეკვეთაზე მაქსიმუმ 3.
    rateLimit(`report:${clientIp(req)}`, 10, 60 * 60_000);
    if (!['lost', 'complaint', 'other'].includes(body.kind)) fail(400, 'აირჩიე ტიპი');
    rows = await q(`INSERT INTO reports (order_id,driver_id,kind,body)
      SELECT o.id, o.driver_id, $2, $3 FROM orders o WHERE o.token=$1
        AND (SELECT count(*) FROM reports r WHERE r.order_id=o.id AND r.author='passenger') < 3 RETURNING id`,
      [params.token, body.kind, text(body.body, 'შეტყობინება', 1000, 5)]);
  } else if (params.action === 'rate') {
    const stars = Number(body.stars);
    if (![1, 2, 3, 4, 5].includes(stars)) fail(400, 'შეფასება 1-დან 5-მდე');
    rows = await q(`UPDATE orders SET rating=$2 WHERE token=$1 AND status='completed' AND rating IS NULL RETURNING id`,
      [params.token, stars]);
  } else fail(404, 'არ არსებობს');
  if (!rows.length) fail(409, 'ეს მოქმედება ახლა შეუძლებელია');
});
