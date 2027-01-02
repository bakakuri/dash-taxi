// მთლიანი გზის ტესტი ნამდვილ ბაზაზე. საჭიროა: npm run build და ცარიელი DATABASE_URL.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createECDH, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import ece from 'http_ece';
import { classify, carTitle, findCar, OTHER, OTHER_BRAND } from '../src/lib/classes.js';
import { catalog, classRules, listed } from '../src/lib/classrules.js';
import { accepts } from '../src/lib/pricing.js';

// შეტყობინებების სერვისის იმიტაცია: ინახავს მოსულს.
const PUSH_PORT = 3997, pushed = [];
const pushServer = createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    pushed.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks) });
    res.writeHead(req.url.startsWith('/gone') ? 410 : 201).end();
  });
});
const PORT = 3999, BASE = `http://127.0.0.1:${PORT}`, ADMIN = 'test-admin-password';
const skip = !process.env.DATABASE_URL && 'DATABASE_URL არ არის';
let server;
const TILES = `${tmpdir()}/dt-test-${process.pid}-${Date.now()}.pmtiles`;

// ერთფილიანი PMTiles (შეკუმშვის გარეშე), საკუთარი რუკის შესამოწმებლად.
function tinyTiles(tile) {
  const dir = Buffer.from([1, 0, 1, tile.length, 1]); // ჩანაწერი: ფილა 0/0/0
  const meta = Buffer.from('{}');
  const head = Buffer.alloc(127);
  head.write('PMTiles'); head[7] = 3;
  const at = [127, 127 + dir.length, 127 + dir.length + meta.length, 127 + dir.length + meta.length];
  [at[0], dir.length, at[1], meta.length, at[2], 0, at[3], tile.length, 1, 1, 1].forEach((v, i) => head.writeBigUInt64LE(BigInt(v), 8 + 8 * i));
  head.set([1, 1, 1, 1, 0, 0], 96); // clustered, შეკუმშვები (არ არის), ტიპი mvt, zoom 0..0
  [40, 41, 47, 44].forEach((v, i) => head.writeInt32LE(v * 1e7, 102 + 4 * i));
  return Buffer.concat([head, dir, meta, tile]);
}

