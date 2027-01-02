import { q } from '@/lib/db';
import { classRules } from '@/lib/classes';
import { REQUEST_FIELDS } from '@/lib/carrequest';
import { route } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { straightKm } from '@/lib/geo';
import { getSettings } from '@/lib/settings';
import { tick, offerSeconds, missedLimit } from '@/lib/dispatch';
import { overdueSql, balanceSql, dueOf } from '@/lib/money';

const FIELDS = `id,status,kind,tariff,price,distance_m,stops,comment,details,scheduled_at,arrived_at,arrived_far,wait_fee,debt,surge,night,
  (company_id IS NOT NULL) AS invoice,discount,from_label,from_lat,from_lon,to_label,to_lat,to_lon,extras`;
// მგზავრის საშუალო შეფასება მძღოლებისგან
const PASSENGER = `(SELECT round(avg(p.passenger_rating),1)::float FROM orders p WHERE p.customer_phone=o.customer_phone)`;
// მგზავრის ID: ცნობისთვის (საჩივარი, დარჩენილი ნივთი).
const UID = `(SELECT y.uid FROM passengers y WHERE y.phone=o.customer_phone)`;

// დისპეტჩერის წაუკითხავი პასუხები საჩივრებზე.
const unread = async (driver) => (await q(`SELECT count(*)::int AS n FROM report_messages m JOIN reports r ON r.id=m.report_id
  WHERE r.driver_id=$1 AND m.side='driver' AND m.from_staff AND m.read_at IS NULL`, [driver]))[0].n;

export const GET = route(async ({ req }) => {
  await tick();
  const d = await requireDriver(req);
  const s = await getSettings();
  const me = { name: d.name, car: d.car, plate: d.plate, class: d.class, status: d.status, online: d.online, located: d.lat != null,
    color: d.color, year: d.car_year, seats: d.seats, ac: d.ac,
    vip: d.vip, paused: !d.online && missedLimit(s) > 0 && d.missed >= missedLimit(s) ? d.missed : 0 };
  const docs = (await q('SELECT kind FROM driver_docs WHERE driver_id=$1', [d.id])).map((r) => r.kind);
  const [request = null] = await q(`SELECT ${REQUEST_FIELDS} FROM class_requests WHERE driver_id=$1 ORDER BY id DESC LIMIT 1`, [d.id]);
  const car = { request, rules: classRules(s) };
  const mine = await q(
    `SELECT ${FIELDS},queued,customer_name,customer_phone, ${PASSENGER} AS passenger, ${UID} AS uid,
       EXTRACT(EPOCH FROM now() - GREATEST(arrived_at, scheduled_at))::int AS waited,
       (SELECT count(*)::int FROM messages m WHERE m.order_id=o.id AND m.sender='passenger') AS messages
     FROM orders o WHERE driver_id=$1 AND status IN ('assigned','arrived','ongoing')`, [d.id]);
  // დაუდასტურებელს შეკვეთები არ ეჩვენება; დაბლოკილს — მხოლოდ უკვე დაწყებული მგზავრობა.
  if (d.status !== 'approved' && !mine.some((o) => d.status === 'blocked' && o.status === 'ongoing')) {
    return { me, docs, ...car, order: null, next: null, available: [], trips: [], rating: null, dispatcher: s.dispatcher_phone, support: await unread(d.id) };
  }
  const order = mine.find((o) => !o.queued) ?? null;
  const next = mine.find((o) => o.queued) ?? null;

  // შეთავაზება მხოლოდ ერთია; მგზავრის სახელი და ნომერი აღებამდე არ ჩანს.
  let available = [];
  if (d.online) {
    const seconds = offerSeconds(s);
    const from = order ? { lat: order.to_lat, lon: order.to_lon } : d.lat == null ? null : d;
    const rows = await q(`SELECT ${FIELDS}, ${PASSENGER} AS passenger,
        GREATEST(0, $2 - EXTRACT(EPOCH FROM now() - offered_at))::int AS seconds_left
      FROM orders o WHERE status='searching' AND offered_to=$1`, [d.id, seconds]);
    available = rows.map(({ details, comment, ...o }) => ({ ...o, hours: details.hours, next: !!order,
      away_km: from ? straightKm(from, { lat: o.from_lat, lon: o.from_lon }) : null }));
  }

  const day = `(finished_at AT TIME ZONE 'Asia/Tbilisi')::date`, today = `(now() AT TIME ZONE 'Asia/Tbilisi')::date`;
  const [sums] = await q(
    `SELECT count(*) FILTER (WHERE ${day} = ${today})::int AS count,
            COALESCE(sum(price - debt + discount) FILTER (WHERE ${day} = ${today}),0)::int AS sum,
            COALESCE(sum(price - debt + discount) FILTER (WHERE ${day} > ${today} - 7),0)::int AS week,
            COALESCE(sum(price - debt + discount) FILTER (WHERE ${day} > ${today} - 30),0)::int AS month
     FROM orders WHERE driver_id=$1 AND status='completed' AND finished_at > now() - interval '32 days'`, [d.id]);
  const trips = await q(
    `SELECT id,price,from_label,to_label,to_char(finished_at AT TIME ZONE 'Asia/Tbilisi','DD.MM HH24:MI') AS at, ${UID} AS uid
     FROM orders o WHERE driver_id=$1 AND status='completed' ORDER BY finished_at DESC LIMIT 20`, [d.id]);
  const [{ rating }] = await q('SELECT round(avg(rating),2)::float AS rating FROM orders WHERE driver_id=$1 AND rating IS NOT NULL', [d.id]);
  const due = dueOf(s);
  const [{ balance, overdue }] = await q(`SELECT ${balanceSql('$1')} AS balance, ${overdueSql('$1', due)} AS overdue`, [d.id]);
  return { me, docs, ...car, order, next, available, today: sums, trips, rating, balance, overdue, payDay: due.day, payHour: due.hour,
    support: await unread(d.id),
    wait: { free: Number(s.wait_free_min) || 0, perMin: Number(s.wait_per_min) || 0 }, dispatcher: s.dispatcher_phone };
});
