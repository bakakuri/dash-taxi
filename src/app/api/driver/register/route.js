import { q } from '@/lib/db';
import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { hashPassword } from '@/lib/auth';
import { phone, text } from '@/lib/validate';
import { getSettings } from '@/lib/settings';
import { readCar, carValues } from '@/lib/carrequest';
import { carName } from '@/lib/classes';

export const POST = route(async ({ req, body }) => {
  rateLimit(`reg:${clientIp(req)}`, 10, 3600_000);
  const c = readCar(body, await getSettings());
  const password = text(body.password, 'პაროლი (მინ. 8 სიმბოლო)', 100, 8);
  try {
    // მძღოლი და მისი კლასის მოთხოვნა ერთად იქმნება.
    await q(`WITH d AS (INSERT INTO drivers (name,phone,password,car,plate,class,color,car_year,seats,ac)
        VALUES ($1,$2,$3,$4,$7,$5,$8,$9,$10,$11) RETURNING id)
      INSERT INTO class_requests (driver_id,class,car,plate,color,car_year,seats,ac)
      SELECT id,$5,$6,$7,$8,$9,$10,$11 FROM d`,
    [text(body.name, 'სახელი', 60), phone(body.phone), await hashPassword(password), carName(c.car, c.color), ...carValues(c)]);
  } catch (e) {
    if (e.code === '23505') fail(409, 'ეს ნომერი უკვე რეგისტრირებულია');
    throw e;
  }
});