before(async () => {
  if (skip) return;
  pushServer.listen(PUSH_PORT, '127.0.0.1');
  server = spawn('node_modules/.bin/next', ['start', '-p', String(PORT)], {
    env: { ...process.env, ADMIN_PASSWORD: ADMIN, COOKIE_SECURE: 'false',
      // გარე სერვისები ტესტში არ გამოიყენება
      PHOTON_URL: 'http://127.0.0.1:9', OSRM_URL: 'http://127.0.0.1:9', PUSH_TEST_ORIGIN: `http://127.0.0.1:${PUSH_PORT}`,
      TILES_FILE: TILES, TILE_URL: '', VECTOR_TILES_URL: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${BASE}/api/config`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('სერვერი არ ჩაირთო');
});
after(() => { server?.kill(); pushServer.close(); });

let ip = 0;
// შეკვეთასა და ადგილის ჯავშანს ანგარიში სჭირდება: თუ ტესტი cookie-ს არ აძლევს, ნომრის მიხედვით ვრეგისტრირდებით.
const accounts = new Map();
async function account(body) {
  const digits = String(body?.phone ?? '').replace(/\D/g, '').slice(-9);
  const phone = /^5\d{8}$/.test(digits) ? digits : '555999999';
  if (!accounts.has(phone)) accounts.set(phone, (await call('/api/passenger', { body: { name: 'ნინო', phone, pin: '1234' } })).cookie);
  return accounts.get(phone);
}
async function call(path, { body, cookie, headers = {}, guest = false } = {}) {
  if (!cookie && !guest && body !== undefined && ['/api/orders', '/api/rides'].includes(path)) cookie = await account(body);
  const res = await fetch(BASE + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'x-forwarded-for': `10.0.0.${++ip}`, ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}

// მანქანა, რომელიც ყველა კლასის პირობას აკმაყოფილებს.
const CAR = { brand: 'Ford', model: 'Focus', color: 'შავი', year: 2018, seats: 4, ac: true };
const from = { lat: 41.697, lon: 44.799, label: 'რუსთაველის გამზირი' };
const to = { lat: 41.669, lon: 44.955, label: 'აეროპორტი' };
const order = (phone, extra = {}) => call('/api/orders', { body: { from, to, tariff: 'eco', name: 'ნინო', phone, ...extra } });

test('შეკვეთის სრული ციკლი', { skip }, async () => {
  const drivers = [];
  for (const phone of ['555100001', '555100002']) {
    const reg = { name: 'ლევანი', phone, password: 'long-password', plate: 'ta-123-xi', class: 'eco', ...CAR };
    assert.equal((await call('/api/driver/register', { body: reg })).status, 200);
    assert.equal((await call('/api/driver/register', { body: reg })).status, 409);
    const login = await call('/api/driver/login', { body: { phone, password: 'long-password' } });
    assert.equal(login.status, 200);
    drivers.push(login.cookie);
  }
  const [d1, d2] = drivers;
  assert.equal((await call('/api/driver/location', { body: { online: true }, cookie: d1 })).status, 403, 'დაუდასტურებელი');

  assert.equal((await call('/api/admin/overview')).status, 401);
  assert.equal((await call('/api/admin/login', { body: { password: 'wrong' } })).status, 401);
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  const list = (await call('/api/admin/overview', { cookie: admin })).data.drivers;
  for (const d of list) assert.equal((await call(`/api/admin/drivers/${d.id}`, { body: { status: 'approved' }, cookie: admin })).status, 200);
  for (const cookie of drivers) await call('/api/driver/location', { body: { online: true, lat: 41.7, lon: 44.8 }, cookie });

  const quote = await call('/api/quote', { body: { from, to } });
  assert.equal(quote.status, 200);
  assert.equal(quote.data.estimated, true);
  const eco = quote.data.tariffs.find((t) => t.id === 'eco').price;

  const made = await order('555200001', { price: 1 });
  assert.equal(made.status, 200);
  const second = await order('555200001');
  assert.equal(second.status, 200, 'ერთი ნომრიდან ორი მანქანა');
  assert.equal((await order('555200001')).status, 409, 'მესამე აღარ');
  await call(`/api/orders/${second.data.token}/cancel`, { body: {} });
  const token = made.data.token;
  let o = (await call(`/api/orders/${token}`)).data;
  assert.equal(o.price, eco, 'ფასი სერვერზე ითვლება');
  assert.equal(o.status, 'searching');

  const seen = await Promise.all(drivers.map(async (cookie) => (await call('/api/driver/state', { cookie })).data));
  assert.equal(seen[0].available.length + seen[1].available.length, 1, 'შეკვეთა ერთ მძღოლს ეთავაზება');
  const state = seen.find((s) => s.available.length);
  assert.equal(state.available[0].customer_phone, undefined, 'ნომერი აღებამდე არ ჩანს');
  const id = state.available[0].id;

  const race = await Promise.all(drivers.map((cookie) => call(`/api/driver/orders/${id}`, { body: { action: 'accept' }, cookie })));
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409], 'მხოლოდ ერთი მძღოლი იღებს');
  const winner = race[0].status === 200 ? d1 : d2, loser = winner === d1 ? d2 : d1;
  assert.equal((await call(`/api/driver/orders/${id}`, { body: { action: 'arrived' }, cookie: loser })).status, 409);
  assert.equal((await call(`/api/driver/orders/${id}`, { body: { action: 'complete' }, cookie: winner })).status, 409, 'ეტაპის გამოტოვება');

  o = (await call(`/api/orders/${token}`)).data;
  assert.equal(o.driver_name, 'ლევანი');
  assert.equal(o.plate, 'TA-123-XI');
  assert.ok(o.driver_phone && o.driver_lat);
  // მძღოლი შეკვეთის ადგილიდან შორსაა (საცდელ ადგილებში), ამიტომ მოსვლის დრო წუთებში ჩანს.
  assert.ok(Number.isInteger(o.eta) && o.eta >= 1, `eta: ${o.eta}`);
  assert.equal(o.driver_id, undefined);

  for (const action of ['arrived', 'start', 'complete']) {
    assert.equal((await call(`/api/driver/orders/${id}`, { body: { action }, cookie: winner })).status, 200, action);
    assert.equal((await call(`/api/orders/${token}`)).data.eta, null, `მოსვლის შემდეგ დრო აღარ ჩანს: ${action}`);
  }
  assert.equal((await call(`/api/orders/${token}/cancel`, { body: {} })).status, 409);
  assert.equal((await call(`/api/orders/${token}/rate`, { body: { stars: 5 } })).status, 200);
  assert.equal((await call(`/api/orders/${token}/rate`, { body: { stars: 1 } })).status, 409);
  o = (await call(`/api/orders/${token}`)).data;
  assert.equal(o.driver_phone, undefined);
  assert.equal(o.driver_lat, null);

  const stats = (await call('/api/admin/overview', { cookie: admin })).data.stats;
  assert.equal(stats.done, 1);
  assert.equal(stats.turnover, eco);
});

test('გაუქმება, არასწორი მონაცემები და დაცვა', { skip }, async () => {
  const made = await order('555200002');
  assert.equal((await call(`/api/orders/${made.data.token}/cancel`, { body: {} })).status, 200);
  assert.equal((await call('/api/orders/nope')).status, 404);
  assert.equal((await order('123')).status, 400);
  assert.equal((await order('555200003', { tariff: 'x' })).status, 400);
  assert.equal((await call('/api/quote', { body: { from, to: { lat: 0, lon: 0 } } })).status, 400);
  assert.equal((await call('/api/quote', { body: { from, to }, headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await call('/api/driver/state')).status, 401);
  assert.equal((await call('/api/admin/tariffs/eco', { body: { base: 0 } })).status, 401);
  let last;
  for (let i = 0; i < 10; i++) last = await call('/api/driver/login', { body: { phone: '555999999', password: 'x' }, headers: { 'x-forwarded-for': '203.0.113.8' } });
  assert.equal(last.status, 429, 'პაროლის გამოცნობა იზღუდება');
  const other = await call('/api/driver/login', { body: { phone: '555999999', password: 'x' }, headers: { 'x-forwarded-for': '203.0.113.9' } });
  assert.equal(other.status, 401, 'სხვა მისამართიდან შესვლა არ იკეტება');
});

test('განახლებები: ფასები, შეკვეთის ტიპები, ჩატი, დოკუმენტები, ადმინი', { skip }, async () => {
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  const manage = async (body, status = 200) => {
    const r = await call('/api/admin/manage', { body, cookie: admin });
    assert.equal(r.status, status, JSON.stringify(r.data));
    return r.data;
  };
  const home = { lat: 41.5953, lon: 44.0914, label: 'წალკა' }, village = { lat: 41.66, lon: 44.0, label: 'სოფელი' };
  const create = (phone, extra = {}) => call('/api/orders', { body: { from: home, to: village, tariff: 'eco', name: 'ანა', phone, ...extra } });

  // მძღოლი + დოკუმენტი
  const reg = { name: 'გიო', phone: '555300001', password: 'long-password', plate: 'aa-111-aa', class: 'eco', ...CAR };
  await call('/api/driver/register', { body: reg });
  const driver = (await call('/api/driver/login', { body: reg })).cookie;
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(200)]).toString('base64');
  assert.equal((await call('/api/driver/docs', { body: { kind: 'registration', data: jpeg }, cookie: driver })).status, 200);
  assert.equal((await call('/api/driver/docs', { body: { kind: 'license', data: 'aGVsbG8=' }, cookie: driver })).status, 400);
  const overview = async () => (await call('/api/admin/overview', { cookie: admin })).data;
  const me = (await overview()).drivers.find((d) => d.phone === '+995555300001');
  assert.deepEqual(me.docs, ['registration']);
  assert.equal((await call(`/api/admin/drivers/${me.id}/docs/registration`, {})).status, 401);
  assert.equal((await fetch(`${BASE}/api/admin/drivers/${me.id}/docs/registration`, { headers: { cookie: admin } })).headers.get('content-type'), 'image/jpeg');
  await call(`/api/admin/drivers/${me.id}`, { body: { status: 'approved' }, cookie: admin });
  await call('/api/driver/location', { body: { online: true, lat: home.lat, lon: home.lon }, cookie: driver });
  assert.equal((await call(`/api/nearby?lat=${home.lat}&lon=${home.lon}`)).data.cars.length > 0, true);

  // ფიქსირებული ფასი, პრომო, გაჩერება, საათობრივი, მიწოდება
  await manage({ action: 'place.save', kind: 'village', name: 'ტესტსოფელი', lat: village.lat, lon: village.lon, prices: { eco: 1100 } });
  await manage({ action: 'promo.save', code: 'TEST10', percent: 10, amount: 0, max_uses: 1 });
  const quote = async (extra = {}) => (await call('/api/quote', { body: { from: home, to: village, ...extra } })).data;
  assert.equal((await quote()).tariffs[0].price, 1100);
  assert.equal((await quote({ from: village, to: home })).tariffs[0].fixed, true);
  assert.equal((await quote({ promo: 'test10' })).tariffs[0].price, 990);
  assert.equal((await quote({ stops: [{ lat: 41.61, lon: 44.1, label: 'შუა' }] })).tariffs[0].fixed, false);
  assert.equal((await quote({ kind: 'hourly', hours: 3 })).tariffs[0].price, 6000);
  assert.equal((await create('555400001', { kind: 'delivery' })).status, 400);

  // კომპანიის ლიმიტი და დაბლოკილი ნომერი
  await manage({ action: 'company.save', name: 'შპს ტესტი', code: 'CORP1', monthly_limit: 500 });
  assert.equal((await create('555400002', { companyCode: 'corp1' })).status, 409);
  await manage({ action: 'block.add', phone: '555400003' });
  assert.equal((await create('555400003')).status, 403);

  // წინასწარი შეკვეთა
  const later = await create('555400004', { scheduledAt: new Date(Date.now() + 2 * 86400_000).toISOString() });
  assert.equal((await call(`/api/orders/${later.data.token}`)).data.status, 'scheduled');
  assert.equal((await call(`/api/orders/${later.data.token}/cancel`, { body: {} })).status, 200);

  // შეკვეთა → მიბმა ადმინიდან → ჩატი → გაზიარება → საკომისიო → შეფასება
  await manage({ action: 'settings', commission_percent: '10' });
  const made = await create('555400005', { promo: 'TEST10', comment: 'ჭიშკართან' });
  assert.equal(made.status, 200);
  assert.equal((await create('555400006', { promo: 'TEST10' })).status, 400);
  const id = (await overview()).orders.find((o) => o.customer_phone === '+995555400005').id;
  await manage({ action: 'order.assign', id, driver: me.id });
  const token = made.data.token;
  assert.equal((await call(`/api/orders/${token}/messages`, { body: { body: 'გამარჯობა' } })).status, 200);
  assert.equal((await call(`/api/driver/orders/${id}/messages`, { body: { body: 'მოვდივარ' }, cookie: driver })).status, 200);
  assert.equal((await call(`/api/orders/${token}/messages`)).data.messages.length, 2);
  const order = (await call(`/api/orders/${token}`)).data;
  const shared = (await call(`/api/share/${order.share_token}`)).data;
  assert.equal(shared.driver_name, 'გიო');
  assert.equal(JSON.stringify(shared).includes('555'), false);
  for (const action of ['arrived', 'start', 'complete']) {
    assert.equal((await call(`/api/driver/orders/${id}`, { body: { action }, cookie: driver })).status, 200);
  }
  assert.equal((await call(`/api/driver/orders/${id}`, { body: { action: 'rate', stars: 4 }, cookie: driver })).status, 200);
  let state = (await call('/api/driver/state', { cookie: driver })).data;
  assert.equal(state.balance, 0);
  assert.equal(state.today.week, 1100);
  await manage({ action: 'driver.payment', id: me.id, amount: 500 });
  state = (await call('/api/driver/state', { cookie: driver })).data;
  assert.equal(state.balance, 500);

  // პაროლის შეცვლა და აღდგენა
  assert.equal((await call('/api/driver/password', { body: { old: 'wrong', password: 'another-pass' }, cookie: driver })).status, 400);
  assert.equal((await call('/api/driver/password', { body: { old: 'long-password', password: 'another-pass' }, cookie: driver })).status, 200);
  const { password } = await manage({ action: 'driver.reset', id: me.id });
  assert.equal((await call('/api/driver/state', { cookie: driver })).status, 401);
  assert.equal((await call('/api/driver/login', { body: { phone: reg.phone, password } })).status, 200);

  // ადმინის დანარჩენი მონაცემები, დაცვა
  const data = (await call('/api/admin/data', { cookie: admin })).data;
  assert.equal(data.places.length >= 14, true);
  assert.equal(data.promos[0].used, 1);
  assert.equal((await call('/api/admin/reports', { cookie: admin })).data.drivers.length >= 1, true);
  for (const path of ['/api/admin/data', '/api/admin/reports']) assert.equal((await call(path)).status, 401);
  assert.equal((await call('/api/admin/manage', { body: { action: 'settings' } })).status, 401);

  // ზედმეტად დიდი ნომერი სერვერის შეცდომას არ იწვევს
  assert.equal((await call(`/api/admin/orders/${'9'.repeat(30)}`, { body: {}, cookie: admin })).status, 409);
  await manage({ action: 'driver.payment', id: 999999, amount: 100 }, 404);
  await manage({ action: 'promo.save', code: 'BADDATE', percent: 5, expires_on: '2026-13-45' }, 400);
  // შორს მყოფი მძღოლი შეკვეთას ვერ ხედავს და ვერ იღებს; ახლომყოფი ხედავს
  await manage({ action: 'settings', dispatch_radius_km: '20' });
  const login = async (phone) => {
    const r = { name: 'ნიკა', phone, password: 'long-password', plate: 'bb-1', class: 'eco', ...CAR };
    await call('/api/driver/register', { body: r });
    const cookie = (await call('/api/driver/login', { body: r })).cookie;
    const d = (await overview()).drivers.find((x) => x.phone === `+995${phone}`);
    await call(`/api/admin/drivers/${d.id}`, { body: { status: 'approved' }, cookie: admin });
    return { cookie, id: d.id };
  };
  const old = (await call('/api/driver/login', { body: { phone: reg.phone, password } })).cookie;
  await call('/api/driver/location', { body: { online: false }, cookie: old });
  for (const o of (await overview()).orders.filter((x) => x.status === 'searching')) await call(`/api/admin/orders/${o.id}`, { body: {}, cookie: admin });
  const far = await login('555300002'), near = await login('555300003');
  await call('/api/driver/location', { body: { online: true, lat: 42.27, lon: 42.69 }, cookie: far.cookie });
  await call('/api/driver/location', { body: { online: true, lat: home.lat, lon: home.lon }, cookie: near.cookie });
  await manage({ action: 'promo.save', code: 'BACK1', amount: 100, max_uses: 1 });
  const priced = (await quote({ promo: 'BACK1' })).tariffs[0].price;
  assert.equal((await create('555400020', { promo: 'BACK1', expectedPrice: priced + 10 })).status, 409);
  const reach = await create('555400020', { promo: 'BACK1', expectedPrice: priced });
  assert.equal(reach.status, 200);
  const sees = async (cookie) => (await call('/api/driver/state', { cookie })).data.available;
  assert.equal((await sees(far.cookie)).length, 0);
  const [offer] = await sees(near.cookie);
  assert.ok(offer.away_km < 1);
  assert.equal((await call(`/api/driver/orders/${offer.id}`, { body: { action: 'accept' }, cookie: far.cookie })).status, 409);
  // გაუქმებული შეკვეთა ერთჯერად კოდს აბრუნებს
  await call(`/api/orders/${reach.data.token}/cancel`, { body: {} });
  const reused = await create('555400021', { promo: 'BACK1' });
  assert.equal(reused.status, 200);
  await call(`/api/orders/${reused.data.token}/cancel`, { body: {} });
  // ადმინის ძებნა
  const found = (await call('/api/admin/overview?q=555400021', { cookie: admin })).data.orders;
  assert.equal(found.length, 1);
  assert.equal((await call(`/api/admin/overview?q=${encodeURIComponent('%_')}`, { cookie: admin })).data.orders.length, 0);
  // კომპანიის ლიმიტი ერთდროულ შეკვეთებზეც მოქმედებს
  await manage({ action: 'company.save', name: 'შპს ლიმიტი', code: 'LIM1', monthly_limit: 1500 });
  const crowd = await Promise.all(['555400031', '555400032', '555400033'].map((n) => create(n, { companyCode: 'LIM1' })));
  assert.equal(crowd.filter((r) => r.status === 200).length, 1);
  for (const r of crowd) if (r.status === 200) await call(`/api/orders/${r.data.token}/cancel`, { body: {} });
  // ერთდროულად 12 შეკვეთა და 2 მძღოლი: თითო მძღოლს მაქსიმუმ ერთი ხვდება
  const many = await Promise.all(Array.from({ length: 12 }, (_, i) => create(`5554001${String(i).padStart(2, '0')}`)));
  assert.equal(many.filter((r) => r.status === 200).length, 12);
  const offers = await sees(near.cookie);
  assert.equal(offers.length, 1);
  const takes = await Promise.all(offers.map((o) => call(`/api/driver/orders/${o.id}`, { body: { action: 'accept' }, cookie: near.cookie })));
  assert.equal(takes.filter((r) => r.status === 200).length, 1);
  // ერთჯერადი კოდი პარალელურ შეკვეთებზე ერთხელ მუშაობს
  await manage({ action: 'promo.save', code: 'ONCE1', amount: 100, max_uses: 1 });
  const both = await Promise.all(['555400011', '555400012', '555400013'].map((n) => create(n, { promo: 'ONCE1' })));
  assert.equal(both.filter((r) => r.status === 200).length, 1);
  // მძღოლის უარის შემდეგ მიმოწერა იშლება
  await manage({ action: 'block.remove', phone: '+995555400003' });
  for (const o of (await overview()).orders.filter((x) => x.status === 'searching')) await call(`/api/admin/orders/${o.id}`, { body: {}, cookie: admin });
  const again = await create('555400003');
  const driver2 = (await call('/api/driver/login', { body: { phone: reg.phone, password } })).cookie;
  const next = (await overview()).orders.find((o) => o.customer_phone === '+995555400003' && o.status === 'searching').id;
  await call('/api/driver/location', { body: { online: true }, cookie: driver2 });
  assert.equal((await call(`/api/driver/orders/${next}`, { body: { action: 'accept' }, cookie: driver2 })).status, 200);
  await call(`/api/orders/${again.data.token}/messages`, { body: { body: 'საიდუმლო' } });
  await call(`/api/driver/orders/${next}`, { body: { action: 'release' }, cookie: driver2 });
  assert.equal((await call(`/api/orders/${again.data.token}/messages`)).data.messages.length, 0);
});

test('ლოდინი, გაუქმების საფასური, პიკი, შემდეგი შეკვეთა, საკომისიოს ვადა', { skip }, async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const sql = (text, params) => db.query(text, params).then((r) => r.rows);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
    const manage = async (body, status = 200) => {
      const r = await call('/api/admin/manage', { body, cookie: admin });
      assert.equal(r.status, status, JSON.stringify(r.data));
      return r.data;
    };
    // სუფთა მდგომარეობა
    await sql(`UPDATE orders SET status='cancelled' WHERE status IN ('scheduled','searching','assigned','arrived','ongoing')`);
    await sql('UPDATE drivers SET online=false');
    await manage({ action: 'settings', commission_percent: '10', wait_per_min: '30', wait_free_min: '3', cancel_fee: '200',
      cancel_free_min: '5', surge_now: '1', surge_windows: '', next_order_km: '3', max_active_orders: '2', auto_assign: '0', dispatch_radius_km: '50' });
    const home = { lat: 41.5953, lon: 44.0914, label: 'წალკა' }, there = { lat: 41.62, lon: 44.09, label: 'ბოლო' };
    const create = (phone, extra = {}) => call('/api/orders', { body: { from: home, to: there, tariff: 'eco', name: 'ანა', phone, ...extra } });
    const driver = async (phone, lat = home.lat) => {
      const r = { name: 'მძღოლი ' + phone, phone, password: 'long-password', plate: 'cc-1', class: 'eco', ...CAR };
      await call('/api/driver/register', { body: r });
      const cookie = (await call('/api/driver/login', { body: r })).cookie;
      const [{ id }] = await sql('SELECT id FROM drivers WHERE phone=$1', [`+995${phone}`]);
      await call(`/api/admin/drivers/${id}`, { body: { status: 'approved' }, cookie: admin });
      const go = (online, at = lat) => call('/api/driver/location', { body: { online, lat: at, lon: home.lon }, cookie });
      const state = async () => (await call('/api/driver/state', { cookie })).data;
      const act = (order, action) => call(`/api/driver/orders/${order}`, { body: { action }, cookie });
      return { cookie, id, go, state, act };
    };
    const get = async (token) => (await call(`/api/orders/${token}`)).data;
    const balance = async (d) => (await d.state()).balance;
    const A = await driver('555600001'), B = await driver('555600002', home.lat + 0.004);
    await A.go(true); await B.go(true);

    // შეთავაზება ერთ, ახლო მძღოლს; უარზე ან ვადის გასვლისას გადადის შემდეგზე
    let made = await create('555700001');
    let [offer] = (await A.state()).available;
    assert.ok(offer && offer.seconds_left > 10);
    assert.equal((await B.state()).available.length, 0);
    assert.equal((await B.act(offer.id, 'accept')).status, 409, 'სხვისთვის შეთავაზებული');
    await A.act(offer.id, 'decline');
    assert.equal((await B.state()).available[0].id, offer.id);
    await B.act(offer.id, 'decline');
    await sql(`UPDATE orders SET declined_at = now() - interval '1 minute' WHERE id=$1`, [offer.id]);
    await sleep(1100);
    await A.state(); await sleep(1100);
    assert.equal((await A.state()).available[0]?.id, offer.id, 'მეორე წრე');
    await sql(`UPDATE orders SET offered_at = now() - interval '1 minute' WHERE id=$1`, [offer.id]);
    await sleep(1100);
    assert.equal((await B.state()).available[0]?.id, offer.id, 'ვადაგასული გადადის');

    // ფასიანი ლოდინი
    assert.equal((await B.act(offer.id, 'accept')).status, 200);
    await B.act(offer.id, 'arrived');
    await sql(`UPDATE orders SET arrived_at = now() - interval '9 minutes 30 seconds' WHERE id=$1`, [offer.id]);
    const before = (await get(made.data.token));
    assert.deepEqual([before.wait.free, before.wait.perMin, before.cancel_fee], [3, 30, 200]);
    assert.equal((await B.act(offer.id, 'start')).status, 200);
    let o = await get(made.data.token);
    assert.equal(o.wait_fee, 210);
    assert.equal(o.price, before.price + 210);

    // შემდეგი შეკვეთა მგზავრობის დასრულებამდე
    await A.go(false);
    const nextOne = await create('555700002', { from: there, to: home });
    [offer] = (await B.state()).available;
    assert.equal(offer.next, true);
    assert.equal((await B.act(offer.id, 'accept')).status, 200);
    let state = await B.state();
    assert.equal(state.next.id, offer.id);
    assert.equal((await get(nextOne.data.token)).queued, true);
    assert.equal((await B.act(offer.id, 'arrived')).status, 409, 'რიგში მყოფი ჯერ არ იწყება');
    const first = state.order.id;
    // რიგში მყოფის მოსვლის დრო მიმდინარე მგზავრობის დანიშნულების გავლით ითვლება.
    const near = (await get(nextOne.data.token)).eta;
    await sql('UPDATE orders SET to_lat=$2 WHERE id=$1', [first, there.lat + 0.1]);
    const away = (await get(nextOne.data.token)).eta;
    await sql('UPDATE orders SET to_lat=$2 WHERE id=$1', [first, there.lat]);
    assert.ok(near >= 1 && away > near + 20, `eta ${near} → ${away}`);
    assert.equal((await B.act(first, 'complete')).status, 200);
    state = await B.state();
    assert.equal(state.order.id, offer.id);
    assert.equal(state.next, null);
    assert.equal(await balance(B), -Math.round(o.price * 0.1));
    await B.act(offer.id, 'release');
    await call(`/api/orders/${nextOne.data.token}/cancel`, { body: {} });

    // გაუქმების საფასური: A-სთან მისვლის შემდეგ გაუქმდა, B იღებს ნაღდს, A-ს ერიცხება
    await B.go(false); await A.go(true);
    made = await create('555700003');
    [offer] = (await A.state()).available;
    await A.act(offer.id, 'accept'); await A.act(offer.id, 'arrived');
    await call(`/api/orders/${made.data.token}/cancel`, { body: {} });
    await A.go(false); await B.go(true);
    const refused = await create('555700003');
    assert.equal(refused.status, 409);
    assert.equal(refused.data.debt, 200);
    made = await create('555700003', { acceptDebt: 200 });
    assert.equal(made.status, 200);
    o = await get(made.data.token);
    assert.equal(o.debt, 200);
    const [bBefore, aBefore] = [await balance(B), await balance(A)];
    [offer] = (await B.state()).available;
    for (const action of ['accept', 'arrived', 'start', 'complete']) assert.equal((await B.act(offer.id, action)).status, 200, action);
    assert.equal(await balance(B), bBefore - Math.round((o.price - 200) * 0.1) - 200);
    assert.equal(await balance(A), aBefore + 200);
    assert.equal((await create('555700003')).status, 200, 'ვალი დაფარულია');
    await sql(`UPDATE orders SET status='cancelled' WHERE status='searching'`);

    // მგზავრი არ გამოცხადდა
    made = await create('555700004');
    [offer] = (await B.state()).available;
    await B.act(offer.id, 'accept'); await B.act(offer.id, 'arrived');
    assert.equal((await B.act(offer.id, 'noshow')).status, 409, 'ადრეა');
    await sql(`UPDATE orders SET arrived_at = now() - interval '6 minutes' WHERE id=$1`, [offer.id]);
    assert.equal((await B.act(offer.id, 'noshow')).status, 200);
    assert.equal((await get(made.data.token)).cancelled_by, 'noshow');
    assert.equal((await manage({ action: 'settings' }), (await call('/api/admin/data', { cookie: admin })).data.fees.length), 1);
    await manage({ action: 'fee.forgive', id: (await call('/api/admin/data', { cookie: admin })).data.fees[0].id });

    // ინვოისის შეკვეთაზე მძღოლი ფულს არ იღებს: ფასი ბალანსზე ერიცხება
    await manage({ action: 'company.save', name: 'შპს ანგარიში', code: 'INV1', monthly_limit: 0 });
    made = await create('555700005', { companyCode: 'INV1' });
    o = await get(made.data.token);
    const owed = await balance(B);
    [offer] = (await B.state()).available;
    for (const action of ['accept', 'arrived', 'start', 'complete']) await B.act(offer.id, action);
    assert.equal(await balance(B), owed + o.price - Math.round(o.price * 0.1));

    // პიკის საათი
    const price = async (extra = {}) => (await call('/api/quote', { body: { from: home, to: there, ...extra } })).data;
    const usual = (await price()).tariffs[0].price;
    await manage({ action: 'settings', surge_windows: 'ხვალ' }, 400);
    await manage({ action: 'settings', surge_now: '9' }, 400);
    await manage({ action: 'settings', surge_now: '1.5' });
    assert.equal((await price()).tariffs[0].price, Math.round((usual * 1.5) / 10) * 10);
    await manage({ action: 'settings', surge_now: '1', surge_windows: '00:00-24:00=2' });
    assert.equal((await price()).surge, 2);
    await manage({ action: 'settings', surge_windows: '' });

    // საკომისიოს ვადა: გადაუხდელი ხაზზე ვერ გადის, სანამ ადმინი არ დაადასტურებს
    await sql(`INSERT INTO ledger (driver_id,amount,kind) VALUES ($1,-100000,'commission')`, [A.id]);
    await sql(`UPDATE ledger SET order_id=0, created_at = now() - interval '8 days' WHERE driver_id=$1 AND amount=-100000`, [A.id]);
    assert.ok((await A.state()).overdue > 0);
    assert.equal((await A.go(true)).status, 403);
    const list = async (query) => (await call(`/api/admin/overview?${query}`, { cookie: admin })).data.drivers;
    assert.ok((await list('f=unpaid')).some((d) => d.id === A.id && d.overdue > 0));
    await manage({ action: 'driver.payment', id: A.id, amount: -(await balance(A)) });
    assert.equal((await A.go(true)).status, 200);

    // ძებნა: სახელით, ნომრით (ჰარებით), მანქანის ნომრით, №-ით
    for (const term of ['მძღოლი 555600001', '555 60 00 01', 'cc1 555600001', String(A.id)]) {
      assert.ok((await list(`q=${encodeURIComponent(term)}`)).some((d) => d.id === A.id), term);
    }
    const report = (await call('/api/driver/earnings?by=week', { cookie: B.cookie })).data;
    assert.equal(report.rows.length, 1);
    assert.ok(report.rows[0].trips >= 3 && report.rows[0].commission > 0);
    assert.equal((await call(`/api/admin/drivers/${B.id}/earnings?by=month`)).status, 401);

    // პრომო: მძღოლი სრულ თანხას იღებს (ნაღდი + ანაზღაურება), საკომისიო სრული ფასიდანაა
    await A.go(false);
    await manage({ action: 'promo.save', code: 'GIFT', amount: 150, max_uses: 0 });
    made = await create('555700007', { promo: 'GIFT' });
    o = await get(made.data.token);
    assert.equal(o.discount, 150);
    const had = await balance(B);
    [offer] = (await B.state()).available;
    for (const action of ['accept', 'arrived', 'start', 'complete']) await B.act(offer.id, action);
    assert.equal(await balance(B), had + 150 - Math.round((o.price + 150) * 0.1));

    // ადმინის ანგარიში ემთხვევა ბაზას
    const mine = (await call('/api/admin/reports', { cookie: admin })).data.drivers.find((d) => d.phone === '+995555600002');
    const [truth] = await sql(`SELECT count(*)::int AS trips, sum(price - debt + discount)::int AS turnover, sum(discount)::int AS promo,
      (SELECT -sum(amount)::int FROM ledger WHERE driver_id=$1 AND kind='commission') AS commission
      FROM orders WHERE driver_id=$1 AND status='completed'`, [B.id]);
    assert.deepEqual([mine.trips, mine.turnover, mine.promo, mine.commission], [truth.trips, truth.turnover, truth.promo, truth.commission]);

    // ავტომატურად მიბმა
    await manage({ action: 'settings', auto_assign: '1' });
    made = await create('555700006');
    assert.equal((await get(made.data.token)).status, 'assigned');
    await manage({ action: 'settings', auto_assign: '0', commission_percent: '0', wait_per_min: '0', cancel_fee: '0' });
  } finally {
    await db.end();
  }
});

test('განაწილება: მანძილი, რეიტინგი 20%, უარი, VIP, გამოტოვებები, ცუდი წყვილი', { skip }, async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const sql = (text, params) => db.query(text, params).then((r) => r.rows);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
    const manage = async (body, status = 200) => {
      const r = await call('/api/admin/manage', { body, cookie: admin });
      assert.equal(r.status, status, JSON.stringify(r.data));
      return r.data;
    };
    await manage({ action: 'settings', auto_assign: '0', dispatch_radius_km: '50', surge_now: '1', surge_windows: '',
      vip_radius_km: '5', vip_min_price: '0', missed_limit: '2', max_active_orders: '5' });
    await manage({ action: 'settings', vip_radius_km: '9' }, 400);

    const base = { lat: 42.5, lon: 43.5, label: 'ცენტრი' };
    const at = (km) => base.lat + km / 111.2;
    const clear = async () => {
      await sql(`UPDATE orders SET status='cancelled' WHERE status IN ('scheduled','searching','assigned','arrived','ongoing')`);
      await sql('UPDATE drivers SET online=false, missed=0');
    };
    let phones = 0;
    const create = async (customer = `5558800${String(++phones).padStart(2, '0')}`, km = 1) => {
      const r = await call('/api/orders', { body: { from: base, to: { lat: at(km), lon: base.lon, label: 'მიზანი' }, tariff: 'eco', name: 'ეკა', phone: customer } });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      return r.data;
    };
    const driver = async (phone) => {
      const r = { name: 'მძღოლი', phone, password: 'long-password', plate: 'dd-1', class: 'eco', ...CAR };
      await call('/api/driver/register', { body: r });
      const cookie = (await call('/api/driver/login', { body: r })).cookie;
      const [{ id }] = await sql('SELECT id FROM drivers WHERE phone=$1', [`+995${phone}`]);
      await call(`/api/admin/drivers/${id}`, { body: { status: 'approved' }, cookie: admin });
      return {
        id,
        go: (km) => call('/api/driver/location', { body: { online: true, lat: at(km), lon: base.lon }, cookie }),
        off: () => call('/api/driver/location', { body: { online: false }, cookie }),
        state: async () => (await call('/api/driver/state', { cookie })).data,
        offer: async () => (await call('/api/driver/state', { cookie })).data.available[0],
        act: (order, action) => call(`/api/driver/orders/${order}`, { body: { action }, cookie }),
      };
    };
    const rated = (d, stars, customer = '+995500000000', count = 20) => sql(
      `INSERT INTO orders (token,status,tariff,from_label,from_lat,from_lon,to_label,to_lat,to_lon,distance_m,duration_s,price,customer_name,customer_phone,driver_id,rating,finished_at)
       SELECT 'rt' || $1::int || '-' || $2::int || '-' || $3::text || g, 'completed','eco','ა',42.5,43.5,'ბ',42.5,43.5,1,1,100,'ი',$3,$1,$2, now() - interval '40 days'
       FROM generate_series(1,$4::int) g`, [d.id, stars, customer, count]);
    const A = await driver('555660001'), B = await driver('555660002'), C = await driver('555660003');
    await rated(A, 3); await rated(B, 5); await rated(C, 5);

    // ოდნავ შორს მყოფი მაღალრეიტინგიანი იგებს; უარის შემდეგ სიახლოვით გადადის
    await clear();
    await A.go(1); await B.go(1.15); await C.go(5);
    await create();
    let offer = await B.offer();
    assert.ok(offer, 'რეიტინგი 20%');
    await B.act(offer.id, 'decline');
    assert.equal((await A.offer())?.id, offer.id, 'შემდეგი სიახლოვით');
    assert.equal(await C.offer(), undefined);
    await A.act(offer.id, 'decline');
    assert.equal((await C.offer())?.id, offer.id);

    // რეიტინგი შორეულს ვერ აჯობებინებს 20%-ზე მეტით
    await clear();
    await A.go(1); await C.go(1.4);
    await create();
    assert.ok(await A.offer(), 'ახლო რჩება პირველი');

    // VIP: 5 კმ-ში უპირატესობა აქვს, მის გარეთ არა
    await manage({ action: 'driver.vip', id: C.id, vip: true });
    assert.equal((await C.state()).me.vip, true);
    await clear();
    await A.go(0.5); await C.go(4);
    await create();
    assert.ok(await C.offer(), 'VIP');
    assert.equal(await A.offer(), undefined);
    await clear();
    await A.go(0.5); await C.go(6);
    await create();
    assert.ok(await A.offer(), 'VIP ძალიან შორსაა');
    // რამდენიმე მომლოდინე შეკვეთიდან VIP-ს ყველაზე ძვირი ხვდება
    await clear();
    await create(undefined, 1); await create(undefined, 12);
    await C.go(2);
    const dear = await C.offer();
    assert.equal(dear.price, (await sql(`SELECT max(price) AS p FROM orders WHERE status='searching'`))[0].p);
    // ფასის ზღვარი
    await manage({ action: 'settings', vip_min_price: '100000' });
    await clear();
    await A.go(0.5); await C.go(4);
    await create();
    assert.ok(await A.offer(), 'იაფ შეკვეთაზე VIP უპირატესობა არ აქვს');
    await manage({ action: 'settings', vip_min_price: '0' });
    await manage({ action: 'driver.vip', id: C.id, vip: false });

    // ზედიზედ გამოტოვებული შეთავაზებები ხაზიდან აგდებს
    await clear();
    await A.go(0.5);
    for (let i = 0; i < 2; i++) {
      await create();
      assert.ok(await A.offer());
      await sql(`UPDATE orders SET offered_at = now() - interval '2 minutes' WHERE offered_to=$1`, [A.id]);
      await sleep(1100);
      await A.state();
    }
    let me = (await A.state()).me;
    assert.deepEqual([me.online, me.paused], [false, 2]);
    await A.go(0.5);
    me = (await A.state()).me;
    assert.deepEqual([me.online, me.paused], [true, 0]);

    // 1-2 ვარსკვლავის წყვილი ერთად აღარ ხვდება, თუ სხვა არის
    const unhappy = '555880099';
    await rated(A, 1, `+995${unhappy}`, 1);
    await clear();
    await A.go(0.5); await B.go(2);
    await create(unhappy);
    assert.ok(await B.offer(), 'სხვა მძღოლი');
    await clear();
    await A.go(0.5);
    await create(unhappy);
    assert.ok(await A.offer(), 'სხვა არავინაა');
    await clear();
  } finally {
    await db.end();
  }
});

test('აუდიტის შესწორებები: დაცვა, სესიები, ძველი მდებარეობა, ძებნა, ვალი, დაბლოკვა', { skip }, async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const sql = (text, params) => db.query(text, params).then((r) => r.rows);
  try {
    const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
    const manage = async (body, status = 200) => {
      const r = await call('/api/admin/manage', { body, cookie: admin });
      assert.equal(r.status, status, JSON.stringify(r.data));
      return r.data;
    };
    await sql(`UPDATE orders SET status='cancelled' WHERE status IN ('scheduled','searching','assigned','arrived','ongoing')`);
    await sql('UPDATE drivers SET online=false, missed=0, vip=false');
    await manage({ action: 'settings', cancel_fee: '200', debt_limit: '0', auto_assign: '0', dispatch_radius_km: '50', max_active_orders: '2', surge_now: '1', surge_windows: '' });

    // დიდი ტანი და NUL სიმბოლო სერვერის შეცდომას არ იწვევს
    assert.equal((await call('/api/quote', { body: { junk: 'x'.repeat(50_000) } })).status, 413);
    assert.equal((await call('/api/orders', { body: { name: 'ა\0ბ', phone: '555900001' } })).status, 400);
    assert.equal((await call('/api/orders/%00abc')).status, 400);
    // ერთი არასწორი პარამეტრი დანარჩენსაც არ ინახავს
    await manage({ action: 'settings', company_name: 'არ უნდა შეინახოს', commission_percent: '99' }, 400);
    assert.notEqual((await call('/api/config')).data.company.name, 'არ უნდა შეინახოს');
    await manage({ action: 'settings', cancel_fee: '999999999999' }, 400);

    const home = { lat: 42.0, lon: 43.0, label: 'სახლი' }, there = { lat: 42.02, lon: 43.0, label: 'იქით' };
    const create = (phone, extra = {}) => call('/api/orders', { body: { from: home, to: there, tariff: 'eco', name: 'თეა', phone, ...extra } });
    const driver = async (phone, cls = 'eco') => {
      const r = { name: 'აუდიტი ' + phone, phone, password: 'long-password', plate: 'dd-1', class: cls, ...CAR };
      await call('/api/driver/register', { body: r });
      const cookie = (await call('/api/driver/login', { body: r })).cookie;
      const [{ id }] = await sql('SELECT id FROM drivers WHERE phone=$1', [`+995${phone}`]);
      await call(`/api/admin/drivers/${id}`, { body: { status: 'approved' }, cookie: admin });
      const d = { cookie, id, r };
      d.go = (online) => call('/api/driver/location', { body: { online, lat: home.lat, lon: home.lon }, cookie: d.cookie });
      d.state = async () => (await call('/api/driver/state', { cookie: d.cookie })).data;
      d.act = (order, action) => call(`/api/driver/orders/${order}`, { body: { action }, cookie: d.cookie });
      return d;
    };
    const A = await driver('555900011'), B = await driver('555900012');

    // ძველი მდებარეობა ხაზზე ჩართვისას ახალივით არ ითვლება
    await A.go(true); await A.go(false);
    await sql(`UPDATE drivers SET seen_at = now() - interval '1 hour' WHERE id=$1`, [A.id]);
    await call('/api/driver/location', { body: { online: true }, cookie: A.cookie });
    assert.equal((await A.state()).me.located, false);

    // გასვლისას ელოდებული შეთავაზება მაშინვე სხვას გადადის
    await A.go(true);
    const first = await create('555900001');
    assert.equal((await A.state()).available.length, 1);
    await B.go(true);
    await call('/api/driver/logout', { body: {}, cookie: A.cookie });
    assert.equal((await B.state()).available.length, 1);
    await call(`/api/orders/${first.data.token}/cancel`, { body: {} });

    // პაროლის შეცვლა სხვა მოწყობილობას გამოჰყავს, ამას ტოვებს
    A.cookie = (await call('/api/driver/login', { body: A.r })).cookie;
    const other = (await call('/api/driver/login', { body: A.r })).cookie;
    assert.equal((await call('/api/driver/password', { body: { old: 'long-password', password: 'another-pass' }, cookie: A.cookie })).status, 200);
    assert.equal((await call('/api/driver/state', { cookie: other })).status, 401);
    assert.equal((await call('/api/driver/state', { cookie: A.cookie })).status, 200);

    // შეკვეთების ძებნა მძღოლების სიას არ ფილტრავს
    const seen = (await call(`/api/admin/overview?q=${encodeURIComponent('ასეთი-არ-არის')}&t=orders`, { cookie: admin })).data;
    assert.equal(seen.orders.length, 0);
    assert.ok(seen.drivers.length >= 2);

    // კლასს ადმინი ცვლის
    await manage({ action: 'driver.class', id: B.id, class: 'business' });
    assert.equal((await B.state()).me.class, 'business');
    await manage({ action: 'driver.class', id: B.id, class: 'tank' }, 400);
    await manage({ action: 'driver.class', id: B.id, class: 'eco' });

    // ვალის ლიმიტი ადმინის მიბმაზეც მოქმედებს
    await A.go(false); await B.go(false);
    const late = await create('555900002');
    const [{ id: lateId }] = await sql('SELECT id FROM orders WHERE token=$1', [late.data.token]);
    await manage({ action: 'settings', debt_limit: '100' });
    await manage({ action: 'driver.payment', id: B.id, amount: -500 });
    await sql(`UPDATE ledger SET created_at = now() - interval '3 days' WHERE driver_id=$1`, [B.id]);
    await manage({ action: 'order.assign', id: lateId, driver: B.id }, 409);
    await manage({ action: 'driver.payment', id: B.id, amount: 500 });
    await manage({ action: 'settings', debt_limit: '0' });

    // მიმდინარე მგზავრობის დროს დაბლოკილი მძღოლი მას ასრულებს, ახალს ვეღარ იღებს
    await B.go(true);
    await manage({ action: 'order.assign', id: lateId, driver: B.id });
    for (const action of ['arrived', 'start']) assert.equal((await B.act(lateId, action)).status, 200);
    await call(`/api/admin/drivers/${B.id}`, { body: { status: 'blocked' }, cookie: admin });
    let state = await B.state();
    assert.equal(state.order.id, lateId);
    assert.equal(state.me.online, false);
    assert.equal((await B.go(true)).status, 403);
    assert.equal((await call('/api/driver/location', { body: { lat: home.lat, lon: home.lon }, cookie: B.cookie })).status, 200);
    assert.equal((await B.act(lateId, 'complete')).status, 200);
    assert.equal((await B.state()).order, null);
    assert.equal((await call('/api/driver/location', { body: { lat: home.lat, lon: home.lon }, cookie: B.cookie })).status, 403);

    // გაუქმების ვალი წინასწარ შეკვეთასაც ემატება
    await A.go(true);
    const debtor = await create('555900003');
    const [offer] = (await A.state()).available;
    await A.act(offer.id, 'accept'); await A.act(offer.id, 'arrived');
    await call(`/api/orders/${debtor.data.token}/cancel`, { body: {} });
    const scheduledAt = new Date(Date.now() + 86400_000).toISOString();
    const refused = await create('555900003', { scheduledAt });
    assert.deepEqual([refused.status, refused.data.debt], [409, 200]);
    const booked = await create('555900003', { scheduledAt, acceptDebt: 200 });
    assert.equal((await call(`/api/orders/${booked.data.token}`)).data.debt, 200);
    await call(`/api/orders/${booked.data.token}/cancel`, { body: {} });
    assert.equal((await create('555900003')).data.debt, 200, 'გაუქმებულიდან ვალი ბრუნდება');
    await sql(`UPDATE orders SET status='cancelled' WHERE status='searching'`);
    await sql('UPDATE drivers SET online=false');
  } finally {
    await db.end();
  }
});

test('შეტყობინებები, რეისები, საჩივარი, პრომო ერთხელ, დისპეტჩერი, სტატისტიკა', { skip }, async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const sql = (text, params) => db.query(text, params).then((r) => r.rows);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (check, what) => {
    for (let i = 0; i < 60; i++) { const v = await check(); if (v) return v; await sleep(200); }
    assert.fail(what);
  };
  try {
    const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
    const manage = async (body, status = 200, cookie = admin) => {
      const r = await call('/api/admin/manage', { body, cookie });
      assert.equal(r.status, status, JSON.stringify(r.data));
      return r.data;
    };
    await sql(`UPDATE orders SET status='cancelled' WHERE status IN ('scheduled','searching','assigned','arrived','ongoing')`);
    await sql(`UPDATE drivers SET online=false, status='blocked'`);
    await manage({ action: 'settings', commission_percent: '0', ride_commission_percent: '10', push_minutes: '10', surge_windows: '', surge_now: '1' });
    await manage({ action: 'settings', push_minutes: '90' }, 400);
    const home = { lat: 41.5953, lon: 44.0914, label: 'წალკა' }, there = { lat: 41.62, lon: 44.09, label: 'ბოლო' };
    const create = (phone, extra = {}) => call('/api/orders', { body: { from: home, to: there, tariff: 'eco', name: 'ანა', phone, ...extra } });
    const driver = async (phone) => {
      const r = { name: 'რეისი მძღოლი', phone, password: 'long-password', plate: 'dd-1', class: 'eco', ...CAR };
      await call('/api/driver/register', { body: r });
      const cookie = (await call('/api/driver/login', { body: r })).cookie;
      const [{ id }] = await sql('SELECT id FROM drivers WHERE phone=$1', [`+995${phone}`]);
      await call(`/api/admin/drivers/${id}`, { body: { status: 'approved' }, cookie: admin });
      return { cookie, id };
    };
    const A = await driver('555800001'), B = await driver('555800002');

    // --- შეტყობინებები ---
    const phoneKeys = createECDH('prime256v1');
    phoneKeys.generateKeys();
    const auth = randomBytes(16).toString('base64url');
    const sub = (endpoint) => ({ endpoint, keys: { p256dh: phoneKeys.getPublicKey('base64url'), auth } });
    const mine = `http://127.0.0.1:${PUSH_PORT}`;
    const read = (m) => JSON.parse(ece.decrypt(m.body, { version: 'aes128gcm', privateKey: phoneKeys, authSecret: auth }).toString());
    const got = (path, title) => until(() => pushed.filter((m) => m.path === path).map(read).find((x) => x.title === title), `${path}: ${title}`);
    assert.equal((await call('/api/push')).data.key.length, 87);
    for (const bad of ['https://evil.example/x', 'http://127.0.0.1:1/x', 'https://fcm.googleapis.com.evil.example/x', 'http://fcm.googleapis.com/x', 'https://user@fcm.googleapis.com/x']) {
      assert.equal((await call('/api/push', { body: { subscription: sub(bad) }, cookie: A.cookie })).status, 400, bad);
    }
    assert.equal((await call('/api/push', { body: { subscription: sub(`${mine}/a`) } })).status, 401, 'მძღოლის გამოწერას შესვლა სჭირდება');
    assert.equal((await call('/api/push', { body: { subscription: sub(`${mine}/a`) }, cookie: A.cookie })).status, 200);
    await call('/api/driver/location', { body: { online: true, lat: home.lat, lon: home.lon }, cookie: A.cookie });
    // საიტი „დახურულია“: ბოლო სიგნალი 5 წუთის წინ იყო, შეთავაზება მაინც მოდის
    await sql(`UPDATE drivers SET seen_at = now() - interval '5 minutes' WHERE id=$1`, [A.id]);
    const made = await create('555900001');
    const offered = await got('/a', 'ახალი შეკვეთა');
    assert.equal(offered.url, '/driver');
    assert.equal(offered.urgent, true);
    assert.equal(JSON.stringify(offered).includes('555900001'), false, 'მგზავრის ნომერი არ იგზავნება');
    const first = pushed.find((m) => m.path === '/a');
    assert.equal(first.headers['content-encoding'], 'aes128gcm');
    assert.match(first.headers.authorization, /^vapid t=/);
    assert.ok(Number(first.headers.ttl) <= 60);

    const token = made.data.token;
    assert.equal((await call('/api/push', { body: { subscription: sub(`${mine}/p`), order: token, lang: 'en' } })).status, 200);
    const [{ id: orderId }] = await sql('SELECT id FROM orders WHERE token=$1', [token]);
    assert.equal((await call(`/api/driver/orders/${orderId}`, { body: { action: 'accept' }, cookie: A.cookie })).status, 200);
    assert.equal((await got('/p', 'Driver is on the way')).url, `/order/${token}`);
    await call(`/api/driver/orders/${orderId}`, { body: { action: 'arrived' }, cookie: A.cookie });
    await got('/p', 'Driver has arrived');
    await call(`/api/driver/orders/${orderId}/messages`, { body: { body: 'გარეთ ვარ' }, cookie: A.cookie });
    await got('/p', 'Message from your driver');
    await call(`/api/orders/${token}/messages`, { body: { body: 'მოვდივარ' } });
    await got('/a', 'შეტყობინება მგზავრისგან');
    // მანქანის მოთხოვნის პასუხი და კატეგორიის შეცვლა
    assert.equal((await call('/api/driver/class', { body: { plate: 'pp-1', ...CAR, brand: 'Toyota', model: 'Camry' }, cookie: A.cookie })).status, 200);
    const [{ id: asked }] = await sql(`SELECT id FROM class_requests WHERE driver_id=$1 AND status='pending'`, [A.id]);
    await manage({ action: 'class.decide', request: asked, approve: true });
    await got('/a', 'მოთხოვნა დადასტურდა: კომფორტი');
    await manage({ action: 'driver.class', id: A.id, class: 'eco' });
    await got('/a', 'შენი კატეგორია შეიცვალა: ეკონომი');
    // გაუქმებული გამოწერა (410) იშლება
    assert.equal((await call('/api/push', { body: { subscription: sub(`${mine}/gone`) }, cookie: B.cookie })).status, 200);
    await manage({ action: 'settings', push_minutes: '0' });
    await call('/api/driver/location', { body: { online: true, lat: home.lat, lon: home.lon }, cookie: B.cookie });
    await create('555900002');
    await until(async () => !(await sql('SELECT 1 FROM push_subs WHERE driver_id=$1', [B.id])).length, '410 არ წაშალა');
    await manage({ action: 'settings', push_minutes: '10' });
    await call('/api/driver/logout', { body: {}, cookie: B.cookie });
    await sql(`UPDATE orders SET status='cancelled' WHERE status IN ('searching','assigned','arrived','ongoing')`);

    // --- პრომო ერთ ნომერზე ერთხელ ---
    await manage({ action: 'promo.save', code: 'ONE100', amount: 100, max_uses: 0 });
    const p1 = await create('555900010', { promo: 'one100' });
    assert.equal(p1.status, 200);
    const again = await create('555900010', { promo: 'ONE100' });
    assert.equal(again.status, 400);
    assert.match(again.data.error, /უკვე გამოყენებულია/);
    assert.equal((await create('555900011', { promo: 'ONE100' })).status, 200);
    await call(`/api/orders/${p1.data.token}/cancel`, { body: {} });
    assert.equal((await create('555900010', { promo: 'ONE100' })).status, 200, 'გაუქმებული არ ითვლება');

    // --- საჩივარი და დარჩენილი ნივთი ---
    const report = (body) => call(`/api/orders/${token}/report`, { body });
    assert.equal((await report({ kind: 'x', body: 'ჩანთა დამრჩა' })).status, 400);
    assert.equal((await report({ kind: 'lost', body: 'ა' })).status, 400);
    for (let i = 0; i < 3; i++) assert.equal((await report({ kind: 'lost', body: 'ჩანთა დამრჩა' })).status, 200);
    assert.equal((await report({ kind: 'lost', body: 'ჩანთა დამრჩა' })).status, 409);
    assert.equal((await call(`/api/orders/${token}`)).data.reports, 3);
    const inbox = async (cookie = admin) => (await call('/api/admin/inbox', { cookie })).data;
    assert.equal((await inbox()).reports.length, 3);
    await manage({ action: 'report.resolve', id: (await inbox()).reports[0].id });
    assert.equal((await call('/api/admin/overview', { cookie: admin })).data.stats.reports, 2);
    assert.equal((await call('/api/admin/inbox')).status, 401);

    // --- რეისები ---
    const departs = new Date(Date.now() + 2 * 3600_000).toISOString();
    const newRide = { action: 'create', from: 'წალკა', to: 'თბილისი', departsAt: departs, seats: 3, price: 1500, comment: 'დიდუბემდე' };
    assert.equal((await call('/api/driver/rides', { body: newRide })).status, 401);
    assert.equal((await call('/api/driver/rides', { body: { ...newRide, departsAt: new Date().toISOString() }, cookie: A.cookie })).status, 400);
    assert.equal((await call('/api/driver/rides', { body: { ...newRide, seats: 20 }, cookie: A.cookie })).status, 400);
    assert.equal((await call('/api/driver/rides', { body: newRide, cookie: A.cookie })).status, 200);
    const listed = async () => (await call('/api/rides')).data.rides;
    let [ride] = await listed();
    assert.equal(ride.left, 3);
    assert.equal(JSON.stringify(ride).includes('555800001'), false, 'ნომერი ჯავშნამდე არ ჩანს');
    const book = (phone, seats = 1) => call('/api/rides', { body: { ride: ride.id, name: 'ნინო', phone, seats, pickup: 'ცენტრი' } });
    const b1 = await book('555900020', 2);
    assert.equal(b1.status, 200);
    await got('/a', 'ახალი ჯავშანი: 2 ადგილი');
    assert.equal((await book('555900020')).status, 409, 'ერთი ნომერი ერთხელ');
    assert.equal((await book('555900021', 2)).status, 409, 'ადგილი აღარ ყოფნის');
    const race = await Promise.all(['555900022', '555900023', '555900024'].map((n) => book(n)));
    assert.equal(race.filter((r) => r.status === 200).length, 1, 'ბოლო ადგილი ერთს ხვდება');
    let booking = (await call(`/api/rides/${b1.data.token}`)).data;
    assert.equal(booking.state, 'booked');
    assert.equal(booking.driver_phone, '+995555800001');
    assert.equal((await call(`/api/rides/${b1.data.token}`, { body: {} })).status, 200);
    booking = (await call(`/api/rides/${b1.data.token}`)).data;
    assert.equal(booking.state, 'cancelled');
    assert.equal(booking.driver_phone, undefined);
    await got('/a', 'ჯავშანი გაუქმდა');
    assert.equal((await listed())[0].left, 2);
    assert.equal((await book('555900025', 2)).status, 200);
    let own = (await call('/api/driver/rides', { cookie: A.cookie })).data.rides;
    assert.equal(own[0].bookings.length, 2);
    // მეორე რეისი: გაუქმება მგზავრს ატყობინებს; სხვა მძღოლი ვერ აუქმებს
    assert.equal((await call('/api/driver/rides', { body: { ...newRide, to: 'ბათუმი' }, cookie: A.cookie })).status, 200);
    const second = (await listed()).find((r) => r.to_label === 'ბათუმი');
    const b2 = await call('/api/rides', { body: { ride: second.id, name: 'ნინო', phone: '555900026', seats: 1 } });
    await call('/api/push', { body: { subscription: sub(`${mine}/r`), booking: b2.data.token, lang: 'ru' } });
    const C = await driver('555800003');
    assert.equal((await call('/api/driver/rides', { body: { action: 'cancel', id: second.id }, cookie: C.cookie })).status, 409);
    assert.equal((await call('/api/driver/rides', { body: { action: 'cancel', id: second.id }, cookie: A.cookie })).status, 200);
    assert.equal((await got('/r', 'Рейс отменён')).url, `/rides/${b2.data.token}`);
    assert.equal((await call(`/api/rides/${b2.data.token}`)).data.state, 'ride_cancelled');
    // გასვლის შემდეგ: საკომისიო 3 ადგილზე, ნამუშევარში ჩანს, გაუქმება აღარ შეიძლება
    await sql(`UPDATE rides SET departs_at = now() - interval '30 minutes' WHERE id=$1`, [ride.id]);
    assert.equal((await call('/api/driver/rides', { body: { action: 'cancel', id: ride.id }, cookie: A.cookie })).status, 409);
    assert.equal((await book('555900027')).status, 409);
    await sql(`UPDATE rides SET departs_at = now() - interval '2 hours' WHERE id=$1`, [ride.id]);
    await until(async () => (await sql('SELECT 1 FROM ledger WHERE ride_id=$1', [ride.id])).length, 'საკომისიო არ დაირიცხა');
    await sleep(2500);
    const fees = await sql('SELECT amount FROM ledger WHERE ride_id=$1', [ride.id]);
    assert.deepEqual(fees.map((f) => f.amount), [-450], 'ერთხელ');
    const work = (await call('/api/driver/earnings?by=day', { cookie: A.cookie })).data.rows;
    assert.equal(work.reduce((n, r) => n + r.turnover, 0) >= 4500, true);

    // --- დისპეტჩერი ---
    await manage({ action: 'staff.save', name: 'დისპი', password: 'short' }, 400);
    await manage({ action: 'staff.save', name: 'დისპი', password: 'dispatch-pass' });
    const login = (password, name = 'დისპი') => call('/api/admin/login', { body: { name, password } });
    assert.equal((await login('wrong-password')).status, 401);
    assert.equal((await login(ADMIN)).status, 401, 'ადმინის პაროლი სახელით არ გადის');
    const desk = (await login('dispatch-pass')).cookie;
    assert.ok(desk);
    const view = (await call('/api/admin/overview?f=unpaid', { cookie: desk })).data;
    assert.equal(view.role, 'dispatcher');
    assert.equal(view.stats.turnover, undefined);
    assert.equal(view.stats.unpaid, undefined);
    assert.equal(view.drivers.some((d) => d.balance !== undefined || d.docs.length), false);
    for (const path of ['/api/admin/data', '/api/admin/reports', '/api/admin/stats', `/api/admin/drivers/${A.id}/earnings`, `/api/admin/drivers/${A.id}/docs/license`]) {
      assert.equal((await call(path, { cookie: desk })).status, 403, path);
    }
    assert.equal((await call('/api/admin/tariffs/eco', { body: { base: 0 }, cookie: desk })).status, 403);
    assert.equal((await call(`/api/admin/drivers/${A.id}`, { body: { status: 'blocked' }, cookie: desk })).status, 403);
    for (const action of ['settings', 'staff.save', 'staff.delete', 'driver.payment', 'driver.reset', 'driver.vip', 'promo.save', 'place.save', 'company.save', 'block.remove', 'fee.forgive']) {
      await manage({ action }, 403, desk);
    }
    const phoned = await manage({ action: 'order.create', from: home, to: there, tariff: 'eco', name: 'ტელეფონით', phone: '555900030' }, 200, desk);
    assert.equal((await call(`/api/admin/orders/${phoned.id}`, { body: {}, cookie: desk })).status, 200);
    assert.equal((await inbox(desk)).rides.length >= 2, true);
    await manage({ action: 'staff.save', name: 'დისპი', password: 'another-pass' });
    assert.equal((await call('/api/admin/overview', { cookie: desk })).status, 401, 'პაროლის შეცვლა აგდებს');
    const desk2 = (await login('another-pass')).cookie;
    const staff = (await call('/api/admin/data', { cookie: admin })).data.staff;
    await manage({ action: 'staff.delete', id: staff[0].id });
    assert.equal((await call('/api/admin/overview', { cookie: desk2 })).status, 401);
    assert.equal((await call('/api/admin/data', { cookie: admin })).status, 200, 'ადმინი რჩება');

    // --- სტატისტიკა და საჯარო გვერდები ---
    const stats = (await call('/api/admin/stats', { cookie: admin })).data;
    assert.ok(stats.totals.total > 0 && stats.hours.length && stats.weekdays.length);
    assert.equal(stats.rides.seats >= 3, true);
    for (const path of ['/', '/prices', '/rides', '/terms', '/poster', '/robots.txt', '/sitemap.xml', '/sw.js', '/app.webmanifest', '/driver.webmanifest', '/og.png', '/qr-site.svg']) {
      assert.equal((await fetch(BASE + path)).status, 200, path);
    }
    assert.match(await (await fetch(`${BASE}/`)).text(), /og:image[^>]+https:\/\/dashtaxi\.online\/og\.png/);
    assert.match(await (await fetch(`${BASE}/driver`)).text(), /driver\.webmanifest/);
  } finally {
    await db.end();
  }
});

test('აუდიტი: წილადი პარამეტრი, დავალიანების ლიმიტი, შორიდან მისვლა', { skip }, async () => {
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  const settings = (values) => call('/api/admin/manage', { body: { action: 'settings', ...values }, cookie: admin });
  const home = { lat: 41.5953, lon: 44.0914, label: 'წალკა' }, there = { lat: 41.62, lon: 44.09, label: 'ბოლო' };

  for (const key of ['wait_free_min', 'cancel_free_min', 'offer_seconds', 'max_active_orders']) {
    assert.equal((await settings({ [key]: '2.5' })).status, 400, key);
  }
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    // ადრე შენახული წილადი შეკვეთის გვერდს არ უნდა აგდებდეს.
    await db.query("INSERT INTO settings VALUES ('cancel_free_min','2.5'),('wait_free_min','2.5') ON CONFLICT (key) DO UPDATE SET value=excluded.value");
    await settings({ surge_now: '1' });
    const { token } = (await call('/api/orders', { body: { from: home, to: there, tariff: 'eco', name: 'ნინო', phone: '555870001' } })).data;
    assert.equal((await call(`/api/orders/${token}`)).status, 200);
    assert.equal((await call(`/api/orders/${token}/cancel`, { body: {} })).status, 200);

    const reg = { name: 'ვალი', phone: '555870002', password: 'long-password', plate: 'dd-1', class: 'eco', ...CAR };
    assert.equal((await call('/api/driver/register', { body: reg })).status, 200);
    const cookie = (await call('/api/driver/login', { body: reg })).cookie;
    const { rows: [{ id }] } = await db.query("SELECT id FROM drivers WHERE phone='+995555870002'");
    await call(`/api/admin/drivers/${id}`, { body: { status: 'approved' }, cookie: admin });
    await db.query("INSERT INTO ledger (driver_id,amount,kind,note) VALUES ($1,-5000,'commission','ტესტი')", [id]);
    assert.equal((await settings({ debt_limit: '1000' })).status, 200);
    const on = await call('/api/driver/location', { body: { online: true, lat: home.lat, lon: home.lon }, cookie });
    assert.equal(on.status, 403);
    assert.match(on.data.error, /ლიმიტ/);
    assert.equal((await settings({ debt_limit: '0' })).status, 200);
    assert.equal((await call('/api/driver/location', { body: { online: true, lat: home.lat, lon: home.lon }, cookie })).status, 200);

    // 500 მ-ზე შორიდან „ადგილზე ვარ“: ლოდინი და საფასური არ ირიცხება.
    await db.query("UPDATE orders SET status='cancelled' WHERE status IN ('scheduled','searching')");
    await db.query('UPDATE drivers SET online=false WHERE id <> $1', [id]);
    assert.equal((await settings({ wait_per_min: '30', wait_free_min: '0', cancel_fee: '200', cancel_free_min: '5' })).status, 200);
    const act = (order, action, extra) => call(`/api/driver/orders/${order}`, { body: { action, ...extra }, cookie });
    const far = { lat: home.lat + 0.02, lon: home.lon };
    const take = async (phone) => {
      const made = await call('/api/orders', { body: { from: home, to: there, tariff: 'eco', name: 'ნინო', phone } });
      // განაწილება წამში ერთხელ ეშვება
      await new Promise((r) => setTimeout(r, 1100));
      const [offer] = (await call('/api/driver/state', { cookie })).data.available;
      assert.equal((await act(offer.id, 'accept')).status, 200);
      assert.equal((await act(offer.id, 'arrived', far)).status, 200);
      await db.query("UPDATE orders SET arrived_at = now() - interval '20 minutes' WHERE id=$1", [offer.id]);
      return { id: offer.id, token: made.data.token };
    };
    const first = await take('555870003');
    assert.equal((await call('/api/driver/state', { cookie })).data.order.arrived_far, true);
    const seen = (await call(`/api/orders/${first.token}`)).data;
    assert.deepEqual([seen.status, seen.wait, seen.cancel_fee], ['arrived', null, 0]);
    assert.equal((await act(first.id, 'noshow')).status, 409, 'შორიდან „არ გამოცხადდა“ ვერ იქნება');
    assert.equal((await act(first.id, 'start')).status, 200);
    assert.equal((await call(`/api/orders/${first.token}`)).data.wait_fee, 0);
    assert.equal((await act(first.id, 'complete')).status, 200);
    const second = await take('555870004');
    assert.equal((await call(`/api/orders/${second.token}/cancel`, { body: {} })).status, 200);
    const { rows: [{ count }] } = await db.query('SELECT count(*)::int AS count FROM fees WHERE from_order=$1', [second.id]);
    assert.equal(count, 0, 'გაუქმების საფასური არ ჩაიწერა');
    await settings({ wait_per_min: '0', wait_free_min: '3', cancel_fee: '0' });
  } finally {
    await db.end();
  }
});

test('ადმინის აპის შეტყობინებები', { skip }, async () => {
  assert.equal((await call('/api/admin/alerts')).status, 401);
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  const keys = async () => (await call('/api/admin/alerts', { cookie: admin })).data.items.map((i) => i.key);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query("UPDATE orders SET status='cancelled' WHERE status IN ('scheduled','searching')");
    const { token } = (await order('555880001')).data;
    const { rows: [{ id }] } = await db.query('SELECT id FROM orders WHERE token=$1', [token]);
    assert.ok((await keys()).includes(`order-${id}`));
    assert.ok(!(await keys()).includes(`stuck-${id}`), 'ახალი შეკვეთა ჯერ არ არის გაჭედილი');

    await db.query("UPDATE orders SET created_at = now() - interval '3 minutes' WHERE id=$1", [id]);
    assert.ok((await keys()).includes(`stuck-${id}`));
    await db.query("UPDATE orders SET status='expired', finished_at=now() WHERE id=$1", [id]);
    const now = await keys();
    assert.ok(now.includes(`lost-${id}`) && !now.includes(`stuck-${id}`) && !now.includes(`order-${id}`));

    const reg = { name: 'ახალი', phone: '555880002', password: 'long-password', plate: 'al-1', class: 'eco', ...CAR };
    assert.equal((await call('/api/driver/register', { body: reg })).status, 200);
    const { rows: [{ id: driver }] } = await db.query("SELECT id FROM drivers WHERE phone='+995555880002'");
    assert.ok((await keys()).includes(`driver-${driver}`));
    await call(`/api/admin/drivers/${driver}`, { body: { status: 'approved' }, cookie: admin });
    assert.ok(!(await keys()).includes(`driver-${driver}`));

    const { rows: [report] } = await db.query("INSERT INTO reports (order_id,kind,body) VALUES ($1,'lost','ჩანთა დამრჩა') RETURNING id", [id]);
    const item = (await call('/api/admin/alerts', { cookie: admin })).data.items.find((i) => i.key === `report-${report.id}`);
    assert.deepEqual([item.type, item.title, item.text], ['report', 'დარჩენილი ნივთი', 'ჩანთა დამრჩა']);
  } finally {
    await db.end();
  }
});

