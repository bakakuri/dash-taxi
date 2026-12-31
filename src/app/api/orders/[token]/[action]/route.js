import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';

export const POST = route(async ({ params, body }) => {
  let rows;
  if (params.action === 'cancel') {
    rows = await q(`UPDATE orders SET status='cancelled', cancelled_by='passenger', finished_at=now()
      WHERE token=$1 AND status IN ('scheduled','searching','assigned','arrived') RETURNING id`, [params.token]);
  } else if (params.action === 'rate') {
    const stars = Number(body.stars);
    if (![1, 2, 3, 4, 5].includes(stars)) fail(400, 'შეფასება 1-დან 5-მდე');
    rows = await q(`UPDATE orders SET rating=$2 WHERE token=$1 AND status='completed' AND rating IS NULL RETURNING id`,
      [params.token, stars]);
  } else fail(404, 'არ არსებობს');
  if (!rows.length) fail(409, 'ეს მოქმედება ახლა შეუძლებელია');
});
