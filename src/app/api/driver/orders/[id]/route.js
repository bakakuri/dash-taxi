import { rowId } from '@/lib/validate';
import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireDriver, canWork } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { overdueSql, payHour, UNPAID } from '@/lib/money';
import { dispatch } from '@/lib/dispatch';
import { meters, ARRIVE_M } from '@/lib/nav';

// ლოდინი ითვლება მისვლიდან, წინასწარ შეკვეთაზე კი არა უადრეს დანიშნული დროისა.
const SINCE = 'GREATEST(COALESCE(arrived_at, now()), scheduled_at)';

export const POST = route(async ({ req, params, body }) => {
  const d = await requireDriver(req);
  if (d.status !== 'approved' && !(body.action === 'complete' && (await canWork(d)))) fail(403, 'ანგარიში ჯერ არ არის დადასტურებული');
  const id = rowId(params.id);
  const s = await getSettings();
  const mine = 'id=$1 AND driver_id=$2 AND NOT queued';
  let rows = [];
  if (body.action === 'accept') {
    if (!d.online) fail(409, 'ჯერ ჩაირთე ხაზზე');
    const [{ overdue, balance }] = await q(`SELECT ${overdueSql('$1', payHour(s))} AS overdue,
      COALESCE((SELECT sum(amount) FROM ledger WHERE driver_id=$1),0)::int AS balance`, [d.id]);
    if (overdue) fail(409, UNPAID);
    const limit = Number(s.debt_limit) || 0;
    if (limit && balance < -limit) fail(409, 'დავალიანება ლიმიტს აჭარბებს. შეავსე ბალანსი.');
    try {
      // აღება შეუძლია მხოლოდ იმას, ვისაც შესთავაზეს. მგზავრობისას აღებული ხდება „შემდეგი“.
      rows = await q(`UPDATE orders SET status='assigned', driver_id=$1, accepted_at=now(), offered_to=NULL,
          queued = EXISTS (SELECT 1 FROM orders c WHERE c.driver_id=$1 AND c.status IN ('assigned','arrived','ongoing') AND NOT c.queued)
        WHERE id=$2 AND status='searching' AND offered_to=$1 RETURNING id`, [d.id, id]);
    } catch (e) {
      if (e.code === '23505') fail(409, 'ჯერ დაასრულე მიმდინარე შეკვეთა');
      throw e;
    }
    if (!rows.length) fail(409, 'შეკვეთა უკვე აიღეს ან გაუქმდა');
  } else if (body.action === 'decline') {
    rows = await q(`UPDATE orders SET declined=array_append(declined,$2::int), declined_at=now(), offered_to=NULL, offered_at=NULL
      WHERE id=$1 AND offered_to=$2 AND status='searching' RETURNING id`, [id, d.id]);
    if (!rows.length) return; // შეთავაზებას უკვე ვადა გაუვიდა
  } else if (body.action === 'release') {
    rows = await q(`UPDATE orders SET status='searching', driver_id=NULL, queued=false, accepted_at=NULL, created_at=now(),
        declined=array_append(declined,$2::int), declined_at=now(), offered_to=NULL, offered_at=NULL
      WHERE id=$1 AND driver_id=$2 AND status IN ('assigned','arrived') RETURNING id`, [id, d.id]);
    if (rows.length) await q('DELETE FROM messages WHERE order_id=$1', [id]);
  } else if (body.action === 'rate') {
    const stars = Number(body.stars);
    if (![1, 2, 3, 4, 5].includes(stars)) fail(400, 'შეფასება 1-დან 5-მდე');
    rows = await q(`UPDATE orders SET passenger_rating=$3 WHERE id=$1 AND driver_id=$2 AND status='completed'
      AND passenger_rating IS NULL RETURNING id`, [id, d.id, stars]);
  } else if (body.action === 'arrived') {
    // შორიდან (ან GPS-ის გარეშე) მონიშვნა არ იკრძალება, რადგან რუკაზე წერტილი შეიძლება არაზუსტი იყოს
    // და მგზავრობა გაიჭედებოდა. მაგრამ ასეთ შეკვეთაზე ლოდინი და საფასური აღარ ირიცხება.
    const fresh = d.lat != null && Date.now() - new Date(d.seen_at).getTime() < 120_000;
    const here = Number.isFinite(body.lat) && Number.isFinite(body.lon) ? body : fresh ? d : null;
    const [o] = await q(`SELECT from_lat, from_lon FROM orders WHERE ${mine} AND status='assigned'`, [id, d.id]);
    const far = !here || !o || meters([here.lon, here.lat], [o.from_lon, o.from_lat]) > ARRIVE_M;
    rows = await q(`UPDATE orders SET status='arrived', arrived_at=now(), arrived_far=$3 WHERE ${mine} AND status='assigned' RETURNING id`,
      [id, d.id, far]);
  } else if (body.action === 'start') {
    // ფასიანი ლოდინი: უფასო წუთების შემდეგ ყოველი დაწყებული წუთი. საათობრივზე არ ითვლება.
    const fee = `(CASE WHEN kind='hourly' OR arrived_far THEN 0 ELSE $3::int * GREATEST(0,
      CEIL(EXTRACT(EPOCH FROM now() - ${SINCE}) / 60.0)::int - $4::int) END)`;
    rows = await q(`UPDATE orders SET status='ongoing', wait_fee=${fee}, price=price+${fee}
      WHERE ${mine} AND status='arrived' RETURNING id`, [id, d.id, Number(s.wait_per_min) || 0, Number(s.wait_free_min) || 0]);
  } else if (body.action === 'noshow') {
    const wait = Math.max(5, Number(s.wait_free_min) || 0);
    rows = await q(`WITH done AS (
        UPDATE orders SET status='cancelled', cancelled_by='noshow', finished_at=now()
        WHERE ${mine} AND status='arrived' AND NOT arrived_far AND ${SINCE} < now() - make_interval(mins => $3::int)
        RETURNING id, customer_phone, driver_id, company_id
      ), fee AS (
        INSERT INTO fees (phone,amount,from_order,driver_id)
        SELECT customer_phone, $4::int, id, driver_id FROM done WHERE $4::int > 0 AND company_id IS NULL
        ON CONFLICT (from_order) DO NOTHING
      ) SELECT id FROM done`, [id, d.id, wait, Number(s.cancel_fee) || 0]);
  } else if (body.action === 'complete') {
    // დასრულება და ყველა ანგარიშსწორება ერთი ბრძანებაა: ან ყველაფერი ჩაიწერება, ან არაფერი.
    //  ნაღდი: მძღოლს ერიცხება საკომისიო და სხვისი გაუქმების საფასური, რომელიც ფასში შედიოდა.
    //  ინვოისი: ფულს კომპანია იხდის, ამიტომ მძღოლს ფასი ბალანსზე ერიცხება.
    //  პრომო: ფასდაკლებას ადმინი ფარავს. მძღოლს ერიცხება ბალანსზე, საკომისიო კი სრული ფასიდან ითვლება.
    rows = await q(`WITH done AS (
        UPDATE orders SET status='completed', finished_at=now()
        WHERE ${mine} AND status='ongoing' RETURNING id, price, debt, discount, company_id
      ), money AS (
        INSERT INTO ledger (driver_id,order_id,amount,kind,note)
        SELECT $2::int, id, -round((price - debt + discount) * $3::numeric / 100)::int, 'commission', 'საკომისიო №' || id FROM done WHERE $3::numeric > 0
        UNION ALL SELECT $2::int, id, discount, 'promo', 'პრომო ანაზღაურება №' || id FROM done WHERE discount > 0
        UNION ALL SELECT $2::int, id, -debt, 'fee_out', 'წინა გაუქმების საფასური №' || id FROM done WHERE debt > 0
        UNION ALL SELECT $2::int, id, price, 'invoice', 'ინვოისის შეკვეთა №' || id FROM done WHERE company_id IS NOT NULL
      ), paid AS (
        UPDATE fees SET paid_at=now() WHERE paid_order IN (SELECT id FROM done) AND paid_at IS NULL
        RETURNING driver_id, amount, from_order
      ), back AS (
        INSERT INTO ledger (driver_id,order_id,amount,kind,note)
        SELECT driver_id, from_order, amount, 'fee_in', 'გაუქმების საფასური №' || from_order FROM paid
      ) SELECT id FROM done`, [id, d.id, Number(s.commission_percent) || 0]);
  } else fail(400, 'უცნობი მოქმედება');
  if (!rows.length) fail(409, 'ეს მოქმედება ახლა შეუძლებელია');
  // პასუხი გასცა: გამოტოვებულების მთვლელი ნულდება.
  if (body.action === 'accept' || body.action === 'decline') await q('UPDATE drivers SET missed=0 WHERE id=$1 AND missed > 0', [d.id]);
  if (['release', 'decline', 'complete', 'noshow'].includes(body.action)) await dispatch(true);
});