test('ადმინ პანელი: ბარათები, მოხსნა და დასრულება, მგზავრები, ფინანსები', { skip }, async () => {
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  const manage = (body, cookie = admin) => call('/api/admin/manage', { body, cookie });
  const get = async (path, cookie = admin) => (await call(path, { cookie })).data;
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query("UPDATE orders SET status='cancelled' WHERE status IN ('scheduled','searching')");
    await db.query('UPDATE drivers SET online=false');
    await manage({ action: 'settings', commission_percent: '10', debt_limit: '0' });

    // მძღოლის დამატება და რედაქტირება ადმინიდან.
    const reg = { action: 'driver.add', name: 'ნიკა', phone: '555890001', car: 'Kia', plate: 'kk-1', class: 'eco' };
    const added = (await manage(reg)).data;
    assert.ok(added.id && added.password.length >= 8);
    assert.equal((await manage(reg)).status, 409);
    const cookie = (await call('/api/driver/login', { body: { phone: '555890001', password: added.password } })).cookie;
    assert.equal((await manage({ ...reg, action: 'driver.save', id: added.id, plate: 'zz-9', note: 'სანდო' })).status, 200);
    const card = await get(`/api/admin/drivers/${added.id}`);
    assert.deepEqual([card.driver.status, card.driver.plate, card.driver.note, card.driver.balance], ['approved', 'ZZ-9', 'სანდო', 0]);

    // მოხსნა: შეკვეთა ისევ ეძებს; დასრულება: საკომისიო ირიცხება.
    await call('/api/driver/location', { body: { online: true, lat: from.lat, lon: from.lon }, cookie });
    const act = (id, action) => call(`/api/driver/orders/${id}`, { body: { action }, cookie });
    const take = async () => {
      await new Promise((r) => setTimeout(r, 1100));
      const [offer] = (await call('/api/driver/state', { cookie })).data.available;
      assert.equal((await act(offer.id, 'accept')).status, 200);
      return offer.id;
    };
    const { token } = (await order('555890002')).data;
    const id = await take();
    assert.equal((await manage({ action: 'order.complete', id })).status, 409, 'დაუწყებელი არ სრულდება');
    assert.equal((await manage({ action: 'order.release', id })).status, 200);
    assert.equal((await get(`/api/orders/${token}`)).status, 'searching');
    assert.equal((await manage({ action: 'order.release', id })).status, 409);
    assert.equal((await manage({ action: 'order.assign', id, driver: added.id })).status, 200);
    assert.equal((await act(id, 'arrived')).status, 200);
    assert.equal((await act(id, 'start')).status, 200);
    assert.equal((await manage({ action: 'order.release', id })).status, 409, 'დაწყებულს ვერ მოხსნი');
    assert.equal((await manage({ action: 'order.complete', id })).status, 200);
    const full = await get(`/api/admin/orders/${id}`);
    assert.equal(full.order.status, 'completed');
    assert.deepEqual(full.money.map((m) => [m.kind, m.amount]), [['commission', -Math.round(full.order.price / 10)]]);

    // ისტორია: სტატუსით, თარიღით და ძებნით.
    const today = new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);
    const done = await get(`/api/admin/orders?state=completed&from=${today}&to=${today}&q=555890002`);
    assert.deepEqual([done.total.count, done.total.completed, done.total.turnover, done.orders[0].id], [1, 1, full.order.price, id]);
    assert.equal((await get(`/api/admin/orders?state=completed&to=2020-01-01`)).total.count, 0);
    assert.equal((await call('/api/admin/orders?from=2026-02-31', { cookie: admin })).status, 200, 'არასწორი თარიღი უგულებელყოფილია');

    // მგზავრი: სია, ბარათი, შენიშვნა.
    assert.equal((await manage({ action: 'passenger.note', phone: '555890002', note: 'მუდმივი' })).status, 200);
    const person = await get('/api/admin/passengers?phone=555890002');
    assert.deepEqual([person.phone, person.orders, person.completed, person.spent, person.note, person.blocked], ['+995555890002', 1, 1, full.order.price, 'მუდმივი', false]);
    assert.equal((await get('/api/admin/passengers?phone=%2B995555890002')).orders, 1);
    assert.equal((await get('/api/admin/passengers?q=555890002')).passengers.length, 1);
    assert.equal((await call('/api/admin/passengers?phone=555000000', { cookie: admin })).status, 404);

    // ფინანსები და მთავარი გვერდი.
    const money = await get('/api/admin/finance');
    assert.ok(money.sums.fee_today >= Math.round(full.order.price / 10));
    assert.ok(money.sums.trips_today >= 1 && money.sums.turnover_today >= full.order.price);
    assert.equal(money.percent, 10);
    const row = money.byDriver.find((d) => d.id === added.id);
    assert.deepEqual([row.trips_today, row.turnover_today, row.fee_today], [1, full.order.price, Math.round(full.order.price / 10)]);
    const board = await get('/api/admin/dashboard');
    assert.equal(board.series.length, 14);
    assert.ok(board.today.completed >= 1 && board.today.turnover >= full.order.price && board.today.commission > 0);

    // დისპეტჩერი: ფულს ვერ ხედავს და ვერ ცვლის.
    assert.equal((await manage({ action: 'staff.save', name: 'მაკა', password: 'dispatch-pass' })).status, 200);
    const staff = (await call('/api/admin/login', { body: { name: 'მაკა', password: 'dispatch-pass' } })).cookie;
    for (const action of ['order.complete', 'driver.add', 'driver.save']) {
      assert.equal((await manage({ ...reg, action, id: added.id }, staff)).status, 403, action);
    }
    assert.equal((await call('/api/admin/finance', { cookie: staff })).status, 403);
    assert.equal((await get('/api/admin/dashboard', staff)).today.turnover, undefined);
    assert.equal((await get('/api/admin/orders?state=completed', staff)).total.turnover, undefined);
    assert.deepEqual((await get(`/api/admin/orders/${id}`, staff)).money, []);
    const seen = (await get(`/api/admin/drivers/${added.id}`, staff)).driver;
    assert.deepEqual([seen.balance, seen.note, seen.docs], [undefined, '', []]);
    assert.equal((await manage({ action: 'driver.offline', id: added.id }, staff)).status, 200);
    assert.equal((await get(`/api/admin/drivers/${added.id}`)).driver.online, false);
    for (const path of ['finance', 'passengers', 'dashboard', 'orders']) assert.equal((await call(`/api/admin/${path}`)).status, 401, path);
    await manage({ action: 'settings', commission_percent: '0' });
  } finally {
    await db.end();
  }
});

