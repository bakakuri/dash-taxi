// ბრაუზერის შეტყობინებები (Web Push): გამოწერა და გაგზავნა.
import { generateRequestDetails, generateVAPIDKeys } from 'web-push';
import { q } from './db.js';
import { fail } from './http.js';
import { DICT } from './dict.js';
import { getSettings } from './settings.js';
import { extrasText } from './extras.js';
import { CLASS_NAMES } from './classes.js';

const SUBJECT = 'https://dashtaxi.online';
const LANGS = { ru: 0, hy: 1, az: 2, en: 3 };
// სერვერი მოთხოვნას მხოლოდ ბრაუზერების ცნობილ სერვისებზე აგზავნის, რომ გამოწერით სხვა მისამართზე ვერ გაგვიშვან.
const HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

export function checkSubscription(sub) {
  const bad = () => fail(400, 'შეტყობინებების ჩართვა ვერ მოხერხდა');
  let url;
  try { url = new URL(String(sub?.endpoint)); } catch { bad(); }
  const known = url.protocol === 'https:' && !url.port && !url.username && HOSTS.some((h) => h.test(url.hostname));
  // PUSH_TEST_ORIGIN მხოლოდ ავტომატური ტესტისთვისაა.
  if (!known && url.origin !== process.env.PUSH_TEST_ORIGIN) bad();
  const { p256dh, auth } = sub.keys ?? {};
  if (!/^[A-Za-z0-9_-]{87}=?$/.test(p256dh) || !/^[A-Za-z0-9_-]{22}(==)?$/.test(auth) || url.href.length > 1000) bad();
  return { endpoint: url.href, p256dh, auth };
}

export async function vapid() {
  if (globalThis.__dtVapid) return globalThis.__dtVapid;
  await q(`INSERT INTO secrets VALUES ('vapid',$1) ON CONFLICT (key) DO NOTHING`, [JSON.stringify(generateVAPIDKeys())]);
  const [row] = await q(`SELECT value FROM secrets WHERE key='vapid'`);
  return (globalThis.__dtVapid = JSON.parse(row.value));
}

// target: { driver } | { order } | { booking } (ბაზის id).
export async function subscribe(subscription, { driver = null, order = null, booking = null }, lang) {
  const s = checkSubscription(subscription);
  // ერთ ტელეფონზე მძღოლის შეცვლისას წინა მძღოლის შეტყობინებები აღარ მოდის.
  if (driver) await q('DELETE FROM push_subs WHERE endpoint=$1 AND driver_id <> $2', [s.endpoint, driver]);
  await q(`INSERT INTO push_subs (endpoint,p256dh,auth,driver_id,order_id,booking_id,lang) VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (endpoint, (COALESCE(driver_id,0)), (COALESCE(order_id,0)), (COALESCE(booking_id,0)))
    DO UPDATE SET p256dh=$2, auth=$3, lang=$7`, [s.endpoint, s.p256dh, s.auth, driver, order, booking, Object.hasOwn(LANGS, lang) ? lang : 'ka']);
  await q(`DELETE FROM push_subs WHERE id IN (SELECT id FROM push_subs WHERE driver_id IS NOT DISTINCT FROM $1
    AND order_id IS NOT DISTINCT FROM $2 AND booking_id IS NOT DISTINCT FROM $3 ORDER BY id DESC OFFSET 5)`, [driver, order, booking]);
}

const money = (tetri) => `${(tetri / 100).toFixed(2)} ₾`;
const when = (d) => new Date(d.getTime() + 4 * 3600_000).toISOString().slice(5, 16).replace(/(\d\d)-(\d\d)T/, '$2.$1 ');

