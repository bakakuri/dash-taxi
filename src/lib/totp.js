// ერთჯერადი 6-ციფრიანი კოდი (RFC 6238): მუშაობს Google Authenticator-სა და მსგავს აპებთან, ინტერნეტის გარეშე.
import { createHmac, randomBytes } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const newSecret = () => [...randomBytes(32)].map((b) => ALPHABET[b & 31]).join('');

function decode(secret) {
  let value = 0, bits = 0;
  const out = [];
  for (const c of secret) {
    value = (value << 5) | ALPHABET.indexOf(c);
    if ((bits += 5) >= 8) out.push((value >> (bits -= 8)) & 255);
  }
  return Buffer.from(out);
}
export function totp(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', decode(secret)).update(counter).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
export const currentStep = () => Math.floor(Date.now() / 30_000);

// შესაბამისი ბიჯი ან null. ±30 წამი საათის სხვაობისთვის; უკვე გამოყენებული კოდი აღარ გადის.
export function verifyTotp(secret, code, after = 0) {
  const given = String(code ?? '').replace(/\s/g, '');
  const now = currentStep();
  return [now - 1, now, now + 1].find((step) => step > after && totp(secret, step) === given) ?? null;
}