test('ფასები: ერთი შენახვა, შემავალი და შორი კილომეტრები, ღამის და გაჩერების ნამატი', { skip }, async () => {
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  const save = (body, cookie = admin) => call('/api/admin/manage', { body: { action: 'prices.save', ...body }, cookie });
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const before = (await db.query("SELECT * FROM tariffs WHERE id='eco'")).rows[0];
  const plain = { night_percent: '0', night_from: '23:00', night_to: '06:00', surge_now: '1', surge_windows: '', price_round: '10', fee_airport: '0', fee_delivery: '0', night_fixed: '1', surge_fixed: '0' };
  try {
    // ცალკე ადგილი: ახლა დღეა თუ ღამე, შედეგი არ უნდა იცვლებოდეს.
    const night = { night_from: '00:00', night_to: '23:59' }, day = { night_from: '00:00', night_to: '00:00' };
    const eco = { base: 300, per_km: 100, per_min: 0, min_price: 200, hourly: 2000, free_m: 0, far_from_m: 0, far_per_km: 0, night_fee: 0, stop_fee: 0 };
    const set = async (tariff, settings) => assert.equal((await save({ tariffs: { eco: { ...eco, ...tariff } }, settings: { ...plain, ...day, ...settings } })).status, 200);
    const a = { lat: 41.5953, lon: 44.0914 }, b = { lat: 41.65, lon: 44.0914, label: 'შორს' };
    const quote = async (extra = {}) => (await call('/api/quote', { body: { from: a, to: b, ...extra } })).data;
    const price = async (extra) => (await quote(extra)).tariffs.find((t) => t.id === 'eco');
    await set({});
    const { distanceM } = await quote();
    const ten = (v) => Math.round(v / 10) * 10;
    assert.equal((await price()).price, ten(300 + distanceM / 10));
    await set({ free_m: 2000 });
    assert.equal((await price()).price, ten(300 + (distanceM - 2000) / 10));
    await set({ far_from_m: 3000, far_per_km: 50 });
    assert.equal((await price()).price, ten(300 + 300 + (distanceM - 3000) / 20));
    const base = (await price()).price;
    await set({ far_from_m: 3000, far_per_km: 50, night_fee: 150 }, { ...night, night_percent: '20' });
    const dark = await price();
    assert.deepEqual([dark.price, dark.night], [base + ten(base * 0.2) + 150, ten(base * 0.2) + 150]);
    await set({ stop_fee: 100, min_price: 100_00 }, { price_round: '100' });
    const stop = { stops: [{ lat: 41.62, lon: 44.0914, label: 'შუა' }] };
    assert.equal((await price(stop)).price, 10100, 'მინიმუმს ემატება გაჩერება');
    await set({}, { fee_airport: '300' });
    assert.equal((await price({ kind: 'airport' })).price, ten(300 + distanceM / 10) + 300);

    // შეკვეთა ინახავს ღამის ნამატს და ფასის გაშლას.
    await set({ night_fee: 200 }, night);
    const made = (await call('/api/orders', { body: { from: { ...a, label: 'აქ' }, to: b, tariff: 'eco', name: 'ნია', phone: '555860001' } })).data;
    const row = (await db.query('SELECT price, night, fare FROM orders WHERE token=$1', [made.token])).rows[0];
    assert.equal(row.night, 200);
    assert.equal(row.fare.reduce((n, [, v]) => n + v, 0), row.price);
    assert.equal((await call(`/api/orders/${made.token}`)).data.night, 200);
    await call(`/api/orders/${made.token}/cancel`, { body: {} });

    // ფიქსირებული ფასი: ღამის ნამატი ჩართვა-გამორთვით.
    assert.equal((await call('/api/admin/manage', { body: { action: 'place.save', kind: 'village', name: 'ფასის სოფელი', lat: b.lat, lon: b.lon, prices: { eco: 900 } }, cookie: admin })).status, 200);
    const id = (await db.query("SELECT id FROM places WHERE name='ფასის სოფელი'")).rows[0].id;
    await set({ night_fee: 200 }, { ...night, night_fixed: '1' });
    assert.equal((await price()).price, 1100);
    await set({ night_fee: 200 }, { ...night, night_fixed: '0' });
    assert.equal((await price()).price, 900);
    assert.equal((await save({ places: { [id]: { eco: 1250 } } })).status, 200);
    assert.equal((await price()).price, 1250);
    // ზუსტი ფასების გამორთვა: ფასი რჩება შენახული, მაგრამ მოქმედებს ტარიფი.
    assert.equal((await save({ settings: { fixed_on: '0' } })).status, 200);
    assert.equal((await price()).fixed, false);
    assert.equal((await save({ settings: { fixed_on: '1' } })).status, 200);
    assert.equal((await price()).price, 1250);
    assert.equal((await save({ settings: { fixed_on: '2' } })).status, 400);
    assert.equal((await save({ places: { [id]: {} } })).status, 200);
    assert.equal((await price()).fixed, false, 'ცარიელი ფასი = მანძილით');

    // მთავარ გვერდს „-დან“ ფასი კონფიგიდან მოაქვს: ადმინში შენახული მაშინვე ჩანს.
    await set({ min_price: 850 });
    assert.equal((await call('/api/config')).data.tariffs.find((x) => x.id === 'eco').min_price, 850);
    await db.query('DELETE FROM places WHERE id=$1', [id]);

    // არასწორი მნიშვნელობა არაფერს ცვლის; დისპეტჩერს და სტუმარს არ შეუძლია.
    assert.equal((await save({ tariffs: { eco: { ...eco, base: 777 } }, settings: { night_from: '25:00' } })).status, 400);
    assert.equal((await save({ tariffs: { eco: { ...eco, per_km: -1 } } })).status, 400);
    assert.equal((await db.query("SELECT base FROM tariffs WHERE id='eco'")).rows[0].base, 300);
    assert.equal((await call('/api/admin/manage', { body: { action: 'prices.save' } })).status, 401);
    await call('/api/admin/manage', { body: { action: 'staff.save', name: 'ფასების ცდა', password: 'dispatch-pass' }, cookie: admin });
    const desk = (await call('/api/admin/login', { body: { name: 'ფასების ცდა', password: 'dispatch-pass' } })).cookie;
    assert.equal((await save({ settings: plain }, desk)).status, 403);
  } finally {
    await save({ tariffs: { eco: { ...before, active: before.active } }, settings: plain });
    await db.end();
  }
});

