import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { q } from './db.js';
import { fail } from './http.js';

const scryptAsync = promisify(scrypt);
const sha = (s) => createHash('sha256').update(s).digest('hex');
// ადმინის სესია პაროლზეა მიბმული: პაროლის შეცვლა ყველა ძველ შესვლას აუქმებს.
const sessionHash = (role, token) => sha(role === 'admin' ? `${token}:${process.env.ADMIN_PASSWORD}` : token);
export const randomToken = () => randomBytes(24).toString('base64url');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scryptAsync(password, salt, 64)).toString('hex')}`;
}
export async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const got = await scryptAsync(password, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(got, Buffer.from(hash, 'hex'));
}
export const safeEqual = (a, b) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));

const secure = () => (process.env.COOKIE_SECURE === 'false' ? '' : '; Secure');
const cookie = (role, value, maxAge) =>
  `dt_${role}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure()}`;
const readCookie = (req, role) =>
  req.headers.get('cookie')?.match(new RegExp(`(?:^|; )dt_${role}=([^;]+)`))?.[1];

// დისპეტჩერი ადმინის გვერდზე შედის, ამიტომ იგივე ქუქი აქვს.
const jar = (role) => (role === 'dispatcher' ? 'admin' : role);
export async function startSession(role, driverId = null, staffId = null, passengerUid = null, seen) {
  const token = randomToken();
  // მგზავრს აპში ხელახლა შესვლა არ უნდა დასჭირდეს.
  const days = passengerUid ? 365 : 30;
  await q('DELETE FROM sessions WHERE expires_at < now()');
  await q(`INSERT INTO sessions (token_hash,role,driver_id,staff_id,passenger_uid,expires_at) VALUES ($1,$2,$3,$4,$5, now() + make_interval(days => $6))`,
    [sessionHash(role, token), role, driverId, staffId, passengerUid, days]);
  await seen?.(sessionHash(role, token));
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie(jar(role), token, days * 86400) } });
}
export async function endSession(req, role) {
  const token = readCookie(req, role);
  if (token) await q('DELETE FROM sessions WHERE token_hash IN ($1,$2)', [sessionHash(role, token), sha(token)]);
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie(role, '', 0) } });
}

// შესული მგზავრი ან null.
export async function currentPassenger(req) {
  const token = readCookie(req, 'passenger');
  const [p] = token ? await q(
    `SELECT p.uid, p.name, p.phone FROM sessions s JOIN passengers p ON p.uid=s.passenger_uid
     WHERE s.token_hash=$1 AND s.role='passenger' AND s.expires_at > now()`, [sha(token)]) : [];
  return p ?? null;
}

export async function requireDriver(req) {
  const token = readCookie(req, 'driver');
  const [d] = token ? await q(
    `SELECT d.* FROM sessions s JOIN drivers d ON d.id=s.driver_id
     WHERE s.token_hash=$1 AND s.role='driver' AND s.expires_at > now()`, [sha(token)]) : [];
  if (!d) fail(401, 'შედი სისტემაში');
  return d;
}
export async function endOtherSessions(req, driverId) {
  await q('DELETE FROM sessions WHERE driver_id=$1 AND token_hash<>$2', [driverId, sha(readCookie(req, 'driver') ?? '')]);
}
// დაბლოკილ მძღოლს მხოლოდ უკვე დაწყებული მგზავრობის დასრულება შეუძლია (მგზავრი მანქანაშია).
export async function canWork(d) {
  if (d.status === 'approved') return true;
  return d.status === 'blocked' && (await q(`SELECT 1 FROM orders WHERE driver_id=$1 AND status='ongoing'`, [d.id])).length > 0;
}
// ადმინი ან დისპეტჩერი.
export async function requireStaff(req) {
  const token = readCookie(req, 'admin');
  const [s] = token ? await q(
    `SELECT s.role, s.token_hash, t.name FROM sessions s LEFT JOIN staff t ON t.id=s.staff_id WHERE s.expires_at > now()
      AND ((s.role='admin' AND s.token_hash=$1) OR (s.role='dispatcher' AND s.token_hash=$2 AND t.id IS NOT NULL))`,
    [sessionHash('admin', token), sha(token)]) : [];
  if (!s) fail(401, 'შედი სისტემაში');
  return s;
}
export async function requireAdmin(req) {
  const staff = await requireStaff(req);
  if (staff.role !== 'admin') fail(403, 'ეს მოქმედება მხოლოდ ადმინისტრატორს შეუძლია');
  return staff;
}
