import { q } from '@/lib/db';
import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { currentPassenger, startSession, endSession, hashPassword, checkPassword } from '@/lib/auth';
import { phone, text } from '@/lib/validate';

// მგზავრის ანგარიში. GET: ვინ ვარ (?history=1 — ჩემი შეკვეთებიც).
export const GET = route(async ({ req, query }) => {
  const me = await currentPassenger(req);
  if (!me || !query.get('history')) return { me };
  const orders = await q(`SELECT token, created_at AS at, from_label AS "from", CASE WHEN kind='hourly' THEN '' ELSE to_label END AS "to"
    FROM orders WHERE account_uid=$1 ORDER BY id DESC LIMIT 30`, [me.uid]);
  return { me, orders };
});

// ერთი ფორმა რეგისტრაციისთვისაც და შესვლისთვისაც: ნომერი + კოდი.
export const POST = route(async ({ req, body }) => {
  if (body.action === 'logout') return endSession(req, 'passenger');
  const tel = phone(body.phone);
  const pin = String(body.pin ?? '').trim();
  if (!/^\d{4,6}$/.test(pin)) fail(400, 'კოდი უნდა იყოს 4-დან 6 ციფრამდე');
  // კოდის გამოცნობა იზღუდება.
  rateLimit(`pass:${clientIp(req)}`, 60, 15 * 60_000);
  rateLimit(`pass:${tel}`, 10, 3600_000);
  rateLimit(`pass-day:${tel}`, 30, 86_400_000);
  const [p] = await q('SELECT uid, pin FROM passengers WHERE phone=$1', [tel]);
  if (p?.pin) {
    if (!(await checkPassword(pin, p.pin))) fail(401, 'ეს ნომერი უკვე რეგისტრირებულია და კოდი არასწორია. დაგავიწყდა? დარეკე დისპეტჩერს.');
    return startSession('passenger', null, null, p.uid);
  }
  const name = text(body.name, 'სახელი', 40);
  const [made] = await q(`INSERT INTO passengers (phone,name,pin,registered_at) VALUES ($1,$2,$3,now())
    ON CONFLICT (phone) DO UPDATE SET name=$2, pin=$3, registered_at=now() WHERE passengers.pin IS NULL RETURNING uid`,
    [tel, name, await hashPassword(pin)]);
  if (!made) fail(409, 'ეს ნომერი უკვე რეგისტრირებულია');
  return startSession('passenger', null, null, made.uid);
});