test('მოსაკრებელი: პროცენტი, კვირის ვადა, „გადაიხადა“ და წვდომის აღდგენა', { skip }, async () => {
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  const manage = (body, cookie = admin) => call('/api/admin/manage', { body, cookie });
  const fees = async () => (await call('/api/admin/fees', { cookie: admin })).data;
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query("UPDATE orders SET status='cancelled' WHERE status IN ('scheduled','searching')");
    await db.query('UPDATE drivers SET online=false');
    assert.equal((await manage({ action: 'settings', pay_day: '9' })).status, 400);
    assert.equal((await manage({ action: 'settings', commission_percent: '10', pay_day: '1', pay_hour: '4', debt_limit: '0' })).status, 200);
    const make = async (phone) => {
      const added = (await manage({ action: 'driver.add', name: phone, phone, car: 'Opel', plate: 'fe-1', class: 'eco' })).data;
      return { id: added.id, cookie: (await call('/api/driver/login', { body: { phone, password: added.password } })).cookie };
    };
    const worker = await make('555850001'), idle = await make('555850002');
    const go = () => call('/api/driver/location', { body: { online: true, lat: from.lat, lon: from.lon }, cookie: worker.cookie });
    const row = async (id) => (await fees()).drivers.find((d) => d.id === id);

    await go();
    await order('555850009');
    await new Promise((r) => setTimeout(r, 1100));
    const [offer] = (await call('/api/driver/state', { cookie: worker.cookie })).data.available;
    for (const action of ['accept', 'arrived', 'start', 'complete']) {
      assert.equal((await call(`/api/driver/orders/${offer.id}`, { body: { action }, cookie: worker.cookie })).status, 200, action);
    }
    const due = Math.round(offer.price / 10);
    let mine = await row(worker.id);
    assert.deepEqual([mine.earned, mine.trips, mine.balance, mine.overdue], [offer.price, 1, -due, 0], 'ამ კვირის ვალი ჯერ ვადაგასული არ არის');
    assert.deepEqual([(await row(idle.id)).earned, (await row(idle.id)).balance], [0, 0]);

    // ვადა გავიდა: ხაზზე ვერ გადის, ადმინს აპში შეტყობინება მისდის.
    await db.query("UPDATE ledger SET created_at = now() - interval '8 days' WHERE driver_id=$1", [worker.id]);
    assert.ok((await row(worker.id)).overdue >= due);
    assert.equal((await go()).status, 403);
    const alerts = (await call('/api/admin/alerts', { cookie: admin })).data.items;
    assert.ok(alerts.some((i) => i.type === 'fee' && i.title === 'მოსაკრებელი მძღოლებიდან'));
    const stats = (await call('/api/admin/overview', { cookie: admin })).data.stats;
    assert.ok(stats.owing >= 1 && stats.owed >= due && stats.unpaid >= 1);

    // ნაწილობრივი გადახდა ნამუშევარს არ ანულებს.
    await manage({ action: 'driver.payment', id: worker.id, amount: 1 });
    mine = await row(worker.id);
    assert.deepEqual([mine.earned, mine.balance], [offer.price, 1 - due]);

    // „გადაიხადა“: თანხა უნდა ემთხვეოდეს, ორჯერ არ ჩაიწერება, წვდომა ბრუნდება.
    assert.equal((await manage({ action: 'driver.settle', id: worker.id, amount: due + 5 })).status, 409);
    const twice = await Promise.all([1, 2].map(() => manage({ action: 'driver.settle', id: worker.id, amount: due - 1 })));
    assert.deepEqual(twice.map((r) => r.status).sort(), [200, 409]);
    mine = await row(worker.id);
    assert.deepEqual([mine.balance, mine.overdue, mine.earned], [0, 0, 0]);
    assert.equal((await go()).status, 200);

    // ყოველდღიური ვადა (0): ორი დღის წინანდელი ვალი უკვე ვადაგასულია.
    await db.query("INSERT INTO ledger (driver_id,amount,kind,created_at) VALUES ($1,-500,'commission', now() - interval '2 days')", [idle.id]);
    await manage({ action: 'settings', pay_day: '0' });
    assert.equal((await row(idle.id)).overdue, 500);
    await manage({ action: 'driver.settle', id: idle.id, amount: 500 });

    // დისპეტჩერს და სტუმარს არ შეუძლია.
    await manage({ action: 'staff.save', name: 'მოსაკრებლის ცდა', password: 'dispatch-pass' });
    const desk = (await call('/api/admin/login', { body: { name: 'მოსაკრებლის ცდა', password: 'dispatch-pass' } })).cookie;
    assert.equal((await call('/api/admin/fees', { cookie: desk })).status, 403);
    assert.equal((await call('/api/admin/fees')).status, 401);
    assert.equal((await manage({ action: 'driver.settle', id: worker.id, amount: due }, desk)).status, 403);
  } finally {
    await manage({ action: 'settings', commission_percent: '0', pay_day: '1' });
    await db.end();
  }
});

