// ადმინის შესვლის დაცვა: კოდი ტელეფონის აპიდან და შესვლების ჟურნალი.
import { q } from './db.js';
import { clientIp } from './http.js';
import { verifyTotp } from './totp.js';

const read = async (key) => (await q('SELECT value FROM secrets WHERE key=$1', [key]))[0]?.value ?? null;
export const hasTotp = async () => (await read('admin_totp')) !== null;
export const saveSecret = (secret) => q(`INSERT INTO secrets VALUES ('admin_totp_new',$1)
  ON CONFLICT (key) DO UPDATE SET value=$1`, [JSON.stringify({ secret, last: 0 })]);

// სწორი კოდი ერთხელ მუშაობს: გამოყენებული ბიჯი ინახება.
export async function useCode(key, code) {
  const old = await read(key);
  if (old === null) return false;
  const { secret, last } = JSON.parse(old);
  const step = verifyTotp(secret, code, last);
  if (step === null) return false;
  const rows = await q('UPDATE secrets SET value=$3 WHERE key=$1 AND value=$2 RETURNING key', [key, old, JSON.stringify({ secret, last: step })]);
  return rows.length > 0;
}

function device(ua) {
  const os = [['Android', /Android/], ['iPhone', /iPhone|iPad/], ['Windows', /Windows/], ['Mac', /Mac OS/], ['Linux', /Linux/]]
    .find(([, re]) => re.test(ua))?.[0] ?? 'უცნობი მოწყობილობა';
  const app = [['ადმინის აპი', /DashAdmin\//], ['Edge', /Edg\//], ['Opera', /OPR\//], ['Firefox', /Firefox\//], ['Chrome', /Chrome\//], ['Safari', /Safari\//]]
    .find(([, re]) => re.test(ua))?.[0];
  return app ? `${os} · ${app}` : os;
}

export async function logLogin(req, { ok, name = '', note = '', session = null }) {
  await q('INSERT INTO admin_logins (ok,name,note,ip,device,session) VALUES ($1,$2,$3,$4,$5,$6)',
    [ok, name, note, clientIp(req).slice(0, 60), device(req.headers.get('user-agent') ?? ''), session]);
  // ცალ-ცალკე ინახება ბოლო 200 წარმატებული და 200 წარუმატებელი.
  await q('DELETE FROM admin_logins WHERE ok=$1 AND id <= (SELECT id FROM admin_logins WHERE ok=$1 ORDER BY id DESC OFFSET 200 LIMIT 1)', [ok]);
}
