import { q } from '@/lib/db';
import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { hashPassword } from '@/lib/auth';
import { phone, text } from '@/lib/validate';
import { CAN_SERVE } from '@/lib/pricing';

export const POST = route(async ({ req, body }) => {
  rateLimit(`reg:${clientIp(req)}`, 30, 3600_000);
  if (!Object.hasOwn(CAN_SERVE, body.class)) fail(400, 'აირჩიე მანქანის კლასი');
  const password = text(body.password, 'პაროლი (მინ. 8 სიმბოლო)', 100, 8);
  try {
    await q('INSERT INTO drivers (name,phone,password,car,plate,class) VALUES ($1,$2,$3,$4,$5,$6)',
      [text(body.name, 'სახელი', 60), phone(body.phone), await hashPassword(password),
        text(body.car, 'მანქანა', 60), text(body.plate, 'სახელმწიფო ნომერი', 12).toUpperCase(), body.class]);
  } catch (e) {
    if (e.code === '23505') fail(409, 'ეს ნომერი უკვე რეგისტრირებულია');
    throw e;
  }
});