test('საჩივრის ჩათი: მგზავრი და მძღოლი ადმინს ცალ-ცალკე ესაუბრებიან', { skip }, async () => {
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  const manage = (body, cookie = admin) => call('/api/admin/manage', { body, cookie });
  const inbox = async (id) => (await call('/api/admin/inbox', { cookie: admin })).data.reports.find((r) => r.id === id);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query("UPDATE orders SET status='cancelled' WHERE status IN ('scheduled','searching')");
    await db.query('UPDATE drivers SET online=false');
    const make = async (phone, plate) => {
      const added = (await manage({ action: 'driver.add', name: `მძღოლი ${plate}`, phone, car: 'Opel', plate, class: 'eco' })).data;
      return { id: added.id, cookie: (await call('/api/driver/login', { body: { phone, password: added.password } })).cookie };
    };
    const driver = await make('555860001', 'CH-1'), other = await make('555860002', 'CH-2');
    await call('/api/driver/location', { body: { online: true, lat: from.lat, lon: from.lon }, cookie: driver.cookie });
    const token = (await order('555860009')).data.token;
    await new Promise((r) => setTimeout(r, 1100));
    const [offer] = (await call('/api/driver/state', { cookie: driver.cookie })).data.available;
    assert.equal((await call(`/api/driver/orders/${offer.id}`, { body: { action: 'accept' }, cookie: driver.cookie })).status, 200);

    // მგზავრის აპის ფონური შემოწმება.
    const app = async (lang = 'ka') => (await call(`/api/orders/${token}/alerts?lang=${lang}`)).data;
    const first = await app('ru');
    assert.deepEqual([first.mode, first.line, first.items.map((i) => i.title)], ['live', 'Водитель в пути · Opel · CH-1', ['Водитель в пути']]);
    assert.equal((await call('/api/orders/nope/alerts')).status, 404);
    await call(`/api/driver/orders/${offer.id}/messages`, { body: { body: 'მოვდივარ' }, cookie: driver.cookie });
    assert.deepEqual((await app()).items.filter((i) => i.type === 'chat').map((i) => [i.title, i.text]), [['შეტყობინება მძღოლისგან', 'მოვდივარ']]);

    // მგზავრი წერს: ადმინს მოსდის სახელი, ნომერი, შეკვეთა, მძღოლი და მანქანის ნომერი.
    assert.equal((await call(`/api/orders/${token}/report`, { body: { kind: 'complaint', body: 'მძღოლი აგვიანებს' } })).status, 200);
    const passenger = async () => (await call(`/api/orders/${token}`)).data;
    const seen = await passenger();
    assert.deepEqual([seen.support.length, seen.support[0].body, seen.support[0].unread, seen.id], [1, 'მძღოლი აგვიანებს', 0, undefined]);
    const id = seen.support[0].id;
    let row = await inbox(id);
    assert.deepEqual([row.author, row.customer_name, row.customer_phone, row.order_id, row.driver, row.car, row.plate],
      ['passenger', 'ნინო', '+995555860009', offer.id, 'მძღოლი CH-1', 'Opel', 'CH-1']);

    // მძღოლი მგზავრის საჩივარს ვერ ხედავს, სანამ ადმინი არ მისწერს.
    const mine = async (who = driver) => (await call('/api/driver/support', { cookie: who.cookie })).data;
    assert.equal((await mine()).threads.length, 0);
    assert.equal((await call(`/api/driver/support/${id}`, { cookie: driver.cookie })).status, 404);

    const chat = `/api/orders/${token}/support/${id}`;
    const staffChat = (side) => `/api/admin/support/${id}?side=${side}`;
    assert.equal((await call(chat, { body: { body: 'სად ხართ?' } })).status, 200);
    assert.equal((await inbox(id)).unread_passenger, 1);
    const alerts = (await call('/api/admin/alerts', { cookie: admin })).data.items;
    assert.ok(alerts.some((i) => i.key.startsWith('support-') && i.id === id && i.title === 'ჩათი: მგზავრი მოგწერა'));
    assert.equal((await call(staffChat('passenger'))).status, 401);
    assert.equal((await call(`/api/admin/support/${id}`, { cookie: admin })).status, 400);
    assert.equal((await call(staffChat('passenger'), { cookie: admin })).data.messages.length, 1);
    assert.equal((await inbox(id)).unread_passenger, 0, 'გახსნისას წაკითხულია');

    assert.equal((await call(staffChat('passenger'), { body: { body: 'ვამოწმებთ' }, cookie: admin })).status, 200);
    assert.equal((await passenger()).support[0].unread, 1);
    assert.deepEqual((await app()).items.filter((i) => i.type === 'support').map((i) => i.text), ['ვამოწმებთ']);
    assert.deepEqual((await call(chat)).data.messages.map((m) => [m.sender, m.body]), [['passenger', 'სად ხართ?'], ['staff', 'ვამოწმებთ']]);
    assert.equal((await passenger()).support[0].unread, 0);
    assert.equal((await app()).items.filter((i) => i.type === 'support').length, 0, 'წაკითხული აღარ ეცნობება');

    // ადმინი მძღოლს წერს: მძღოლი მხოლოდ თავის საუბარს ხედავს.
    assert.equal((await call(staffChat('driver'), { body: { body: 'რა მოხდა?' }, cookie: admin })).status, 200);
    assert.equal((await call('/api/driver/state', { cookie: driver.cookie })).data.support, 1);
    const [thread] = (await mine()).threads;
    assert.deepEqual([thread.id, thread.body, thread.unread], [id, null, 1]);
    assert.deepEqual((await call(`/api/driver/support/${id}`, { cookie: driver.cookie })).data.messages.map((m) => m.body), ['რა მოხდა?']);
    assert.equal((await call('/api/driver/state', { cookie: driver.cookie })).data.support, 0);
    assert.equal((await call(`/api/driver/support/${id}`, { body: { body: 'საცობი იყო' }, cookie: driver.cookie })).status, 200);
    assert.equal((await inbox(id)).unread_driver, 1);
    assert.equal((await call(chat)).data.messages.length, 2, 'მგზავრი მძღოლის საუბარს ვერ ხედავს');

    // დახურულ საკითხში მხარე ვერ წერს; ხელახლა გახსნის შემდეგ წერს.
    await manage({ action: 'report.resolve', id });
    assert.equal((await call(chat, { body: { body: 'კიდევ' } })).status, 409);
    assert.equal((await call(`/api/driver/support/${id}`, { body: { body: 'კიდევ' }, cookie: driver.cookie })).status, 409);
    await manage({ action: 'report.reopen', id });
    assert.equal((await call(chat, { body: { body: 'მადლობა' } })).status, 200);

    // მძღოლის საჩივარი: მგზავრი ვერ ხედავს; სხვა მძღოლი ვერც ხედავს, ვერც წერს.
    const complain = (who) => call('/api/driver/support', { body: { order_id: offer.id, kind: 'complaint', body: 'მგზავრმა არ გადაიხადა' }, cookie: who.cookie });
    const made = await complain(driver);
    assert.equal(made.status, 200);
    assert.equal((await inbox(made.data.id)).author, 'driver');
    assert.equal((await passenger()).support.length, 1);
    assert.equal((await call(`/api/orders/${token}/support/${made.data.id}`)).status, 404);
    assert.equal((await call(`/api/orders/nope/support/${id}`)).status, 404);
    assert.equal((await complain(other)).status, 409);
    assert.equal((await mine(other)).threads.length, 0);
    assert.equal((await call(`/api/driver/support/${made.data.id}`, { cookie: other.cookie })).status, 404);
    assert.equal((await call('/api/driver/support')).status, 401);
    await call(`/api/orders/${token}/cancel`, { body: {} });
    assert.equal((await app()).mode, 'later', 'ღია საჩივარს აპი იშვიათად ამოწმებს');
    await manage({ action: 'report.resolve', id });
    assert.equal((await app()).mode, 'done');
  } finally {
    await db.end();
  }
});

