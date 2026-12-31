import { q } from './db.js';
import { nearest, straightKm } from './geo.js';

const label = (r) => [r.name, r.city && !r.name.includes(r.city) ? r.city : ''].filter(Boolean).join(', ');

// ყველა სიტყვა უნდა ემთხვეოდეს. რიგი: სახელის დასაწყისი, ტიპი (ქალაქი, სოფელი, მისამართი...), სიახლოვე.
export async function findAddresses(text, near, limit = 8) {
  const words = text.toLowerCase().split(/[\s,]+/).filter(Boolean).slice(0, 6);
  if (!words.length || words.join('').length < 3) return [];
  const escape = (w) => w.replace(/[\\%_]/g, '\\$&');
  const where = words.map((_, i) => `alt ILIKE $${i + 4}`).join(' AND ');
  // მთელი სიტყვით დამთხვევა წინ: „12“ არ უნდა ასწრებდეს „112“-ს.
  const whole = words.map((_, i) => `((' ' || alt || ' ') LIKE $${i + 4 + words.length})::int`).join(' + ');
  const rows = await q(`SELECT name,city,lat,lon,rank FROM addresses WHERE ${where}
    ORDER BY ${whole} DESC, (lower(name) LIKE $1) DESC, rank, power(lat - $2::float8, 2) + power((lon - $3::float8) * 0.75, 2) LIMIT ${limit}`,
  [`${escape(words[0])}%`, near.lat, near.lon, ...words.map((w) => `%${escape(w)}%`), ...words.map((w) => `% ${escape(w)} %`)]);
  return rows.map((r) => ({ label: label(r), lat: r.lat, lon: r.lon }));
}

// მოცემულ რადიუსში უახლოესი ჩანაწერი.
async function closest(p, condition, meters) {
  const dy = meters / 111000, dx = dy * 1.35;
  const [r] = await q(`SELECT name,city,alt,lat,lon FROM addresses WHERE (${condition})
      AND lat BETWEEN $1::float8 - $3::float8 AND $1::float8 + $3::float8 AND lon BETWEEN $2::float8 - $4::float8 AND $2::float8 + $4::float8
    ORDER BY power(lat - $1::float8, 2) + power((lon - $2::float8) * 0.75, 2) LIMIT 1`, [p.lat, p.lon, dy, dx]);
  return r && straightKm(p, r) * 1000 <= meters ? r : null;
}
const village = (p) => closest(p, `kind='place' AND rank<=3`, 8000);

const SIDES = ['ჩრდილოეთით', 'ჩრდილო-აღმოსავლეთით', 'აღმოსავლეთით', 'სამხრეთ-აღმოსავლეთით', 'სამხრეთით', 'სამხრეთ-დასავლეთით', 'დასავლეთით', 'ჩრდილო-დასავლეთით'];
const side = (from, to) => SIDES[(Math.round(Math.atan2((to.lon - from.lon) * 0.75, to.lat - from.lat) / (Math.PI / 4)) + 8) % 8];

// ნებისმიერი წერტილის მისამართი. სამანქანო გზაზე ყოველთვის რაღაც გამოდის:
// სახლი ან ობიექტი → ქუჩა და სოფელი → „სოფელი · შიდა გზა“ → მანძილი და მიმართულება სოფლიდან.
export async function addressAt(p) {
  const exact = (await closest(p, `source <> 'osm' OR kind='house'`, 40)) ?? (await closest(p, `kind='poi'`, 40));
  if (exact) return label(exact);
  const [town, road] = await Promise.all([village(p), nearest(p).catch(() => null)]);
  const onRoad = road && road.distance < 150;
  if (onRoad && road.name) return label({ name: road.name, city: town?.name });
  if (!town) return '';
  const km = straightKm(town, p);
  const hint = onRoad ? (await closest(p, `kind='poi'`, 150))?.name : '';
  return [town.name, onRoad && 'შიდა გზა', hint, km >= 0.8 && `${km.toFixed(1)} კმ ${side(town, p)}`].filter(Boolean).join(' · ');
}

// მძღოლის მიერ ადგილზე ჩაწერილი მისამართი; ყოველთვიური იმპორტი მას არ შლის.
export async function addAddress(name, p, driverId) {
  const town = await village(p);
  const alt = `${name} ${town?.alt ?? ''}`.toLowerCase().replace(/\s+/g, ' ').trim();
  await q(`INSERT INTO addresses (kind,name,alt,city,lat,lon,rank,source,driver_id)
    SELECT 'house', $1::text, $2, $3, $4::float8, $5::float8, 5, 'driver', $6::int
    WHERE NOT EXISTS (SELECT 1 FROM addresses WHERE source <> 'osm' AND name = $1::text
      AND abs(lat - $4::float8) < 0.0003 AND abs(lon - $5::float8) < 0.0004)`,
  [name, alt, town?.name ?? '', p.lat, p.lon, driverId]);
}
