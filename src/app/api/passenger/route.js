import { q } from '@/lib/db';
import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { currentPassenger, startSession, endSession, hashPassword, checkPassword } from '@/lib/auth';
import { phone, point, text } from '@/lib/validate';

const PLACES = ['home', 'work'];

// სახლი, სამსახური და ბოლო დანიშნულებები (შეკვეთების ისტორიიდან).
async function placesOf(uid) {
  const [{ places }] = await q('SELECT places FROM passengers WHERE uid=$1', [uid]);
  const recent = await q(`SELECT label, lat, lon FROM (
      SELECT DISTINCT ON (to_label) id, to_label AS label, to_lat AS lat, to_lon AS lon FROM orders
      WHERE account_uid=$1 AND kind <> 'hourly' ORDER BY to_label, id DESC) x
    ORDER BY id DESC LIMIT 5`, [uid]);
  return { home: places.home ?? null, work: places.work ?? null, recent };
}

// მგზავრის ანგარიში. GET: ვინ ვარ (?history=1 — ჩემი შეკვეთებიც, ?places=1 — ჩემი მისამართებიც).
export const GET = route(async ({ req, query }) => {
  const me = await currentPassenger(req);
  if (!me) return { me };
  if (query.get('places')) return { me, places: await placesOf(me.uid) };
  if (!query.get('history')) return { me };
  const orders = await q(`SELECT o.token, o.created_at AS at, o.from_label AS "from", CASE WHEN o.kind='hourly' THEN '' ELSE o.to_label END AS "to",
      o.status, o.price, o.rating, d.name AS driver, d.car, d.plate
    FROM orders o LEFT JOIN drivers d ON d.id=o.driver_id WHERE o.account_uid=$1 ORDER BY o.id DESC LIMIT 30`, [me.uid]);
  return { me, orders };
});

// ერთი ფორმა რეგისტრაციისთვისაც და შესვლისთვისაც: ნომერი + კოდი.
export const POST = route(async ({ req, body }) => {
  if (body.action === 'logout') return endSession(req, 'passenger');
  if (body.action === 'place') {
    const me = await currentPassenger(req);
    if (!me) fail(401, 'შეკვეთისთვის საჭიროა რეგისტრაცია');
    rateLimit(`place:${me.uid}`, 60, 3600_000);
    if (!PLACES.includes(body.key)) fail(400, 'უცნობი მოქმედება');
    if (body.point) {
      const saved = { ...point(body.point), label: text(body.point.label, 'მისამართი', 160) };
      await q('UPDATE passengers SET places = places || jsonb_build_object($2::text, $3::jsonb) WHERE uid=$1', [me.uid, body.key, JSON.stringify(saved)]);
    } else await q('UPDATE passengers SET places = places - $2 WHERE uid=$1', [me.uid, body.key]);
    return { places: await placesOf(me.uid) };
  }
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
  rateLimit(`pass-new:${clientIp(req)}`, 20, 3600_000); // ყალბი ანგარიშების ნაკადი
  const [made] = await q(`INSERT INTO passengers (phone,name,pin,registered_at) VALUES ($1,$2,$3,now())
    ON CONFLICT (phone) DO UPDATE SET name=$2, pin=$3, registered_at=now() WHERE passengers.pin IS NULL RETURNING uid`,
    [tel, name, await hashPassword(pin)]);
  if (!made) fail(409, 'ეს ნომერი უკვე რეგისტრირებულია');
  return startSession('passenger', null, null, made.uid);
});