test('საკუთარი რუკის ფილები: აგებამდე გარე რუკა, შემდეგ საკუთარი', { skip }, async () => {
  assert.equal((await call('/api/tiles')).status, 404);
  assert.match((await call('/api/config')).data.vectorTiles, /openfreemap/);

  const tile = Buffer.from('საცდელი ფილა');
  writeFileSync(TILES, tinyTiles(tile));
  const config = (await call('/api/config')).data;
  assert.equal(config.vectorTiles, '/api/tiles');
  assert.equal(config.tiles, null, 'სარეზერვო გარე რუკა გამორთულია');
  const json = (await call('/api/tiles', { headers: { 'x-forwarded-proto': 'https' } })).data;
  assert.equal(json.tiles[0], `https://127.0.0.1:${PORT}/api/tiles/{z}/{x}/{y}`);
  const res = await fetch(`${BASE}/api/tiles/0/0/0`);
  assert.equal(res.status, 200);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), tile);
  assert.equal((await fetch(`${BASE}/api/tiles/3/1/1`)).status, 204, 'რუკის გარეთ');
  assert.equal((await fetch(`${BASE}/api/tiles/1/5/0`)).status, 400);
  assert.equal((await fetch(`${BASE}/api/tiles/a/0/0`)).status, 400);
});

test('მგზავრის რეგისტრაცია, ID ადმინსა და მძღოლთან, კოდის განულება', { skip }, async () => {
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  const manage = (body, cookie = admin) => call('/api/admin/manage', { body, cookie });
  const get = async (path, cookie = admin) => (await call(path, { cookie })).data;
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query("UPDATE orders SET status='cancelled' WHERE status IN ('scheduled','searching')");
    await db.query('UPDATE drivers SET online=false');

    const sign = (body) => call('/api/passenger', { body });
    assert.equal((await call('/api/passenger')).data.me, null);
    assert.equal((await sign({ name: 'თამო', phone: '555910001', pin: '12' })).status, 400);
    const first = await sign({ name: 'თამო', phone: '555910001', pin: '1234' });
    assert.equal(first.status, 200);
    assert.match(first.cookie, /^dt_passenger=./);
    const me = (await call('/api/passenger', { cookie: first.cookie })).data.me;
    assert.ok(me.uid >= 10001);
    assert.deepEqual([me.name, me.phone], ['თამო', '+995555910001']);
    assert.equal((await sign({ name: 'სხვა', phone: '555910001', pin: '9999' })).status, 401, 'უცხო კოდით ვერ შედის');
    const again = await sign({ phone: '555 91 00 01', pin: '1234' });
    assert.equal((await call('/api/passenger', { cookie: again.cookie })).data.me.uid, me.uid);

    // „ჩემი შეკვეთები“ მხოლოდ ანგარიშიდან გაკეთებულს აჩვენებს.
    const body = { from, to, tariff: 'eco', name: 'თამო', phone: '555910001' };
    const mine = (await call('/api/orders', { body, cookie: first.cookie })).data.token;
    await manage({ action: 'order.create', from, to, tariff: 'eco', name: 'თამო', phone: '555910001' });
    const history = (await call('/api/passenger?history=1', { cookie: first.cookie })).data.orders;
    assert.deepEqual(history.map((o) => o.token), [mine]);
    // ანგარიშის გარეშე არც შეკვეთა მიიღება, არც ადგილის ჯავშანი.
    assert.equal((await call('/api/orders', { body: { ...body, phone: '555910009' }, guest: true })).status, 401);
    assert.equal((await call('/api/rides', { body: { ride: 1, name: 'ა', phone: '555910009', seats: 1 }, guest: true })).status, 401);

    // დისპეტჩერით შემკვეთსაც აქვს ID; შემდეგ რეგისტრაციისას იგივე რჩება და ძველი შეკვეთები არ ჩანს.
    await db.query("UPDATE orders SET status='cancelled' WHERE status='searching'");
    assert.equal((await manage({ action: 'order.create', from, to, tariff: 'eco', name: 'გია', phone: '555910002' })).status, 200);
    const guest = await get('/api/admin/passengers?phone=555910002');
    assert.deepEqual([guest.uid > me.uid, guest.registered], [true, false]);
    const late = await sign({ name: 'გია', phone: '555910002', pin: '4321' });
    const claimed = (await call('/api/passenger?history=1', { cookie: late.cookie })).data;
    assert.deepEqual([claimed.me.uid, claimed.orders], [guest.uid, []]);

    // ადმინი: სია, ძებნა ID-ით, შეკვეთის ბარათი.
    const found = (await get(`/api/admin/passengers?q=${encodeURIComponent(`ID ${me.uid}`)}`)).passengers;
    assert.deepEqual(found.map((p) => [p.uid, p.registered, p.orders]), [[me.uid, true, 2]]);
    const [byId] = (await get(`/api/admin/orders?q=${encodeURIComponent(`ID ${guest.uid}`)}`)).orders;
    assert.equal(byId.uid, guest.uid);
    assert.equal((await get(`/api/admin/orders/${byId.id}`)).order.uid, guest.uid);

    // მძღოლი აღების შემდეგ ხედავს ID-ს.
    const added = (await manage({ action: 'driver.add', name: 'სანდრო', phone: '555910100', car: 'Opel', plate: 'ID-1', class: 'eco' })).data;
    const driver = (await call('/api/driver/login', { body: { phone: '555910100', password: added.password } })).cookie;
    await db.query("UPDATE orders SET status='cancelled' WHERE status='searching'");
    await call('/api/driver/location', { body: { online: true, lat: from.lat, lon: from.lon }, cookie: driver });
    await call('/api/orders', { body, cookie: first.cookie });
    await new Promise((r) => setTimeout(r, 1100));
    const [offer] = (await call('/api/driver/state', { cookie: driver })).data.available;
    assert.equal(offer.uid, undefined, 'აღებამდე არ ჩანს');
    await call(`/api/driver/orders/${offer.id}`, { body: { action: 'accept' }, cookie: driver });
    assert.equal((await call('/api/driver/state', { cookie: driver })).data.order.uid, me.uid);

    // კოდის განულება: ძველი შესვლა უქმდება, ID იგივე რჩება. გასვლა.
    assert.equal((await manage({ action: 'passenger.reset', phone: me.phone })).status, 200);
    assert.equal((await call('/api/passenger', { cookie: first.cookie })).data.me, null);
    const fresh = await sign({ name: 'თამო', phone: '555910001', pin: '5678' });
    assert.equal((await call('/api/passenger', { cookie: fresh.cookie })).data.me.uid, me.uid);
    assert.equal((await call('/api/passenger', { body: { action: 'logout' }, cookie: fresh.cookie })).status, 200);
    assert.equal((await call('/api/passenger', { cookie: fresh.cookie })).data.me, null);
  } finally { await db.end(); }
});

test('აუდიტი 2: გაჭედილი რიგი, ანგარიშის ლიმიტი და საფასური, დაბლოკვა, უცხო ფილტრი', { skip }, async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const sql = (text, params) => db.query(text, params).then((r) => r.rows);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
    const manage = (body) => call('/api/admin/manage', { body, cookie: admin });
    await sql(`UPDATE orders SET status='cancelled' WHERE status IN ('scheduled','searching','assigned','arrived','ongoing')`);
    await sql('UPDATE drivers SET online=false');
    await manage({ action: 'settings', cancel_fee: '200', cancel_free_min: '0', max_active_orders: '2', auto_assign: '0', debt_limit: '0', wait_per_min: '0' });

    for (const state of ['constructor', '__proto__', 'toString'])
      assert.equal((await call(`/api/admin/orders?state=${state}`, { cookie: admin })).status, 200, state);

    // ერთი ანგარიში სხვადასხვა ნომრით: აქტიური შეკვეთების ლიმიტი ანგარიშზეც მოქმედებს.
    const me = await account({ phone: '555920001' });
    const make = (phone, extra) => call('/api/orders', { body: { from, to, tariff: 'eco', name: 'ნანა', phone, ...extra }, cookie: me });
    const first = await make('555920002');
    assert.equal(first.status, 200);
    const second = await make('555920003');
    assert.equal(second.status, 200);
    assert.equal((await make('555920004')).status, 409, 'მესამე მანქანა ანგარიშიდან');
    await call(`/api/orders/${second.data.token}/cancel`, { body: {} });

    // საფასური შემკვეთს ერიცხება და არა ჩაწერილ ნომერს.
    const reg = { name: 'მძღოლი', phone: '555920100', password: 'long-password', plate: 'dd-1', class: 'eco', ...CAR };
    await call('/api/driver/register', { body: reg });
    const cookie = (await call('/api/driver/login', { body: reg })).cookie;
    const [{ id: driver }] = await sql(`SELECT id FROM drivers WHERE phone='+995555920100'`);
    await call(`/api/admin/drivers/${driver}`, { body: { status: 'approved' }, cookie: admin });
    await call('/api/driver/location', { body: { online: true, lat: from.lat, lon: from.lon }, cookie });
    await sleep(1100);
    const offer = (await call('/api/driver/state', { cookie })).data.available[0];
    assert.equal((await call(`/api/driver/orders/${offer.id}`, { body: { action: 'accept' }, cookie })).status, 200);
    await sql(`UPDATE orders SET accepted_at = now() - interval '1 minute' WHERE id=$1`, [offer.id]);
    await call(`/api/orders/${first.data.token}/cancel`, { body: {} });
    const fees = await sql('SELECT phone FROM fees WHERE from_order=$1', [offer.id]);
    assert.deepEqual(fees, [{ phone: '+995555920001' }], 'საფასური ანგარიშის ნომერზე');
    // იმავე ანგარიშის შემდეგი შეკვეთა (სხვა ნომრითაც) ითხოვს ვალის დადასტურებას.
    const owing = await make('555920005');
    assert.deepEqual([owing.status, owing.data.debt], [409, 200]);

    // „შემდეგად“ ჩარჩენილი შეკვეთა, როცა მიმდინარე აღარ არის, თვითონ ხდება მიმდინარე.
    const next = await make('555920006', { acceptDebt: 200 });
    await sql(`UPDATE orders SET status='assigned', driver_id=$2, queued=true, offered_to=NULL WHERE token=$1`, [next.data.token, driver]);
    await sleep(1100);
    await call('/api/driver/state', { cookie });
    assert.deepEqual(await sql('SELECT queued FROM orders WHERE token=$1', [next.data.token]), [{ queued: false }]);

    // დაბლოკვისას შეკვეთა სუფთად ბრუნდება ძებნაში.
    await call(`/api/admin/drivers/${driver}`, { body: { status: 'blocked' }, cookie: admin });
    assert.deepEqual(await sql('SELECT status, driver_id, accepted_at, arrived_at FROM orders WHERE token=$1', [next.data.token]),
      [{ status: 'searching', driver_id: null, accepted_at: null, arrived_at: null }]);
    await manage({ action: 'settings', cancel_fee: '0' });
  } finally {
    await db.end();
  }
});

test('შენახული მისამართები, შეკვეთის ნიშნები და ისტორია ფასით', { skip }, async () => {
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  await call('/api/admin/manage', { body: { action: 'settings', max_active_orders: '5', cancel_fee: '0' }, cookie: admin });
  const me = await account({ phone: '555930001' });
  const places = async () => (await call('/api/passenger?places=1', { cookie: me })).data.places;
  assert.deepEqual(await places(), { home: null, work: null, recent: [] });
  const save = (body, cookie = me) => call('/api/passenger', { body: { action: 'place', ...body }, cookie, guest: true });
  assert.equal((await save({ key: 'home', point: from }, null)).status, 401);
  assert.equal((await save({ key: '__proto__', point: from })).status, 400);
  assert.equal((await save({ key: 'home', point: { lat: 1, lon: 1, label: 'შორს' } })).status, 400);
  assert.equal((await save({ key: 'home', point: { ...from, label: 'ჩემი სახლი' } })).status, 200);
  await save({ key: 'work', point: { ...to, label: 'ოფისი' } });
  assert.deepEqual([(await places()).home.label, (await places()).work.label], ['ჩემი სახლი', 'ოფისი']);
  await save({ key: 'work', point: null });
  assert.equal((await places()).work, null);

  const order = await call('/api/orders', { body: { from, to, tariff: 'eco', name: 'ნინო', phone: '555930001', extras: ['pet', 'child', 'rocket', 'pet'] }, cookie: me });
  assert.equal(order.status, 200);
  assert.deepEqual((await call(`/api/orders/${order.data.token}`)).data.extras, ['pet', 'child']);
  assert.equal((await places()).recent[0].label, to.label);
  const [row] = (await call('/api/passenger?history=1', { cookie: me })).data.orders;
  assert.ok(row.status && row.price > 0);
  assert.equal(row.token, order.data.token);
  await call(`/api/orders/${order.data.token}/cancel`, { body: {} });
});

test('დაცვა: სათაურები, ყალბი X-Forwarded-For, ლიმიტი დატბორვისას', { skip }, async () => {
  const csp = (await fetch(BASE + '/')).headers.get('content-security-policy');
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.ok(!csp.includes('unsafe-eval'));

  // კლიენტის მიწერილი მისამართი პაროლის ლიმიტს ვერ ანულებს.
  let last;
  for (let i = 0; i < 9; i++) last = await call('/api/admin/login', { body: { password: 'x' }, headers: { 'x-forwarded-for': `9.9.9.${i}, 198.51.100.7` } });
  assert.equal(last.status, 429);

  const { rateLimit } = await import('../src/lib/http.js');
  const guess = () => rateLimit('t:auth', 2, 60_000);
  guess(); guess();
  for (let i = 0; i < 120_000; i++) rateLimit(`t:flood:${i}`, 5, 60_000);
  assert.throws(guess, 'დატბორვა მთვლელს არ ანულებს');
});

test('ადმინის კოდი ტელეფონის აპიდან და შესვლების ჟურნალი', { skip }, async () => {
  const { totp, currentStep } = await import('../src/lib/totp.js');
  assert.equal(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1), '287082', 'RFC 6238');
  const login = (body) => call('/api/admin/login', { body });
  const admin = (await login({ password: ADMIN })).cookie;
  const security = (body, cookie = admin) => call('/api/admin/security', { body, cookie });
  const logins = async () => (await call('/api/admin/alerts', { cookie: admin })).data.items.filter((i) => i.type === 'login');

  assert.equal((await call('/api/admin/security')).status, 401);
  assert.equal((await security({ action: 'start', password: 'x' })).status, 400);
  const { secret, url } = (await security({ action: 'start', password: ADMIN })).data;
  assert.match(url, /^otpauth:\/\/totp\//);
  assert.equal((await security({ action: 'confirm', code: 'abc' })).status, 400);
  const other = (await login({ password: ADMIN })).cookie; // დადასტურებამდე კოდი არ სჭირდება

  const step = currentStep();
  assert.equal((await security({ action: 'confirm', code: totp(secret, step - 1) })).status, 200);
  assert.equal((await call('/api/admin/security', { cookie: other })).status, 401, 'სხვა შესვლები გაუქმდა');

  const ask = await login({ password: ADMIN });
  assert.deepEqual([ask.status, ask.data.needCode, ask.cookie], [401, true, undefined]);
  assert.equal((await login({ password: 'არასწორი პაროლი', code: totp(secret, step) })).data.needCode, undefined);
  assert.equal((await login({ password: ADMIN, code: 'abc' })).status, 401);
  assert.equal((await login({ password: ADMIN, code: totp(secret, step) })).status, 200);
  assert.equal((await login({ password: ADMIN, code: totp(secret, step) })).status, 401, 'კოდი ერთხელ მუშაობს');

  const titles = (await logins()).map((i) => i.title);
  assert.ok(titles.includes('ადმინში ახალი შესვლა'));
  assert.ok(titles.includes('სწორი პაროლი, არასწორი კოდი'));
  const journal = (await call('/api/admin/security', { cookie: admin })).data;
  assert.equal(journal.totp, true);
  assert.ok(journal.logins.some((l) => !l.ok && l.note === 'კოდი'));
  assert.ok(journal.logins.every((l) => l.ip && l.device && !('session' in l)));

  assert.equal((await security({ action: 'off', code: '12' })).status, 400);
  assert.equal((await security({ action: 'off', code: totp(secret, step + 1) })).status, 200);
  assert.equal((await login({ password: ADMIN })).status, 200);
});

