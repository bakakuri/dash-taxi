import { q } from './db.js';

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

// რუკაზე დაჭერილი წერტილის მისამართი: უახლოესი სახლი ან ობიექტი ~100 მ-ში.
export async function addressAt({ lat, lon }) {
  const [r] = await q(`SELECT name,city FROM addresses WHERE lat BETWEEN $1::float8 - 0.001 AND $1 + 0.001
      AND lon BETWEEN $2::float8 - 0.0013 AND $2 + 0.0013 AND kind <> 'place'
    ORDER BY (kind <> 'house'), power(lat - $1, 2) + power((lon - $2) * 0.75, 2) LIMIT 1`, [lat, lon]);
  return r ? label(r) : '';
}
