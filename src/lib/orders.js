import { q, expireOrders } from './db.js';
import { quote } from './trip.js';
import { randomToken } from './auth.js';
import { phone, text } from './validate.js';
import { fail } from './http.js';
import { inTurn } from './queue.js';
import { dispatch } from './dispatch.js';
import { getSettings } from './settings.js';
import { cleanExtras } from './extras.js';

const optional = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

// შეკვეთის შექმნა საიტიდან ან ადმინიდან. ფასი ყოველთვის სერვერზე ითვლება.
export async function createOrder(body, { admin = false, account = null } = {}) {
  const tel = phone(body.phone);
  const code = optional(body.companyCode, 40)?.toUpperCase();
  // ერთი ნომრის (და ერთი კომპანიის) შეკვეთები რიგრიგობით ითვლება, რომ ლიმიტები არ დაირღვეს.
  const locked = () => inTurn(`tel:${tel}`, () => (code ? inTurn(`co:${code}`, () => place(body, code, admin, account)) : place(body, null, admin, account)));
  const made = await (account ? inTurn(`acct:${account}`, locked) : locked());
  await dispatch(true);
  return made;
}

async function place(body, code, admin, account) {
  const name = text(body.name, 'სახელი', 40);
  const tel = phone(body.phone);
  if ((await q('SELECT 1 FROM blocked_phones WHERE phone=$1', [tel])).length) {
    fail(403, 'ამ ნომრიდან შეკვეთა შეზღუდულია. დაუკავშირდი დისპეტჩერს.');
  }
  const trip = await quote(body);
  if (trip.promoInvalid) fail(400, 'პრომო კოდი არ მოქმედებს');
  // ერთ ნომერს კოდი ერთხელ აქვს; გაუქმებული და ვადაგასული შეკვეთა არ ითვლება.
  if (trip.promo && (await q(`SELECT 1 FROM orders WHERE customer_phone=$1 AND promo=$2 AND status NOT IN ('cancelled','expired') LIMIT 1`,
    [tel, trip.promo])).length) fail(400, 'ეს პრომო კოდი ამ ნომერზე უკვე გამოყენებულია');
  const tariff = trip.tariffs.find((t) => t.id === body.tariff) || fail(400, 'აირჩიე ტარიფი');
  // მგზავრმა იმდენი უნდა გადაიხადოს, რამდენიც შეკვეთისას ნახა.
  if (body.expectedPrice != null && Number(body.expectedPrice) !== tariff.price) {
    fail(409, 'ფასი შეიცვალა. ნახე ახალი ფასი და დაადასტურე თავიდან.');
  }

  let scheduled = null;
  if (body.scheduledAt) {
    scheduled = new Date(body.scheduledAt);
    const ahead = scheduled - Date.now();
    if (!(ahead > 20 * 60_000 && ahead < 14 * 86400_000)) fail(400, 'დრო უნდა იყოს 20 წუთიდან 14 დღემდე მომავალში');
    const [{ n }] = await q(`SELECT count(*)::int AS n FROM orders WHERE customer_phone=$1 AND status='scheduled'`, [tel]);
    if (n >= 3) fail(409, 'ამ ნომერზე უკვე 3 წინასწარი შეკვეთაა');
  }

  const details = {};
  if (trip.kind === 'delivery') {
    details.recipient = text(body.recipient, 'მიმღების სახელი', 40);
    details.recipientPhone = phone(body.recipientPhone);
    details.item = text(body.item, 'რა იგზავნება', 100);
  }
  if (trip.kind === 'hourly') details.hours = trip.hours;

  let company = null;
  if (code) {
    [company] = await q('SELECT * FROM companies WHERE code=$1 AND active', [code]);
    if (!company) fail(400, 'კომპანიის კოდი არ მოქმედებს');
    if (company.monthly_limit) {
      const [{ spent }] = await q(`SELECT COALESCE(sum(price),0)::int AS spent FROM orders
        WHERE company_id=$1 AND status NOT IN ('cancelled','expired')
          AND date_trunc('month', created_at AT TIME ZONE 'Asia/Tbilisi') = date_trunc('month', now() AT TIME ZONE 'Asia/Tbilisi')`, [company.id]);
      if (spent + tariff.price > company.monthly_limit) fail(409, 'კომპანიის თვიური ლიმიტი ამოიწურა');
    }
  }

  await expireOrders();
  const settings = await getSettings();
  const max = Math.min(5, Math.max(1, Number(settings.max_active_orders) || 2));
  // ლიმიტი ნომერზეც მოქმედებს და ანგარიშზეც, რომ სხვადასხვა ნომრის ჩაწერით ბევრი მანქანა არ გაიძახონ.
  const [{ active }] = await q(`SELECT GREATEST(count(*) FILTER (WHERE customer_phone=$1), count(*) FILTER (WHERE account_uid=$2))::int AS active
    FROM orders WHERE (customer_phone=$1 OR account_uid=$2) AND status IN ('searching','assigned','arrived','ongoing')`, [tel, account]);
  if (!scheduled && active >= max) fail(409, 'ამ ნომერზე აქტიური შეკვეთების ლიმიტი შევსებულია');
  // გადაუხდელი გაუქმების საფასური ემატება ნაღდ შეკვეთას; მგზავრმა უნდა დაადასტუროს.
  let debt = 0, owed = null;
  if (!company) {
    [{ debt, owed }] = await q(`SELECT COALESCE(sum(amount),0)::int AS debt, array_agg(id) AS owed FROM fees
      WHERE (phone=$1 OR phone=(SELECT phone FROM passengers WHERE uid=$2)) AND paid_at IS NULL AND paid_order IS NULL`, [tel, account]);
    if (debt && !admin && Number(body.acceptDebt) !== debt) {
      fail(409, 'ამ ნომერზე გადაუხდელი გაუქმების საფასურია. ის ფასს დაემატება, დაადასტურე თავიდან.', { debt });
    }
  }
  const token = randomToken();
  const fromLabel = text(body.from?.label, 'საიდან', 160);
  let id;
  // კოდს ვიკავებთ ატომურად, რომ ლიმიტს პარალელურმა შეკვეთებმა არ გადააჭარბონ.
  if (trip.promo && !(await q('UPDATE promos SET used=used+1 WHERE code=$1 AND (max_uses=0 OR used<max_uses) RETURNING code', [trip.promo])).length) {
    fail(400, 'პრომო კოდი არ მოქმედებს');
  }
  try {
    [{ id }] = await q(`INSERT INTO orders (token,share_token,tariff,kind,status,scheduled_at,from_label,from_lat,from_lon,
        to_label,to_lat,to_lon,stops,comment,details,promo,discount,company_id,distance_m,duration_s,price,customer_name,customer_phone,surge,debt,night,fare,account_uid,extras)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29) RETURNING id`,
    [token, randomToken(), tariff.id, trip.kind, scheduled ? 'scheduled' : 'searching', scheduled,
      fromLabel, trip.from.lat, trip.from.lon,
      trip.kind === 'hourly' ? `${trip.hours} საათი მძღოლით` : text(body.to?.label, 'სად', 160), trip.to.lat, trip.to.lon,
      JSON.stringify(trip.stops), optional(body.comment, 200), JSON.stringify(details), trip.promo, tariff.discount,
      company?.id ?? null, trip.distanceM, trip.durationS, tariff.price + debt, name, tel, tariff.surge, debt, tariff.night, JSON.stringify(tariff.fare), account, cleanExtras(body.extras)]);
  } catch (e) {
    if (trip.promo) await q('UPDATE promos SET used=used-1 WHERE code=$1', [trip.promo]);
    throw e;
  }
  if (debt) await q('UPDATE fees SET paid_order=$2 WHERE id = ANY($1::int[])', [owed, id]);
  return { token, id };
}
