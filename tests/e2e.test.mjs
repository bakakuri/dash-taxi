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
