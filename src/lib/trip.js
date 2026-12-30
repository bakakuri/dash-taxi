import { q } from './db.js';
import { directions, straightKm } from './geo.js';
import { price } from './pricing.js';
import { point } from './validate.js';
import { fail } from './http.js';

export async function quote(body) {
  const from = point(body.from, 'საიდან'), to = point(body.to, 'სად');
  const km = straightKm(from, to);
  if (km < 0.1) fail(400, 'მისამართები ერთმანეთს ემთხვევა');
  if (km > 450) fail(400, 'მანძილი ძალიან დიდია');
  const r = await directions(from, to);
  const tariffs = await q('SELECT * FROM tariffs WHERE active ORDER BY sort');
  return { ...r, from, to, tariffs: tariffs.map((t) => ({ id: t.id, name: t.name, price: price(t, r.distanceM, r.durationS) })) };
}
