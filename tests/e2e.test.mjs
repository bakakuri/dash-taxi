// მთლიანი გზის ტესტი ნამდვილ ბაზაზე. საჭიროა: npm run build და ცარიელი DATABASE_URL.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 3999, BASE = `http://127.0.0.1:${PORT}`, ADMIN = 'test-admin-password';
const skip = !process.env.DATABASE_URL && 'DATABASE_URL არ არის';
let server;

before(async () => {
  if (skip) return;
  server = spawn('node_modules/.bin/next', ['start', '-p', String(PORT)], {
    env: { ...process.env, ADMIN_PASSWORD: ADMIN, COOKIE_SECURE: 'false',
      // გარე სერვისები ტესტში არ გამოიყენება
      PHOTON_URL: 'http://127.0.0.1:9', OSRM_URL: 'http://127.0.0.1:9' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${BASE}/api/config`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('სერვერი არ ჩაირთო');
});
after(() => server?.kill());

let ip = 0;
async function call(path, { body, cookie, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'x-forwarded-for': `10.0.0.${++ip}`, ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}

const from = { lat: 41.697, lon: 44.799, label: 'რუსთაველის გამზირი' };
const to = { lat: 41.669, lon: 44.955, label: 'აეროპორტი' };
const order = (phone, extra = {}) => call('/api/orders', { body: { from, to, tariff: 'eco', name: 'ნინო', phone, ...extra } });

test('შეკვეთის სრული ციკლი', { skip }, async () => {
  const drivers = [];
  for (const phone of ['555100001', '555100002']) {
    const reg = { name: 'ლევანი', phone, password: 'long-password', car: 'Toyota Prius', plate: 'ta-123-xi', class: 'eco' };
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
  assert.equal((await order('555200001')).status, 409, 'ერთ ნომერზე ერთი აქტიური შეკვეთა');
  const token = made.data.token;
  let o = (await call(`/api/orders/${token}`)).data;
  assert.equal(o.price, eco, 'ფასი სერვერზე ითვლება');
  assert.equal(o.status, 'searching');

  const state = (await call('/api/driver/state', { cookie: d1 })).data;
  assert.equal(state.available.length, 1);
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

  for (const action of ['arrived', 'start', 'complete'])
    assert.equal((await call(`/api/driver/orders/${id}`, { body: { action }, cookie: winner })).status, 200, action);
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
  for (let i = 0; i < 10; i++) last = await call('/api/driver/login', { body: { phone: '555999999', password: 'x' } });
  assert.equal(last.status, 429, 'პაროლის გამოცნობა იზღუდება');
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
  const reg = { name: 'გიო', phone: '555300001', password: 'long-password', car: 'Ford', plate: 'aa-111-aa', class: 'eco' };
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
  assert.equal(state.balance, -99);
  assert.equal(state.today.week, 990);
  await manage({ action: 'driver.payment', id: me.id, amount: 500 });
  state = (await call('/api/driver/state', { cookie: driver })).data;
  assert.equal(state.balance, 401);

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
    const r = { name: 'ნიკა', phone, password: 'long-password', car: 'Ford', plate: 'bb-1', class: 'eco' };
    await call('/api/driver/register', { body: r });
    const cookie = (await call('/api/driver/login', { body: r })).cookie;
    const d = (await overview()).drivers.find((x) => x.phone === `+995${phone}`);
    await call(`/api/admin/drivers/${d.id}`, { body: { status: 'approved' }, cookie: admin });
    return { cookie, id: d.id };
  };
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
  const takes = await Promise.all(offers.map((o) => call(`/api/driver/orders/${o.id}`, { body: { action: 'accept' }, cookie: near.cookie })));
  assert.equal(takes.filter((r) => r.status === 200).length, 1);
  // ერთჯერადი კოდი პარალელურ შეკვეთებზე ერთხელ მუშაობს
  await manage({ action: 'promo.save', code: 'ONCE1', amount: 100, max_uses: 1 });
  const both = await Promise.all(['555400011', '555400012', '555400013'].map((n) => create(n, { promo: 'ONCE1' })));
  assert.equal(both.filter((r) => r.status === 200).length, 1);
  // მძღოლის უარის შემდეგ მიმოწერა იშლება
  await manage({ action: 'block.remove', phone: '+995555400003' });
  const again = await create('555400003');
  const driver2 = (await call('/api/driver/login', { body: { phone: reg.phone, password } })).cookie;
  const next = (await overview()).orders.find((o) => o.customer_phone === '+995555400003' && o.status === 'searching').id;
  await call('/api/driver/location', { body: { online: true }, cookie: driver2 });
  assert.equal((await call(`/api/driver/orders/${next}`, { body: { action: 'accept' }, cookie: driver2 })).status, 200);
  await call(`/api/orders/${again.data.token}/messages`, { body: { body: 'საიდუმლო' } });
  await call(`/api/driver/orders/${next}`, { body: { action: 'release' }, cookie: driver2 });
  assert.equal((await call(`/api/orders/${again.data.token}/messages`)).data.messages.length, 0);
});
