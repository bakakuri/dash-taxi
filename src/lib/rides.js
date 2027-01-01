// ქალაქთაშორისი რეისები ადგილებით.
import { q } from './db.js';
import { fail } from './http.js';
import { phone, text, rowId } from './validate.js';
import { randomToken } from './auth.js';
import { inTurn } from './queue.js';
import { getSettings } from './settings.js';
import { overdueSql, dueOf, UNPAID } from './money.js';

const DAY = 86400_000;
const TAKEN = '(SELECT COALESCE(sum(b.seats),0)::int FROM ride_bookings b WHERE b.ride_id = r.id AND b.cancelled_at IS NULL)';
const optional = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const whole = (v, name, min, max) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) fail(400, `შეავსე ველი: ${name}`);
  return n;
};

export const upcomingRides = () => q(`SELECT r.id, r.from_label, r.to_label, r.departs_at, r.price, r.comment,
    r.seats - ${TAKEN} AS left, split_part(d.name, ' ', 1) AS driver, d.car,
    (SELECT round(avg(rating),1)::float FROM orders o WHERE o.driver_id = d.id AND o.rating IS NOT NULL) AS rating
  FROM rides r JOIN drivers d ON d.id = r.driver_id
  WHERE r.status='open' AND r.departs_at > now() AND d.status='approved' ORDER BY r.departs_at LIMIT 200`);