// მოვლენა → ვის და რა. სათაური და ტექსტი ქართულია; მგზავრისთვის ითარგმნება.
async function compose(e) {
  // მძღოლის მანქანა და კატეგორია: შეკვეთა და ჯავშანი არ ახლავს.
  if (e.event.startsWith('car_')) {
    const [d] = await q('SELECT class FROM drivers WHERE id=$1', [e.driver_id]);
    if (!d) return null;
    const title = e.event === 'car_no' ? 'მანქანის მოთხოვნა არ დადასტურდა'
      : `${e.event === 'car_ok' ? 'მოთხოვნა დადასტურდა' : 'შენი კატეგორია შეიცვალა'}: ${CLASS_NAMES[d.class]}`;
    return { where: 'driver_id=$1', id: e.driver_id, title, body: '', url: '/driver', tag: 'car' };
  }
  if (e.booking_id) {
    const [b] = await q(`SELECT b.token, b.seats, b.name, r.driver_id, r.from_label, r.to_label, r.departs_at
      FROM ride_bookings b JOIN rides r ON r.id=b.ride_id WHERE b.id=$1`, [e.booking_id]);
    if (!b) return null;
    const trip = `${b.from_label} → ${b.to_label} · ${when(b.departs_at)}`;
    if (e.event === 'ride_cancelled') {
      return { where: 'booking_id=$1', id: e.booking_id, title: 'რეისი გაუქმდა', body: trip, url: `/rides/${b.token}`, tag: `ride-${e.booking_id}` };
    }
    return { where: 'driver_id=$1', id: e.driver_id, title: e.event === 'booked' ? `ახალი ჯავშანი: ${b.seats} ადგილი` : 'ჯავშანი გაუქმდა',
      body: trip, url: '/driver', tag: `booking-${e.booking_id}` };
  }
  const [o] = await q(`SELECT o.token, o.status, o.price, o.from_label, o.offered_to, o.extras, d.car, d.plate
    FROM orders o LEFT JOIN drivers d ON d.id=o.driver_id WHERE o.id=$1`, [e.order_id]);
  if (!o) return null;
  const toDriver = (title, body, extra) => ({ where: 'driver_id=$1', id: e.driver_id, title, body, url: '/driver', tag: `job-${e.order_id}`, ...extra });
  const toPassenger = (title, body = '') => ({ where: 'order_id=$1', id: e.order_id, title, body, url: `/order/${o.token}`, tag: `order-${e.order_id}` });
  const car = o.car ? `${o.car} · ${o.plate}` : '';
  switch (e.event) {
    // დაგვიანებული შეთავაზება (უკვე სხვას გადაეცა) აღარ იგზავნება.
    case 'offer': return o.status === 'searching' && o.offered_to === e.driver_id
      ? toDriver('ახალი შეკვეთა', [money(o.price), o.from_label, extrasText(o.extras)].filter(Boolean).join(' · '), { urgent: true }) : null;
    case 'job': return toDriver('შეკვეთა მოგაბეს', [o.from_label, extrasText(o.extras)].filter(Boolean).join(' · '), { urgent: true });
    case 'dropped': return toDriver('შეკვეთა გაუქმდა', o.from_label);
    case 'chat_driver': return toDriver('შეტყობინება მგზავრისგან', '', { tag: `chat-${e.order_id}` });
    case 'assigned': return toPassenger('მძღოლი გზაშია', car);
    case 'arrived': return toPassenger('მძღოლი ადგილზეა', car);
    case 'released': return toPassenger('ვეძებთ სხვა მძღოლს');
    case 'expired': return toPassenger('მძღოლი ვერ მოიძებნა');
    case 'cancelled': return toPassenger('შეკვეთა გაუქმდა');
    case 'chat_passenger': return { ...toPassenger('შეტყობინება მძღოლისგან'), tag: `chat-${e.order_id}` };
    case 'support_passenger': return { ...toPassenger('პასუხი დისპეტჩერისგან'), tag: `support-${e.order_id}` };
    case 'support_driver': return toDriver('პასუხი დისპეტჩერისგან', '', { tag: `support-${e.order_id}` });
    default: return null;
  }
}

async function send(sub, note, ttl) {
  const i = LANGS[sub.lang];
  const tr = (s) => DICT[s]?.[i] ?? s;
  const payload = JSON.stringify({ title: tr(note.title), body: note.body, url: note.url, tag: note.tag, urgent: !!note.urgent });
  const d = generateRequestDetails({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload,
    { vapidDetails: { subject: SUBJECT, ...(await vapid()) }, TTL: ttl, urgency: 'high' });
  delete d.headers['Content-Length'];
  const res = await fetch(d.endpoint, { method: d.method, headers: d.headers, body: d.body, redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (res.status === 404 || res.status === 410) await q('DELETE FROM push_subs WHERE endpoint=$1', [sub.endpoint]);
  else if (!res.ok) console.error('push:', res.status, new URL(sub.endpoint).hostname);
}

async function deliver(e, offerTtl) {
  // სერვერის შეფერხების შემდეგ ძველი ამბები აღარ იგზავნება.
  if (Date.now() - e.at > 5 * 60_000) return;
  const note = await compose(e);
  if (!note) return;
  const subs = await q(`SELECT endpoint,p256dh,auth,lang FROM push_subs WHERE ${note.where}`, [note.id]);
  await Promise.all(subs.map((s) => send(s, note, e.event === 'offer' ? offerTtl : 600).catch((err) => console.error('push:', err.message))));
}

export async function flush() {
  const events = await q('DELETE FROM push_queue WHERE id IN (SELECT id FROM push_queue ORDER BY id LIMIT 50) RETURNING *');
  if (!events.length) return;
  const offerTtl = (Number((await getSettings()).offer_seconds) || 20) + 20;
  await Promise.all(events.map((e) => deliver(e, offerTtl).catch((err) => console.error('push:', err.message))));
}