test('კატეგორია მოდელის, წლისა და ფერის მიხედვით', () => {
  const rules = classRules();
  const car = { model: 'Toyota Camry', color: 'შავი', year: 2018, seats: 4, ac: true };
  const of = (extra) => classify({ ...car, ...extra }, rules);
  assert.equal(of({}), 'comfort');
  assert.equal(of({ year: 2008 }), 'eco');
  assert.equal(of({ ac: false }), 'eco');
  assert.equal(of({ model: 'Toyota Prius' }), 'eco');
  assert.equal(of({ model: 'უცნობი მარკა' }), 'eco');
  assert.equal(of({ model: carTitle(OTHER_BRAND, OTHER) }), 'eco');
  assert.equal(of({ model: carTitle('Toyota', OTHER) }), 'eco');
  assert.equal(of({ model: 'mercedes e200' }), 'business');
  assert.equal(of({ model: 'Mercedes-Benz E-Class', color: 'თეთრი' }), 'comfort');
  assert.equal(of({ model: 'BMW 528i' }), 'business');
  assert.equal(of({ model: 'Mercedes-Benz Vito', seats: 8 }), 'van');
});

test('კატალოგი: ყველა მარკა და მოდელი თავის ჩანაწერს პოულობს', () => {
  const rules = classRules();
  assert.equal(Object.keys(catalog()).length > 100, true);
  for (const [brand, models] of Object.entries(catalog())) {
    assert.equal(new Set(models.map(([m]) => m.toLowerCase())).size, models.length, brand);
    for (const [model] of models) {
      const found = findCar(carTitle(brand, model), rules.brands);
      assert.deepEqual([found?.brand, found?.model], [brand, model], `${brand} ${model}`);
    }
  }
  assert.equal(listed(rules, 'Toyota', 'Camry'), 'Toyota Camry');
  assert.equal(listed(rules, 'Toyota', OTHER), 'Toyota');
  assert.equal(listed(rules, OTHER_BRAND, OTHER), 'სხვა მარკა');
  for (const [brand, model] of [['Toyota', 'Nope'], ['Nope', OTHER], ['__proto__', OTHER], [undefined, undefined]]) assert.equal(listed(rules, brand, model), null);
  assert.deepEqual(accepts({ class: 'business' }), ['eco', 'comfort', 'business']);
  assert.deepEqual(accepts({ class: 'business', tariffs_off: ['eco'] }), ['comfort', 'business']);
  assert.deepEqual(accepts({ class: 'eco', tariffs_off: ['eco'] }), ['eco']);
  assert.deepEqual(accepts({ class: 'comfort', tariffs_off: [] }), ['eco', 'comfort']);
});

test('მანქანის მოთხოვნა: ავტომატური კატეგორია, უარი, ხელით მინიჭება და სიის შეცვლა', { skip }, async () => {
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  const manage = (body, cookie = admin) => call('/api/admin/manage', { body, cookie });
  const overview = async () => (await call('/api/admin/overview?t=drivers&f=pending', { cookie: admin })).data;
  const reg = { name: 'კლასი', phone: '555930001', password: 'long-password', plate: 'kk-930-kk', ...CAR, brand: 'Toyota', model: 'Camry' };
  assert.equal((await call('/api/driver/register', { body: { ...reg, seats: 2 } })).status, 400, 'ადგილები არ ყოფნის');
  assert.equal((await call('/api/driver/register', { body: { ...reg, brand: undefined, car: 'Toyota Camry' } })).status, 400, 'მანქანა მხოლოდ სიიდან');
  assert.equal((await call('/api/driver/register', { body: { ...reg, model: 'Camry 2' } })).status, 400, 'უცნობი მოდელი');
  assert.equal((await call('/api/driver/register', { body: reg })).status, 200);
  const driver = (await call('/api/driver/login', { body: reg })).cookie;
  const state = async () => (await call('/api/driver/state', { cookie: driver })).data;
  let me = (await overview()).drivers.find((d) => d.phone === '+995555930001');
  assert.deepEqual([me.wants, me.class, me.car, me.status], ['comfort', 'comfort', 'Toyota Camry, შავი', 'pending']);
  const alerts = (await call('/api/admin/alerts', { cookie: admin })).data.items;
  assert.equal(alerts.some((x) => x.type === 'driver' && x.id === me.id && x.title.includes('კომფორტი')), true);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(200)]).toString('base64');
  assert.equal((await call('/api/driver/docs', { body: { kind: 'salon', data: jpeg }, cookie: driver })).status, 200);
  assert.equal((await call('/api/driver/rules')).data.brands.Toyota.length > 50, true);

  // უარი მიზეზით: მძღოლი ხედავს და რიგიდან ქრება, სანამ თავიდან არ გაგზავნის.
  const sheet = async (cookie = admin) => (await call(`/api/admin/drivers/${me.id}`, { cookie })).data;
  let { request } = await sheet();
  assert.equal((await manage({ action: 'class.decide', request: request.id, approve: false, reason: '' })).status, 400);
  assert.equal((await manage({ action: 'class.decide', request: request.id, approve: false, reason: 'ფოტო ბუნდოვანია' })).status, 200);
  assert.deepEqual([(await state()).request.status, (await state()).request.reason], ['rejected', 'ფოტო ბუნდოვანია']);
  assert.equal((await overview()).drivers.some((d) => d.id === me.id), false);
  assert.equal((await call('/api/driver/class', { body: { ...reg, brand: 'Mercedes-Benz', model: 'E-Class' }, cookie: driver })).status, 200);

  // ავტომატურად დადასტურება.
  ({ request } = await sheet());
  assert.equal(request.class, 'business');
  assert.equal((await manage({ action: 'class.decide', request: request.id, approve: true, class: 'auto' })).status, 200);
  assert.equal((await manage({ action: 'class.decide', request: request.id, approve: true })).status, 409);
  let now = await state();
  assert.deepEqual([now.me.status, now.me.class, now.request.status, now.request.granted], ['approved', 'business', 'approved', 'business']);
  assert.equal((await sheet()).driver.manual, false);

  // აქტიური მძღოლი ახალ მანქანას ითხოვს: დადასტურებამდე ძველი რჩება.
  const van = { ...reg, brand: 'Mercedes-Benz', model: 'Vito', plate: 'vv-930-vv', color: 'თეთრი', seats: 8 };
  assert.equal((await call('/api/driver/class', { body: van, cookie: driver })).status, 200);
  now = await state();
  assert.deepEqual([now.me.class, now.request.class, now.request.status], ['business', 'van', 'pending']);
  me = (await overview()).drivers.find((d) => d.phone === '+995555930001');
  assert.equal(me.wants, 'van');
  assert.equal((await manage({ action: 'staff.save', name: 'კლასის-დისპეტჩერი', password: 'long-password' })).status, 200);
  const staff = (await call('/api/admin/login', { body: { name: 'კლასის-დისპეტჩერი', password: 'long-password' } })).cookie;
  ({ request } = await sheet());
  assert.equal((await manage({ action: 'class.decide', request: request.id, approve: true }, staff)).status, 403);
  assert.equal((await manage({ action: 'cars.set', brand: 'Toyota', rows: [] }, staff)).status, 403);
  assert.equal((await sheet(staff)).request, null);
  assert.equal((await manage({ action: 'class.decide', request: request.id, approve: true })).status, 200);
  now = await state();
  assert.deepEqual([now.me.class, now.me.car, now.me.plate, now.me.seats], ['van', 'Mercedes-Benz Vito, თეთრი', 'VV-930-VV', 8]);

  // ადმინი მონაცემებს ასწორებს: კატეგორია თვითონ გადაითვლება.
  const edit = { action: 'driver.save', id: me.id, name: reg.name, phone: reg.phone, brand: 'Toyota', model: 'Camry', plate: reg.plate, color: 'შავი', year: '2018', seats: '4', ac: 'on', car_data: true };
  assert.equal((await manage(edit)).status, 200);
  assert.deepEqual([(await state()).me.class, (await state()).me.car], ['comfort', 'Toyota Camry, შავი']);

  // ხელით მინიჭებული აღარ იცვლება, „auto“ წესს უბრუნებს.
  assert.equal((await manage({ action: 'driver.class', id: me.id, class: 'business' })).status, 200);
  assert.equal((await manage(edit)).status, 200);
  assert.equal((await state()).me.class, 'business');
  assert.equal((await manage({ action: 'driver.class', id: me.id, class: 'auto' })).status, 200);
  assert.equal((await state()).me.class, 'comfort');

  // წლების შეცვლა ყველა მძღოლს გადაანაწილებს.
  const set = (rows, brand = 'Toyota') => manage({ action: 'cars.set', brand, rows });
  assert.equal((await set([['Camry', '15', '']])).status, 400);
  assert.equal((await set([['კამრი', '2015', '']])).status, 400, 'მოდელი ლათინურად');
  assert.equal((await set([['Camry', '2019', '']], 'Nope')).status, 400);
  const saved = await set([['Camry', '2019', '']]);
  assert.deepEqual([saved.status, saved.data.changed >= 1, (await state()).me.class], [200, true, 'eco']);
  assert.equal((await set([['camry', '2010', ''], ['Testmodel', '2015', '']])).status, 200);
  assert.equal((await state()).me.class, 'comfort');
  const { brands } = (await call('/api/driver/rules')).data;
  assert.deepEqual(brands.Toyota.filter(([m]) => m === 'Camry' || m === 'Testmodel'), [['Camry', 2010, 0], ['Testmodel', 2015, 0]]);

  // რედაქტირებისას სიიდან არაფრის არჩევა ძველ სახელს ტოვებს.
  assert.equal((await manage({ ...edit, brand: '', model: '', car: 'Toyota Camry' })).status, 200);
  assert.equal((await state()).me.car, 'Toyota Camry, შავი');
  assert.equal((await manage({ ...edit, model: '' })).status, 400);
  const added = await manage({ action: 'driver.add', name: 'სიით', phone: '555930002', brand: 'Mercedes-Benz', model: 'E-Class', plate: 'ss-1', class: 'auto', color: 'შავი', year: '2019', seats: '4', ac: 'on', car_data: true });
  assert.equal(added.status, 200);
  const card = (await call(`/api/admin/drivers/${added.data.id}`, { cookie: admin })).data.driver;
  assert.deepEqual([card.car, card.class, card.off], ['Mercedes-Benz E-Class, შავი', 'business', []]);
});

test('კატეგორიის ჩართვა-გამორთვა: გამორთულის შეკვეთა მძღოლს არ მიუვა', { skip }, async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  const reg = { name: 'ჩამრთველი', phone: '555940001', password: 'long-password', plate: 'tt-940-tt', ...CAR, brand: 'Toyota', model: 'Camry' };
  assert.equal((await call('/api/driver/register', { body: reg })).status, 200);
  const cookie = (await call('/api/driver/login', { body: reg })).cookie;
  const { rows: [{ id }] } = await db.query('SELECT id FROM drivers WHERE phone=$1', ['+995555940001']);
  assert.equal((await call(`/api/admin/drivers/${id}`, { body: { status: 'approved' }, cookie: admin })).status, 200);
  await db.query('UPDATE drivers SET online=false WHERE id<>$1', [id]);
  await db.query(`UPDATE orders SET status='cancelled', offered_to=NULL WHERE status='searching'`);
  const state = async () => (await call('/api/driver/state', { cookie })).data;
  const off = (list) => call('/api/driver/tariffs', { body: { off: list }, cookie });
  assert.equal((await off(['eco', 'comfort'])).status, 400, 'ერთი მაინც ჩართული უნდა იყოს');
  assert.equal((await off('eco')).status, 400);
  assert.equal((await call('/api/driver/tariffs', { body: { off: [] } })).status, 401);
  assert.equal((await off(['eco', 'van'])).status, 200);
  assert.deepEqual((await state()).me.off, ['eco'], 'სხვისი კატეგორია არ ინახება');
  assert.equal((await call('/api/driver/location', { body: { online: true, lat: from.lat, lon: from.lon }, cookie })).status, 200);
  assert.equal((await order('555940002')).status, 200);
  assert.deepEqual((await state()).available, []);
  assert.equal((await order('555940003', { tariff: 'comfort' })).status, 200);
  assert.deepEqual((await state()).available.map((o) => o.tariff), ['comfort']);
  // შეთავაზების დროს გამორთვა: ის მოიხსნება და ჩართულის შეკვეთა მოვა.
  assert.equal((await off(['comfort'])).status, 200);
  assert.deepEqual((await state()).available.map((o) => o.tariff), ['eco']);
  await db.query(`UPDATE orders SET status='cancelled', offered_to=NULL WHERE status='searching'`);
  await db.query(`UPDATE drivers SET online=false, tariffs_off='{}' WHERE id=$1`, [id]);
  await db.end();
});

test('„სხვა“ მოდელი: ზუსტ სახელს ადმინი წერს და კატეგორიაც მისით დგინდება', { skip }, async () => {
  const admin = (await call('/api/admin/login', { body: { password: ADMIN } })).cookie;
  const manage = (body) => call('/api/admin/manage', { body, cookie: admin });
  const register = async (phone, brand) => {
    const reg = { name: 'სხვა', phone, password: 'long-password', plate: 'oo-950-oo', ...CAR, brand, model: OTHER };
    assert.equal((await call('/api/driver/register', { body: reg })).status, 200);
    return (await call(`/api/admin/overview?t=drivers&q=${phone}`, { cookie: admin })).data.drivers[0].id;
  };
  const card = async (id) => (await call(`/api/admin/drivers/${id}`, { cookie: admin })).data;

  const id = await register('555950001', 'Toyota');
  let { driver, request } = await card(id);
  assert.deepEqual([driver.car, driver.unnamed, request.car, request.unnamed, request.class], ['Toyota, შავი', true, 'Toyota', true, 'eco']);
  assert.equal((await manage({ action: 'class.decide', request: request.id, approve: true, car: 'x'.repeat(41) })).status, 400);
  assert.equal((await manage({ action: 'class.decide', request: request.id, approve: true, class: 'auto', car: 'Toyota Camry' })).status, 200);
  ({ driver } = await card(id));
  assert.deepEqual([driver.car, driver.class, driver.manual, driver.unnamed], ['Toyota Camry, შავი', 'comfort', false, false]);

  const other = await register('555950002', OTHER_BRAND);
  ({ driver, request } = await card(other));
  assert.deepEqual([driver.car, driver.unnamed, request.unnamed], ['სხვა მარკა, შავი', true, true]);
  assert.equal((await manage({ action: 'class.decide', request: request.id, approve: true, car: '' })).status, 200);
  const edit = { action: 'driver.save', id: other, name: 'სხვა', phone: '555950002', car: 'სხვა მარკა', plate: 'oo-950-oo', color: 'შავი', year: '2018', seats: '4', ac: 'on', car_data: true };
  assert.equal((await manage({ ...edit, brand: OTHER_BRAND, model: OTHER, custom: 'Aiqar eQ7' })).status, 200);
  ({ driver } = await card(other));
  assert.deepEqual([driver.car, driver.class, driver.unnamed], ['Aiqar eQ7, შავი', 'eco', false]);

  const added = await manage({ action: 'driver.add', name: 'სახელით', phone: '555950003', brand: 'BMW', model: OTHER, custom: 'BMW 320 GT', plate: 'bm-1', class: 'auto', color: 'თეთრი', year: '2018', seats: '4', ac: 'on', car_data: true });
  assert.equal(added.status, 200);
  ({ driver } = await card(added.data.id));
  assert.deepEqual([driver.car, driver.class], ['BMW 320 GT, თეთრი', 'comfort']);
});

test('ცარიელი ტარიფი იმალება და მძღოლთან ერთად ბრუნდება', { skip }, async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const sql = (text, params) => db.query(text, params).then((r) => r.rows);
  const was = await sql('SELECT id,class FROM drivers');
  const [{ id }] = await sql(`SELECT id FROM drivers WHERE status='approved' LIMIT 1`);
  const shown = async () => (await call('/api/config')).data.tariffs.map((t) => t.id).sort();
  const priced = async () => (await call('/api/quote', { body: { from: { lat: 42.0, lon: 43.0 }, to: { lat: 42.02, lon: 43.0 } } })).data.tariffs.map((t) => t.id).sort();
  await sql(`UPDATE drivers SET class='eco'`);
  assert.deepEqual([await shown(), await priced()], [['eco'], ['eco']]);
  await sql(`UPDATE drivers SET class='business' WHERE id=$1`, [id]);
  assert.deepEqual(await shown(), ['business', 'comfort', 'eco']);
  await sql(`UPDATE drivers SET class='van' WHERE id=$1`, [id]);
  assert.deepEqual(await priced(), ['eco', 'van']);
  for (const d of was) await sql('UPDATE drivers SET class=$2 WHERE id=$1', [d.id, d.class]);
  await db.end();
});