export async function createRide(driver, body) {
  const [{ overdue }] = await q(`SELECT ${overdueSql('$1', dueOf(await getSettings()))} AS overdue`, [driver.id]);
  if (overdue) fail(409, UNPAID);
  const departs = new Date(body.departsAt);
  const ahead = departs - Date.now();
  if (!(ahead > 15 * 60_000 && ahead < 30 * DAY)) fail(400, 'გასვლის დრო უნდა იყოს 15 წუთიდან 30 დღემდე მომავალში');
  const values = [driver.id, text(body.from, 'საიდან', 60), text(body.to, 'სად', 60), departs,
    whole(body.seats, 'ადგილები', 1, 8), whole(body.price, 'ფასი', 100, 100_000), optional(body.comment, 200)];
  return inTurn(`rides:${driver.id}`, async () => {
    const [{ n }] = await q(`SELECT count(*)::int AS n FROM rides WHERE driver_id=$1 AND status='open'`, [driver.id]);
    if (n >= 5) fail(409, 'ერთდროულად მაქსიმუმ 5 რეისი შეიძლება');
    const [ride] = await q(`INSERT INTO rides (driver_id,from_label,to_label,departs_at,seats,price,comment)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, values);
    return ride;
  });
}

export async function bookRide(body) {
  const id = rowId(body.ride), tel = phone(body.phone), name = text(body.name, 'სახელი', 40);
  const seats = whole(body.seats, 'ადგილები', 1, 8);
  if ((await q('SELECT 1 FROM blocked_phones WHERE phone=$1', [tel])).length) {
    fail(403, 'ამ ნომრიდან შეკვეთა შეზღუდულია. დაუკავშირდი დისპეტჩერს.');
  }
  // ადგილები რიგრიგობით ითვლება, რომ ორმა ერთი და იგივე ადგილი ვერ აიღოს.
  return inTurn(`tel:${tel}`, () => inTurn(`ride:${id}`, async () => {
    const [ride] = await q(`SELECT r.seats - ${TAKEN} AS left FROM rides r JOIN drivers d ON d.id=r.driver_id
      WHERE r.id=$1 AND r.status='open' AND r.departs_at > now() AND d.status='approved'`, [id]);
    if (!ride) fail(409, 'ამ რეისზე ჯავშანი აღარ მიიღება');
    if (seats > ride.left) fail(409, 'ამდენი თავისუფალი ადგილი აღარ არის');
    const [{ mine, total }] = await q(`SELECT count(*) FILTER (WHERE b.ride_id=$2)::int AS mine, count(*)::int AS total
      FROM ride_bookings b JOIN rides r ON r.id=b.ride_id
      WHERE b.phone=$1 AND b.cancelled_at IS NULL AND r.status='open' AND r.departs_at > now()`, [tel, id]);
    if (mine) fail(409, 'ამ რეისზე ამ ნომრით უკვე გაქვს ჯავშანი');
    if (total >= 4) fail(409, 'ამ ნომერზე ჯავშნების ლიმიტი შევსებულია');
    const token = randomToken();
    // რეისი შემოწმებასა და ჩაწერას შორის შეიძლება გაუქმდა.
    const made = await q(`INSERT INTO ride_bookings (ride_id,token,name,phone,seats,pickup)
      SELECT id,$2,$3,$4,$5,$6 FROM rides WHERE id=$1 AND status='open' RETURNING id`,
      [id, token, name, tel, seats, optional(body.pickup, 120)]);
    if (!made.length) fail(409, 'ამ რეისზე ჯავშანი აღარ მიიღება');
    return { token };
  }));
}

export async function getBooking(token) {
  const [b] = await q(`SELECT b.seats, b.pickup, b.cancelled_at, r.status, r.from_label, r.to_label, r.departs_at, r.price, r.comment,
      d.name AS driver, d.phone AS driver_phone, d.car, d.plate
    FROM ride_bookings b JOIN rides r ON r.id=b.ride_id JOIN drivers d ON d.id=r.driver_id WHERE b.token=$1`, [token]);
  if (!b) fail(404, 'ჯავშანი ვერ მოიძებნა');
  const { cancelled_at: cancelled, status, ...rest } = b;
  const state = cancelled ? 'cancelled' : status === 'cancelled' ? 'ride_cancelled' : b.departs_at < new Date() ? 'departed' : 'booked';
  if (state === 'cancelled' || state === 'ride_cancelled') delete rest.driver_phone;
  return { ...rest, state };
}

export async function cancelBooking(token) {
  const rows = await q(`UPDATE ride_bookings b SET cancelled_at=now() FROM rides r
    WHERE b.token=$1 AND r.id=b.ride_id AND b.cancelled_at IS NULL AND r.status='open' AND r.departs_at > now() RETURNING b.id`, [token]);
  if (!rows.length) fail(409, 'ეს მოქმედება ახლა შეუძლებელია');
}

const BOOKINGS = `COALESCE((SELECT json_agg(json_build_object('name', b.name, 'phone', b.phone, 'seats', b.seats, 'pickup', b.pickup,
    'uid', (SELECT y.uid FROM passengers y WHERE y.phone = b.phone)) ORDER BY b.id)
  FROM ride_bookings b WHERE b.ride_id = r.id AND b.cancelled_at IS NULL), '[]') AS bookings`;

export const driverRides = (driverId) => q(`SELECT r.id, r.from_label, r.to_label, r.departs_at, r.seats, r.price, r.comment, r.status, ${BOOKINGS}
  FROM rides r WHERE r.driver_id=$1 AND r.departs_at > now() - interval '3 days' ORDER BY r.departs_at`, [driverId]);

export const adminRides = () => q(`SELECT r.id, r.from_label, r.to_label, r.departs_at, r.seats, r.price, r.status,
    d.name AS driver, d.phone AS driver_phone, ${BOOKINGS}
  FROM rides r JOIN drivers d ON d.id=r.driver_id
  WHERE r.departs_at > now() - interval '7 days' ORDER BY (r.status='open') DESC, r.departs_at LIMIT 200`);

// მძღოლი რეისს მხოლოდ გასვლამდე აუქმებს (შემდეგ მოსაკრებელი ირიცხება); ადმინი ნებისმიერ ღიას.
export async function cancelRide(id, driverId = null) {
  const rows = await q(`UPDATE rides SET status='cancelled' WHERE id=$1 AND status='open'
    AND ($2::int IS NULL OR (driver_id=$2 AND departs_at > now())) RETURNING id`, [rowId(id), driverId]);
  if (!rows.length) fail(409, 'ეს მოქმედება ახლა შეუძლებელია');
}

// გასვლიდან ერთ საათში რეისი სრულდება და დაჯავშნილი ადგილებიდან მოსაკრებელი ირიცხება (ერთი ბრძანებით).
export async function closeRides() {
  if (Date.now() - (globalThis.__dtRides ?? 0) < 2000) return;
  globalThis.__dtRides = Date.now();
  const s = await getSettings();
  await q(`WITH done AS (
      UPDATE rides SET status='done' WHERE status='open' AND departs_at < now() - interval '1 hour' RETURNING id, driver_id, price
    )
    INSERT INTO ledger (driver_id,ride_id,amount,kind,note)
    SELECT d.driver_id, d.id, -round(sum(b.seats) * d.price * $1::numeric / 100)::int, 'commission', 'რეისის მოსაკრებელი №' || d.id
    FROM done d JOIN ride_bookings b ON b.ride_id = d.id AND b.cancelled_at IS NULL
    GROUP BY d.id, d.driver_id, d.price
    HAVING round(sum(b.seats) * d.price * $1::numeric / 100) > 0`, [Number(s.ride_commission_percent) || 0]);
}
