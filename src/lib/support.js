// საჩივრის ჩათი: ადმინი თითო მხარეს (მგზავრს, მძღოლს) ცალკე ესაუბრება.
import { q } from './db.js';
import { fail } from './http.js';
import { text } from './validate.js';

// გახსნისას მეორე მხარის შეტყობინებები წაკითხულად ითვლება. viewer: 'staff' | 'passenger' | 'driver'
export async function readThread(reportId, side, viewer) {
  await q('UPDATE report_messages SET read_at=now() WHERE report_id=$1 AND side=$2 AND read_at IS NULL AND from_staff=$3',
    [reportId, side, viewer !== 'staff']);
  return q(`SELECT id, CASE WHEN from_staff THEN 'staff' ELSE side END AS sender, body,
      to_char(created_at AT TIME ZONE 'Asia/Tbilisi','DD.MM HH24:MI') AS at
    FROM report_messages WHERE report_id=$1 AND side=$2 ORDER BY id LIMIT 300`, [reportId, side]);
}

export async function writeThread(reportId, side, fromStaff, body) {
  const [{ n }] = await q('SELECT count(*)::int AS n FROM report_messages WHERE report_id=$1 AND side=$2', [reportId, side]);
  if (n >= 300) fail(429, 'შეტყობინებების ლიმიტი ამოიწურა');
  await q('INSERT INTO report_messages (report_id,side,from_staff,body) VALUES ($1,$2,$3,$4)',
    [reportId, side, fromStaff, text(body, 'შეტყობინება', 1000, 1)]);
}

// მხარე ხედავს საუბარს, თუ თვითონ დაწერა საჩივარი ან ადმინმა მას მისწერა.
export const visibleTo = (side) => `(r.author='${side}' OR EXISTS (SELECT 1 FROM report_messages x WHERE x.report_id=r.id AND x.side='${side}'))`;
export const unreadSql = (side) => `(SELECT count(*)::int FROM report_messages x
  WHERE x.report_id=r.id AND x.side='${side}' AND x.from_staff AND x.read_at IS NULL)`;
