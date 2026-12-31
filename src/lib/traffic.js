// საკუთარი საცობები: ჩვენი მძღოლების სიჩქარეები შეკვეთისას, ~100 მ-იან უჯრებში და მიმართულებით.
import { q } from './db.js';
import { cumulative } from './nav.js';

const STEP = 40; // მარშრუტის შემოწმების ბიჯი, მეტრი
export const cellOf = (lat, lon) => Math.round(lat * 1000) * 100000 + Math.round(lon * 800);
export const dirOf = (deg) => ((Math.round(deg / 45) % 8) + 8) % 8;
const bearing = (a, b) => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;

// ჩაიწერება მხოლოდ მოძრაობისას შეკვეთაზე: თავისუფალი ან მომლოდინე მძღოლი საცობად არ ჩაითვლება.
export async function record(driverId, { lat, lon, speed, heading }) {
  const v = Number(speed), h = Number(heading);
  if (speed == null || heading == null || !(v >= 0 && v <= 180) || !Number.isFinite(h)) return;
  await q(`INSERT INTO probes (cell,dir,speed,driver_id) SELECT $2,$3,$4,$1
    WHERE EXISTS (SELECT 1 FROM orders WHERE driver_id=$1 AND status IN ('assigned','ongoing') AND NOT queued)`,
  [driverId, cellOf(lat, lon), dirOf(h), v]);
}
export const prune = () => q(`DELETE FROM probes WHERE at < now() - interval '1 hour'`);

// მარშრუტის ნელი მონაკვეთები [დან, მდე, 1=ნელი | 2=საცობი] და დაყოვნება წამებში.
export async function analyze(route, driverId) {
  const { path, steps } = route;
  const empty = { traffic: [], delayS: 0 };
  if (path.length < 2 || !steps.length) return empty;
  const sums = cumulative(path), total = sums[sums.length - 1];
  const scale = total / (steps.reduce((n, s) => n + s.distance, 0) || 1);

  const samples = [];
  let i = 0, j = 0, end = steps[0].distance * scale;
  for (let d = STEP / 2; d < total && samples.length < 1500; d += STEP) {
    while (i < path.length - 2 && sums[i + 1] < d) i++;
    while (j < steps.length - 1 && end < d) end += steps[++j].distance * scale;
    const a = path[i], b = path[i + 1], t = (d - sums[i]) / (sums[i + 1] - sums[i] || 1);
    samples.push({ d, cell: cellOf(a[1] + (b[1] - a[1]) * t, a[0] + (b[0] - a[0]) * t), dir: dirOf(bearing(a, b)),
      free: steps[j].duration ? (steps[j].distance / steps[j].duration) * 3.6 : 0 });
  }

  // ჯერ თითო მძღოლის საშუალო, მერე მძღოლებს შორის მედიანა; ერთი გაჩერებული მანქანა საცობს არ ქმნის.
  const rows = await q(`SELECT cell, dir, percentile_cont(0.5) WITHIN GROUP (ORDER BY speed)::float AS speed FROM (
      SELECT cell, dir, driver_id, avg(speed) AS speed FROM probes
      WHERE cell = ANY($1::bigint[]) AND at > now() - interval '10 minutes' AND driver_id <> $2 GROUP BY cell, dir, driver_id) x
    GROUP BY cell, dir HAVING count(*) >= 2`, [[...new Set(samples.map((s) => s.cell))], driverId]);
  if (!rows.length) return empty;
  const seen = new Map(rows.map((r) => [`${r.cell}:${r.dir}`, r.speed]));

  const traffic = [];
  let delay = 0;
  for (const s of samples) {
    const speed = [0, 1, -1].map((k) => seen.get(`${s.cell}:${(s.dir + k + 8) % 8}`)).find((v) => v !== undefined);
    if (speed === undefined || s.free < 15) continue;
    const level = speed < s.free * 0.35 ? 2 : speed < s.free * 0.65 ? 1 : 0;
    if (!level) continue;
    delay += (STEP * 3.6) / Math.max(3, speed) - (STEP * 3.6) / s.free;
    const from = Math.max(0, s.d - STEP / 2), to = Math.min(total, s.d + STEP / 2), last = traffic[traffic.length - 1];
    if (last && last[2] === level && from - last[1] < 1) last[1] = to;
    else traffic.push([from, to, level]);
  }
  return { traffic, delayS: Math.round(delay) };
}
