import { randomBytes } from 'node:crypto';
import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireStaff, hashPassword } from '@/lib/auth';
import { cancelRide } from '@/lib/rides';
import { createOrder } from '@/lib/orders';
import { DEFAULTS, WHOLE, getSettings, resetSettings } from '@/lib/settings';
import { parseWindows, clockMinutes } from '@/lib/surge';
import { overdueSql, balanceSql, dueOf, COMPLETE_SQL } from '@/lib/money';
import { dispatch } from '@/lib/dispatch';
import { CAN_SERVE } from '@/lib/pricing';
import { carName, carModel, classify, reclassify, COLORS } from '@/lib/classes';
import { catalog, classRules, listed, ownCars } from '@/lib/classrules';
import { phone, point, text } from '@/lib/validate';

const int = (v, name, min = 0, max = 10_000_000) => {
  const n = Number(v || 0);
  if (!Number.isInteger(n) || n < min || n > max) fail(400, `არასწორი რიცხვი: ${name}`);
  return n;
};
const date = (v) => {
  if (!v) return null;
  const d = new Date(`${v}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) fail(400, 'არასწორი თარიღი');
  return v;
};
const code = (v) => {
  const c = String(v ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,20}$/.test(c)) fail(400, 'კოდი: 3-20 ლათინური ასო ან ციფრი');
  return c;
};

const newPassword = () => randomBytes(6).toString('base64url') + '1a';
const driverFields = (b, password = null) => [text(b.name, 'სახელი', 60), phone(b.phone), password,
  text(b.car, 'მანქანა', 60), text(b.plate, 'სახელმწიფო ნომერი', 12).toUpperCase()];

// ადმინის ხელით ჩაწერილი ზუსტი სახელი (როცა მოდელი სიაში არ არის).
const typedName = (v) => (String(v ?? '').trim() ? text(v, 'მანქანის სახელი', 40) : null);
// მანქანა: ხელით ჩაწერილი, ან სიიდან არჩეული (brand, model); ორივეს გარეშე რჩება გადმოცემული სახელი.
const pickCar = async (b) => {
  const typed = typedName(b.custom);
  if (typed) return { ...b, car: typed };
  if (!b.brand) return b;
  return { ...b, car: listed(classRules(await getSettings()), b.brand, b.model) ?? fail(400, 'აირჩიე მარკა და მოდელი სიიდან') };
};
// მანქანის მონაცემები ადმინის ფორმიდან; შეუვსებელი არ იცვლება.
const carData = (b) => ({
  color: b.color ? (COLORS.includes(b.color) ? b.color : fail(400, 'აირჩიე ფერი')) : null,
  year: int(b.year, 'წელი', 0, 2100) || null, seats: int(b.seats, 'ადგილები', 0, 20) || null,
  ac: b.car_data ? ['on', '1', true].includes(b.ac) : null,
});

// ჯერ ყველა მოწმდება, მერე ინახება: ერთი შეცდომა ნახევარს არ შეინახავს.
function checkSettings(b) {
  const save = [];
  const TEXT = ['dispatcher_phone', 'company_name', 'company_id', 'company_address', 'company_email', 'surge_windows', 'night_from', 'night_to'];
  for (const key of Object.keys(DEFAULTS)) {
    if (b[key] === undefined) continue;
    const v = String(b[key]).trim().slice(0, 200);
    if (!TEXT.includes(key) && !(Number(v) >= 0 && Number(v) <= 10_000_000)) fail(400, 'არასწორი რიცხვი');
    if (WHOLE.includes(key) && !Number.isInteger(Number(v))) fail(400, 'წუთები, წამები და რაოდენობა მთელი რიცხვით ჩაწერე');
    if (key === 'surge_windows' && !parseWindows(v)) fail(400, 'პიკის საათები ჩაწერე ასე: 08:00-10:00=1.3, 17:00-19:00=1.5');
    if (key === 'surge_now' && (Number(v) < 1 || Number(v) > 3)) fail(400, 'კოეფიციენტი 1-დან 3-მდე');
    if (key === 'pay_day' && !(Number.isInteger(Number(v)) && Number(v) <= 7)) fail(400, 'აირჩიე ვადის დღე');
    if (key === 'pay_hour' && !(Number.isInteger(Number(v)) && Number(v) <= 23)) fail(400, 'საათი 0-დან 23-მდე');
    if (key === 'vip_radius_km' && Number(v) > 5) fail(400, 'VIP რადიუსი მაქსიმუმ 5 კმ');
    if (key === 'missed_limit' && !(Number.isInteger(Number(v)) && Number(v) <= 20)) fail(400, 'გამოტოვებული შეთავაზებები: 0-დან 20-მდე');
    if (['commission_percent', 'ride_commission_percent'].includes(key) && Number(v) > 50) fail(400, 'მოსაკრებელი მაქსიმუმ 50%');
    if (key === 'push_minutes' && !(Number.isInteger(Number(v)) && Number(v) <= 60)) fail(400, 'წუთები: 0-დან 60-მდე');
    if (['night_from', 'night_to'].includes(key) && clockMinutes(v) == null) fail(400, 'ღამის საათი ჩაწერე ასე: 23:00');
    if (key === 'night_percent' && Number(v) > 200) fail(400, 'ღამის ნამატი მაქსიმუმ 200%');
    if (['night_fixed', 'surge_fixed', 'fixed_on'].includes(key) && !['0', '1'].includes(v)) fail(400, 'არასწორი მნიშვნელობა');
    if (key === 'price_round' && !['10', '50', '100'].includes(v)) fail(400, 'დამრგვალება: 0.10, 0.50 ან 1 ₾');
    if (['eco_seats', 'van_seats'].includes(key) && !(Number(v) >= 1 && Number(v) <= 20)) fail(400, 'ადგილები: 1-დან 20-მდე');
    save.push([key, v]);
  }
  return save;
}
async function writeSettings(rows) {
  for (const row of rows) await q('INSERT INTO settings VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2', row);
  resetSettings();
}

// კატეგორიის ცვლილების შემდეგ ძველი შეთავაზებები ბრუნდება და შეკვეთები თავიდან ნაწილდება.
async function moved(ids) {
  if (!ids.length) return;
  await q(`UPDATE orders SET offered_to=NULL, offered_at=NULL WHERE offered_to = ANY($1::int[]) AND status='searching'`, [ids]);
  await dispatch(true);
}
// მძღოლს შეტყობინება (თუ გამოწერილი აქვს).
const tell = (driver, event) => q('SELECT queue_driver($1,$2,NULL,NULL)', [event, driver]);
const recategorize = async (driver = null) => {
  const ids = await reclassify(q, classRules(await getSettings()), driver);
  await moved(ids);
  for (const id of ids) await tell(id, 'car_class');
  return ids.length;
};

// ტარიფის ველები და მათი ზღვრები (თანხა თეთრებში, მანძილი მეტრებში).
const TARIFF = { base: 100_000, per_km: 100_000, per_min: 100_000, min_price: 100_000, hourly: 100_000,
  free_m: 1_000_000, far_from_m: 1_000_000, far_per_km: 100_000, night_fee: 100_000, stop_fee: 100_000 };

const ACTIONS = {
  async settings(b) {
    const rows = checkSettings(b);
    await writeSettings(rows);
    if (rows.some(([key]) => ['eco_seats', 'van_seats'].includes(key))) await recategorize();
  },
  // ერთი მარკის მოდელების წლები. ინახება მხოლოდ კატალოგისგან განსხვავებული (და დამატებული) მოდელები.
  async 'cars.set'(b) {
    const brand = String(b.brand ?? '');
    const base = Object.hasOwn(catalog(), brand) ? new Map(catalog()[brand].map(([m, c, x]) => [m, [c, x]])) : fail(400, 'აირჩიე მარკა');
    const rows = Array.isArray(b.rows) && b.rows.length <= 400 ? b.rows : fail(400, 'სია არასწორია');
    const year = (v) => { const n = int(v, 'წელი', 0, 2100); return !n || n >= 1980 ? n : fail(400, 'წელი ჩაწერე ასე: 2015'); };
    const own = ownCars(await getSettings());
    const mine = { ...own[brand] };
    for (const row of rows) {
      const typed = text(row[0], 'მოდელი', 30, 1), years = [year(row[1]), year(row[2])];
      // უკვე არსებული (სხვა რეგისტრით ჩაწერილიც) იგივე მოდელია.
      const model = [...base.keys(), ...Object.keys(mine)].find((m) => m.toLowerCase() === typed.toLowerCase()) ?? typed;
      if (/[;=]/.test(model) || !/[a-z0-9]/i.test(model)) fail(400, 'მოდელი ლათინურად ჩაწერე');
      const was = base.get(model);
      if (was && was[0] === years[0] && was[1] === years[1]) delete mine[model];
      else mine[model] = years;
    }
    if (Object.keys(mine).length) own[brand] = mine; else delete own[brand];
    const saved = JSON.stringify(own);
    if (saved.length > 60_000) fail(400, 'ცვლილება ძალიან ბევრია');
    await writeSettings([['car_overrides', saved]]);
    return { changed: await recategorize() };
  },
  // ფასების გვერდი: ტარიფები, ნამატები და ფიქსირებული ფასები ერთად ინახება.
  async 'prices.save'(b) {
    const known = (await q('SELECT id FROM tariffs')).map((t) => t.id);
    const tariffs = Object.entries(b.tariffs ?? {}).map(([id, t]) => {
      if (!known.includes(id)) fail(404, 'ტარიფი ვერ მოიძებნა');
      return [id, ...Object.entries(TARIFF).map(([k, max]) => {
        if (t?.[k] == null) fail(400, 'არასწორი თანხა');
        return int(t[k], 'თანხა', 0, max);
      }), t.active !== false];
    });
    const places = Object.entries(b.places ?? {}).map(([id, prices]) => [int(id, 'id'),
      JSON.stringify(Object.fromEntries(Object.entries(prices ?? {}).filter(([k]) => known.includes(k))
        .map(([k, v]) => [k, int(v, 'ფასი', 0, 1_000_000)]).filter(([, v]) => v > 0)))]);
    const settings = checkSettings(b.settings ?? {});
    const columns = [...Object.keys(TARIFF), 'active'].map((k, i) => `${k}=$${i + 2}`).join(',');
    for (const row of tariffs) await q(`UPDATE tariffs SET ${columns} WHERE id=$1`, row);
    for (const row of places) await q('UPDATE places SET prices=$2 WHERE id=$1', row);
    await writeSettings(settings);
  },
  async 'place.save'(b) {
    if (!['village', 'landmark', 'city', 'airport'].includes(b.kind)) fail(400, 'აირჩიე ტიპი');
    const p = point(b, 'რუკაზე წერტილი');
    const prices = Object.fromEntries(Object.entries(b.prices ?? {}).map(([k, v]) => [k, int(v, 'ფასი')]).filter(([, v]) => v > 0));
    await q(`INSERT INTO places (kind,name,lat,lon,prices) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (kind,name) DO UPDATE SET lat=$3, lon=$4, prices=$5`, [b.kind, text(b.name, 'სახელი', 60), p.lat, p.lon, JSON.stringify(prices)]);
  },
  async 'place.delete'(b) { await q('DELETE FROM places WHERE id=$1', [int(b.id, 'id')]); },
  async 'promo.save'(b) {
    const percent = int(b.percent, '%', 0, 100), amount = int(b.amount, 'თანხა');
    if (!percent && !amount) fail(400, 'მიუთითე პროცენტი ან თანხა');
    await q(`INSERT INTO promos (code,percent,amount,max_uses,expires_on) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (code) DO UPDATE SET percent=$2, amount=$3, max_uses=$4, expires_on=$5, active=true`,
    [code(b.code), percent, amount, int(b.max_uses, 'რაოდენობა'), date(b.expires_on)]);
  },
  async 'promo.delete'(b) { await q('DELETE FROM promos WHERE code=$1', [String(b.code)]); },
  async 'company.save'(b) {
    await q(`INSERT INTO companies (name,code,monthly_limit) VALUES ($1,$2,$3)
      ON CONFLICT (code) DO UPDATE SET name=$1, monthly_limit=$3, active=true`,
    [text(b.name, 'კომპანია', 80), code(b.code), int(b.monthly_limit, 'ლიმიტი', 0, 100_000_000)]);
  },
  // კომპანია არ იშლება, რომ ძველი ინვოისები დარჩეს.
  async 'company.disable'(b) { await q('UPDATE companies SET active=false WHERE id=$1', [int(b.id, 'id')]); },
  async 'block.add'(b) {
    await q('INSERT INTO blocked_phones (phone,reason) VALUES ($1,$2) ON CONFLICT (phone) DO NOTHING',
      [phone(b.phone), String(b.reason ?? '').slice(0, 100)]);
  },
  async 'block.remove'(b) { await q('DELETE FROM blocked_phones WHERE phone=$1', [String(b.phone)]); },
  async 'order.create'(b) { return { id: (await createOrder(b, { admin: true })).id }; },
  // მძღოლის მოხსნა: შეკვეთა თავიდან იძებს სხვას.
  async 'order.release'(b) {
    const id = int(b.id, 'id');
    const [o] = await q(`SELECT driver_id FROM orders WHERE id=$1 AND status IN ('assigned','arrived')`, [id]);
    const rows = o ? await q(`UPDATE orders SET status='searching', driver_id=NULL, queued=false, accepted_at=NULL, arrived_at=NULL,
        arrived_far=false, created_at=now(), declined=array_append(declined,$2::int), declined_at=now(), offered_to=NULL, offered_at=NULL
      WHERE id=$1 AND driver_id=$2 AND status IN ('assigned','arrived') RETURNING id`, [id, o.driver_id]) : [];
    if (!rows.length) fail(409, 'ამ შეკვეთას მძღოლს ვეღარ მოხსნი');
    await q('DELETE FROM messages WHERE order_id=$1', [id]);
    await q(`SELECT queue_driver('dropped', $1, $2, NULL)`, [o.driver_id, id]);
    await dispatch(true);
  },
  // მძღოლს „დასრულება“ დაავიწყდა: ანგარიშსწორება ისეთივეა, როგორც მისი დაჭერისას.
  async 'order.complete'(b) {
    const id = int(b.id, 'id'), s = await getSettings();
    const [o] = await q(`SELECT driver_id FROM orders WHERE id=$1 AND status='ongoing'`, [id]);
    const rows = o ? await q(COMPLETE_SQL, [id, o.driver_id, Number(s.commission_percent) || 0]) : [];
    if (!rows.length) fail(409, 'დასრულება მხოლოდ დაწყებული მგზავრობისას შეიძლება');
    await dispatch(true);
  },
  async 'driver.add'(b) {
    if (b.class !== 'auto' && !Object.hasOwn(CAN_SERVE, b.class)) fail(400, 'აირჩიე მანქანის კლასი');
    const values = await pickCar(b), data = carData(b);
    const title = data.color && values.car ? carName(values.car, data.color) : values.car;
    const password = newPassword();
    try {
      const manual = b.class !== 'auto';
      const [{ id }] = await q(`INSERT INTO drivers (name,phone,password,car,plate,class,status,class_manual) VALUES ($1,$2,$3,$4,$5,$6,'approved',$7) RETURNING id`,
        [...driverFields({ ...values, car: title }, await hashPassword(password)), manual ? b.class : 'eco', manual]);
      await q('UPDATE drivers SET color=$2, car_year=$3, seats=$4, ac=$5 WHERE id=$1', [id, data.color, data.year, data.seats, data.ac]);
      if (!manual) await reclassify(q, classRules(await getSettings()), id);
      return { id, password };
    } catch (e) {
      if (e.code === '23505') fail(409, 'ეს ნომერი უკვე რეგისტრირებულია');
      throw e;
    }
  },
  async 'driver.save'(b) {
    const [name, tel, , model, plate] = driverFields(await pickCar(b));
    // მანქანის მონაცემები: შევსებულის მიხედვით კატეგორია ავტომატურად გადაითვლება.
    const { color, year, seats, ac } = carData(b);
    const car = color ? carName(carModel(model, color), color) : model;
    try {
      const rows = await q(`UPDATE drivers SET name=$2, phone=$3, car=$4, plate=$5, note=$6,
          color=COALESCE($7,color), car_year=COALESCE($8,car_year), seats=COALESCE($9,seats), ac=COALESCE($10,ac) WHERE id=$1 RETURNING id`,
        [int(b.id, 'id'), name, tel, car, plate, String(b.note ?? '').trim().slice(0, 500), color, year, seats, ac]);
      if (!rows.length) fail(404, 'მძღოლი ვერ მოიძებნა');
      await recategorize(rows[0].id);
    } catch (e) {
      if (e.code === '23505') fail(409, 'ეს ნომერი სხვა მძღოლს აქვს');
      throw e;
    }
  },
  async 'driver.offline'(b) {
    const id = int(b.id, 'id');
    await q('UPDATE drivers SET online=false WHERE id=$1', [id]);
    await q(`UPDATE orders SET offered_to=NULL, offered_at=NULL WHERE offered_to=$1 AND status='searching'`, [id]);
    await dispatch(true);
  },
  // კოდი დაავიწყდა: ანგარიშის კოდი იშლება, მგზავრი თავიდან რეგისტრირდება (ID იგივე რჩება).
  async 'passenger.reset'(b) {
    const [p] = await q('UPDATE passengers SET pin=NULL, registered_at=NULL WHERE phone=$1 RETURNING uid', [String(b.phone)]);
    if (!p) fail(404, 'მომხმარებელი ვერ მოიძებნა');
    await q('DELETE FROM sessions WHERE passenger_uid=$1', [p.uid]);
  },
  async 'passenger.note'(b) {
    await q('INSERT INTO passengers (phone,note) VALUES ($1,$2) ON CONFLICT (phone) DO UPDATE SET note=$2',
      [phone(b.phone), String(b.note ?? '').trim().slice(0, 500)]);
  },
  async 'fee.forgive'(b) { await q('DELETE FROM fees WHERE id=$1 AND paid_at IS NULL AND paid_order IS NULL', [int(b.id, 'id')]); },
  async 'address.delete'(b) { await q(`DELETE FROM addresses WHERE id=$1 AND source <> 'osm'`, [int(b.id, 'id', 0, 2_000_000_000)]); },
  async 'order.assign'(b) {
    const s = await getSettings(), driver = int(b.driver, 'მძღოლი'), limit = Number(s.debt_limit) || 0;
    try {
      const [{ overdue, balance }] = await q(`SELECT ${overdueSql('$1', dueOf(s))} AS overdue, ${balanceSql('$1')} AS balance`, [driver]);
      if (overdue) fail(409, 'მძღოლს მოსაკრებელი აქვს გადასახდელი');
      if (limit && balance < -limit) fail(409, 'მძღოლის დავალიანება ლიმიტს აჭარბებს');
      const rows = await q(`UPDATE orders SET status='assigned', driver_id=d.id, accepted_at=now(), offered_to=NULL, queued=false
        FROM drivers d WHERE orders.id=$1 AND orders.status='searching' AND d.id=$2 AND d.status='approved' RETURNING orders.id`,
      [int(b.id, 'id'), driver]);
      if (!rows.length) fail(409, 'შეკვეთა აღარ არის თავისუფალი');
      // ამ მძღოლისთვის გაგზავნილი სხვა შეთავაზება შემდეგს გადაეცემა.
      await q(`UPDATE orders SET offered_to=NULL, offered_at=NULL WHERE offered_to=$1 AND status='searching'`, [driver]);
      await dispatch(true);
    } catch (e) {
      if (e.code === '23505') fail(409, 'მძღოლს უკვე აქვს შეკვეთა');
      throw e;
    }
  },
  // მძღოლის მოთხოვნა: დადასტურება (სხვა კლასითაც შეიძლება) ან უარი მიზეზით.
  async 'class.decide'(b) {
    const id = int(b.request, 'id');
    const [r] = await q(`SELECT * FROM class_requests WHERE id=$1 AND status='pending'`, [id]);
    if (!r) fail(409, 'მოთხოვნა უკვე განხილულია');
    if (!b.approve) {
      await q(`UPDATE class_requests SET status='rejected', reason=$2, decided_at=now() WHERE id=$1 AND status='pending'`,
        [id, text(b.reason, 'მიზეზი', 200)]);
      await tell(r.driver_id, 'car_no');
      return;
    }
    // „სხვა“ არჩეულზე ადმინი ზუსტ სახელს წერს; კატეგორიაც მისით დგინდება.
    const car = typedName(b.car) ?? r.car;
    // 'auto' ან ცარიელი: კატეგორია წესით; სხვა არჩევანი ხელით მინიჭებად რჩება.
    const auto = classify({ ...r, model: car, year: r.car_year }, classRules(await getSettings()));
    const cls = !b.class || b.class === 'auto' ? auto : b.class;
    if (!Object.hasOwn(CAN_SERVE, cls)) fail(400, 'აირჩიე მანქანის კლასი');
    const rows = await q(`WITH r AS (UPDATE class_requests SET status='approved', granted=$2, car=$5, decided_at=now()
        WHERE id=$1 AND status='pending' RETURNING *)
      UPDATE drivers d SET class=$2, class_manual=$4, car=$3, plate=r.plate, color=r.color, car_year=r.car_year, seats=r.seats, ac=r.ac,
        status=CASE WHEN d.status='pending' THEN 'approved' ELSE d.status END
      FROM r WHERE d.id=r.driver_id AND d.status <> 'blocked' RETURNING d.id`, [id, cls, carName(car, r.color), cls !== auto, car]);
    if (!rows.length) fail(409, 'მოთხოვნა უკვე განხილულია ან მძღოლი დაბლოკილია');
    await moved([rows[0].id]);
    await tell(rows[0].id, 'car_ok');
  },
  // კატეგორიის ხელით მინიჭება მძღოლის ბარათიდან; 'auto' წესს უბრუნებს.
  async 'driver.class'(b) {
    const auto = b.class === 'auto';
    if (!auto && !Object.hasOwn(CAN_SERVE, b.class)) fail(400, 'აირჩიე მანქანის კლასი');
    const id = int(b.id, 'id');
    const rows = await q(`WITH o AS (SELECT class AS was FROM drivers WHERE id=$1)
      UPDATE drivers SET class=COALESCE($2,class), class_manual=$3 FROM o WHERE id=$1 RETURNING id, was`, [id, auto ? null : b.class, !auto]);
    if (!rows.length) fail(404, 'მძღოლი ვერ მოიძებნა');
    if (auto) await recategorize(id);
    else if (rows[0].was !== b.class) await tell(id, 'car_class');
    await moved([id]);
  },
  async 'driver.vip'(b) {
    const rows = await q('UPDATE drivers SET vip=$2 WHERE id=$1 RETURNING id', [int(b.id, 'id'), !!b.vip]);
    if (!rows.length) fail(404, 'მძღოლი ვერ მოიძებნა');
  },
  async 'driver.reset'(b) {
    const password = newPassword();
    const rows = await q('UPDATE drivers SET password=$2 WHERE id=$1 RETURNING id', [int(b.id, 'id'), await hashPassword(password)]);
    if (!rows.length) fail(404, 'მძღოლი ვერ მოიძებნა');
    await q('DELETE FROM sessions WHERE driver_id=$1', [rows[0].id]);
    await q('DELETE FROM push_subs WHERE driver_id=$1', [rows[0].id]);
    return { password };
  },
  async 'driver.payment'(b) {
    const amount = int(b.amount, 'თანხა', -10_000_000);
    if (!amount) fail(400, 'მიუთითე თანხა');
    const rows = await q('INSERT INTO ledger (driver_id,amount,note) SELECT id,$2,$3 FROM drivers WHERE id=$1 RETURNING id',
      [int(b.id, 'id'), amount, 'ადმინი']);
    if (!rows.length) fail(404, 'მძღოლი ვერ მოიძებნა');
  },
  // „გადაიხადა“: მძღოლის მთელი ვალი იფარება. თანხა უნდა ემთხვეოდეს იმას, რაც ადმინმა ნახა;
  // სტრიქონის ჩაკეტვა ორმაგ დაჭერას ორ გადახდად არ აქცევს.
  async 'driver.settle'(b) {
    const rows = await q(`WITH d AS (SELECT id, balance FROM drivers WHERE id=$1 FOR UPDATE)
      INSERT INTO ledger (driver_id,amount,note) SELECT id, -balance, 'მოსაკრებელი' FROM d WHERE balance < 0 AND -balance = $2 RETURNING id`,
    [int(b.id, 'id'), int(b.amount, 'თანხა')]);
    if (!rows.length) fail(409, 'თანხა შეიცვალა. გადაამოწმე და თავიდან დააჭირე.');
  },
  async 'report.resolve'(b) {
    await q('UPDATE reports SET resolved_at=now() WHERE id=$1 AND resolved_at IS NULL', [int(b.id, 'id')]);
  },
  async 'report.reopen'(b) { await q('UPDATE reports SET resolved_at=NULL WHERE id=$1', [int(b.id, 'id')]); },
  async 'ride.cancel'(b) { await cancelRide(b.id); },
  async 'staff.save'(b) {
    const name = text(b.name, 'სახელი', 40);
    const password = await hashPassword(text(b.password, 'პაროლი (მინ. 8)', 100, 8));
    const [{ id }] = await q(`INSERT INTO staff (name,password) VALUES ($1,$2)
      ON CONFLICT ((lower(name))) DO UPDATE SET password=$2 RETURNING id`, [name, password]);
    // პაროლის შეცვლა ძველ შესვლებს აუქმებს.
    await q('DELETE FROM sessions WHERE staff_id=$1', [id]);
  },
  async 'staff.delete'(b) { await q('DELETE FROM staff WHERE id=$1', [int(b.id, 'id')]); },
};
// დისპეტჩერს შეუძლია მხოლოდ შეკვეთებთან მუშაობა.
const DISPATCHER = new Set(['order.create', 'order.assign', 'order.release', 'block.add', 'passenger.note', 'driver.offline',
  'report.resolve', 'report.reopen', 'ride.cancel']);

export const POST = route(async ({ req, body }) => {
  const staff = await requireStaff(req);
  if (!Object.hasOwn(ACTIONS, body.action)) fail(400, 'უცნობი მოქმედება');
  if (staff.role !== 'admin' && !DISPATCHER.has(body.action)) fail(403, 'ეს მოქმედება მხოლოდ ადმინისტრატორს შეუძლია');
  return ACTIONS[body.action](body);
}, { limit: 32_000 });
