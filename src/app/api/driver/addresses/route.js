import { route, rateLimit, fail } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { addAddress } from '@/lib/addresses';
import { point, text } from '@/lib/validate';

export const POST = route(async ({ req, body }) => {
  const d = await requireDriver(req);
  if (d.status !== 'approved') fail(403, 'ანგარიში ჯერ არ არის დადასტურებული');
  rateLimit(`address:${d.id}`, 30, 3600_000);
  await addAddress(text(body.name, 'მისამართი', 80).replace(/\s+/g, ' '), point(body, 'მდებარეობა'), d.id);
});
