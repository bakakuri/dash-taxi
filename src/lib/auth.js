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

export async function startSession(role, driverId = null) {
  const token = randomToken();
  await q('DELETE FROM sessions WHERE expires_at < now()');
  await q(`INSERT INTO sessions VALUES ($1,$2,$3, now() + interval '30 days')`, [sessionHash(role, token), role, driverId]);
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie(role, token, 30 * 86400) } });
}
export async function endSession(req, role) {
  const token = readCookie(req, role);
  if (token) await q('DELETE FROM sessions WHERE token_hash=$1', [sessionHash(role, token)]);
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie(role, '', 0) } });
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
export async function requireAdmin(req) {
  const token = readCookie(req, 'admin');
  const [s] = token ? await q(
    `SELECT 1 FROM sessions WHERE token_hash=$1 AND role='admin' AND expires_at > now()`, [sessionHash('admin', token)]) : [];
  if (!s) fail(401, 'შედი სისტემაში');
}
