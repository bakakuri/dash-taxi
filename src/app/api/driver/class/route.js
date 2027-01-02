import { q } from '@/lib/db';
import { route, rateLimit, fail } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { readCar, saveRequest } from '@/lib/carrequest';
import { carName } from '@/lib/classes';

export const POST = route(async ({ req, body }) => {
  const d = await requireDriver(req);
  rateLimit(`class:${d.id}`, 20, 3600_000);
  if (d.status === 'blocked') fail(403, 'ანგარიში დაბლოკილია');
  const c = readCar(body, await getSettings());
  await saveRequest(d.id, c);
  // დაუდასტურებელს ადმინთან ბოლო მონაცემები უნდა ჩანდეს; აქტიურს ძველი რჩება დადასტურებამდე.
  await q(`UPDATE drivers SET class=$2, car=$3, plate=$4, color=$5, car_year=$6, seats=$7, ac=$8 WHERE id=$1 AND status='pending'`,
    [d.id, c.class, carName(c.car, c.color), c.plate, c.color, c.year, c.seats, c.ac]);
});
