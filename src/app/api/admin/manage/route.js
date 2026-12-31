import { randomBytes } from 'node:crypto';
import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { requireAdmin, hashPassword } from '@/lib/auth';
import { createOrder } from '@/lib/orders';
import { DEFAULTS } from '@/lib/settings';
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

const ACTIONS = {
  async settings(b) {
    for (const key of Object.keys(DEFAULTS)) {
      if (b[key] === undefined) continue;
      const v = String(b[key]).trim().slice(0, 200);
      if (['commission_percent', 'debt_limit', 'center_lat', 'center_lon', 'center_radius_km', 'dispatch_radius_km'].includes(key) && !(Number(v) >= 0)) fail(400, 'არასწორი რიცხვი');
      if (key === 'commission_percent' && Number(v) > 50) fail(400, 'საკომისიო მაქსიმუმ 50%');
      await q('INSERT INTO settings VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2', [key, v]);
    }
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
  async 'order.create'(b) { return { id: (await createOrder(b)).id }; },
  async 'order.assign'(b) {
    try {
      const rows = await q(`UPDATE orders SET status='assigned', driver_id=d.id, accepted_at=now()
        FROM drivers d WHERE orders.id=$1 AND orders.status='searching' AND d.id=$2 AND d.status='approved' RETURNING orders.id`,
      [int(b.id, 'id'), int(b.driver, 'მძღოლი')]);
      if (!rows.length) fail(409, 'შეკვეთა აღარ არის თავისუფალი');
    } catch (e) {
      if (e.code === '23505') fail(409, 'მძღოლს უკვე აქვს შეკვეთა');
      throw e;
    }
  },
  async 'driver.reset'(b) {
    const password = randomBytes(6).toString('base64url') + '1a';
    const rows = await q('UPDATE drivers SET password=$2 WHERE id=$1 RETURNING id', [int(b.id, 'id'), await hashPassword(password)]);
    if (!rows.length) fail(404, 'მძღოლი ვერ მოიძებნა');
    await q('DELETE FROM sessions WHERE driver_id=$1', [rows[0].id]);
    return { password };
  },
  async 'driver.payment'(b) {
    const amount = int(b.amount, 'თანხა', -10_000_000);
    if (!amount) fail(400, 'მიუთითე თანხა');
    const rows = await q('INSERT INTO ledger (driver_id,amount,note) SELECT id,$2,$3 FROM drivers WHERE id=$1 RETURNING id',
      [int(b.id, 'id'), amount, 'ადმინი']);
    if (!rows.length) fail(404, 'მძღოლი ვერ მოიძებნა');
  },
};

export const POST = route(async ({ req, body }) => {
  await requireAdmin(req);
  if (!Object.hasOwn(ACTIONS, body.action)) fail(400, 'უცნობი მოქმედება');
  return ACTIONS[body.action](body);
}, { limit: 8000 });
