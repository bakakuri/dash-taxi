import { q } from '@/lib/db';
import { route, rateLimit, fail } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { dispatch } from '@/lib/dispatch';
import { CAN_SERVE } from '@/lib/pricing';

// მძღოლი ირჩევს, თავისი კატეგორიიდან რომელი შეკვეთები მიიღოს. ერთი მაინც ჩართული რჩება.
export const POST = route(async ({ req, body }) => {
  const d = await requireDriver(req);
  rateLimit(`tariffs:${d.id}`, 120, 3600_000);
  const mine = CAN_SERVE[d.class];
  const off = Array.isArray(body.off) ? mine.filter((t) => body.off.includes(t)) : fail(400, 'აირჩიე კატეგორია');
  if (off.length >= mine.length) fail(400, 'ერთი კატეგორია მაინც ჩართული უნდა იყოს');
  await q('UPDATE drivers SET tariffs_off=$2 WHERE id=$1', [d.id, off]);
  // გამორთულის შეთავაზება სხვას გადადის.
  await q(`UPDATE orders SET offered_to=NULL, offered_at=NULL WHERE offered_to=$1 AND status='searching' AND tariff = ANY($2::text[])`, [d.id, off]);
  await dispatch(true);
});
