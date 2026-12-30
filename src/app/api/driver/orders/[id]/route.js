import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { CAN_SERVE } from '@/lib/pricing';

const STEPS = { arrived: ['assigned', 'arrived'], start: ['arrived', 'ongoing'], complete: ['ongoing', 'completed'] };

export const POST = route(async ({ req, params, body }) => {
  const d = await requireDriver(req);
  if (d.status !== 'approved') fail(403, 'ანგარიში ჯერ არ არის დადასტურებული');
  const id = Number(params.id) || 0;
  let rows = [];
  if (body.action === 'accept') {
    if (!d.online) fail(409, 'ჯერ ჩაირთე ხაზზე');
    try {
      // ერთი UPDATE: ორი მძღოლი ერთ შეკვეთას ვერ აიღებს.
      rows = await q(`UPDATE orders SET status='assigned', driver_id=$1, accepted_at=now()
        WHERE id=$2 AND status='searching' AND tariff = ANY($3) RETURNING id`, [d.id, id, CAN_SERVE[d.class]]);
    } catch (e) {
      if (e.code === '23505') fail(409, 'ჯერ დაასრულე მიმდინარე შეკვეთა');
      throw e;
    }
    if (!rows.length) fail(409, 'შეკვეთა უკვე აიღეს ან გაუქმდა');
  } else if (body.action === 'release') {
    rows = await q(`UPDATE orders SET status='searching', driver_id=NULL, accepted_at=NULL, created_at=now()
      WHERE id=$1 AND driver_id=$2 AND status IN ('assigned','arrived') RETURNING id`, [id, d.id]);
  } else if (Object.hasOwn(STEPS, body.action)) {
    const [from, to] = STEPS[body.action];
    rows = await q(`UPDATE orders SET status=$4, finished_at = CASE WHEN $4='completed' THEN now() END
      WHERE id=$1 AND driver_id=$2 AND status=$3 RETURNING id`, [id, d.id, from, to]);
  } else fail(400, 'უცნობი მოქმედება');
  if (!rows.length) fail(409, 'ეს მოქმედება ახლა შეუძლებელია');
});
