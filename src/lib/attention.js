// რას სჭირდება ადმინის ყურადღება: აპის შეტყობინებებისა და მთავარი გვერდისთვის.
import { q } from './db.js';
import { getSettings } from './settings.js';
import { overdueSql, cutoffSql, dueOf } from './money.js';
import { WAITING } from './carrequest.js';
import { CLASS_NAMES } from './classes.js';

const money = (tetri) => `${(tetri / 100).toFixed(2)} ₾`;
const KINDS = { lost: 'დარჩენილი ნივთი', complaint: 'საჩივარი', other: 'შეტყობინება' };

// session: საკუთარ შესვლაზე შეტყობინება არ გვჭირდება. hours: რამდენ ხანს ჩანს ახალი შესვლა.
export async function attention(role, { session = null, hours = 1 } = {}) {
  const items = [];
  const add = (type, id, key, title, text) => items.push({ type, id, key, title, text });

  for (const o of await q(`SELECT id,status,from_label,to_label,price FROM orders
      WHERE created_at > now() - interval '15 minutes' AND status IN ('scheduled','searching','assigned','arrived','ongoing')
      ORDER BY id DESC LIMIT 20`)) {
    add('order', o.id, `order-${o.id}`, `${o.status === 'scheduled' ? 'წინასწარი' : 'ახალი'} შეკვეთა №${o.id} · ${money(o.price)}`,
      `${o.from_label} → ${o.to_label}`);
  }
  // 2 წუთია ვერავინ აიღო, ან ძებნა უშედეგოდ დაიხურა.
  for (const o of await q(`SELECT id,status,from_label FROM orders
      WHERE (status='searching' AND created_at < now() - interval '2 minutes')
         OR (status='expired' AND finished_at > now() - interval '30 minutes')
      ORDER BY id DESC LIMIT 20`)) {
    const lost = o.status === 'expired';
    add('nodriver', o.id, `${lost ? 'lost' : 'stuck'}-${o.id}`,
      lost ? `№${o.id}: მძღოლი ვერ მოიძებნა` : `№${o.id}: მძღოლი ჯერ არ ჩანს`, o.from_label);
  }
  if (role === 'admin') {
    for (const l of await q(`SELECT id,name,ip,device, to_char(at AT TIME ZONE 'Asia/Tbilisi','HH24:MI') AS time FROM admin_logins
        WHERE ok AND at > now() - make_interval(hours => $1) AND session IS DISTINCT FROM $2 ORDER BY id DESC LIMIT 5`, [hours, session])) {
      add('login', l.id, `login-${l.id}`, l.name ? `დისპეტჩერი ${l.name} შევიდა` : 'ადმინში ახალი შესვლა', `${l.device} · ${l.ip} · ${l.time}`);
    }
    // გამოცნობის მცდელობა: 5+ შეცდომა საათში, ან სწორი პაროლი არასწორი კოდით.
    const [bad] = await q(`SELECT count(*)::int AS n, count(*) FILTER (WHERE note='კოდი')::int AS code
      FROM admin_logins WHERE NOT ok AND at > now() - interval '1 hour'`);
    if (bad.n >= 5 || bad.code) {
      add('login', 0, `badlogin-${Math.floor(Date.now() / 3600_000)}-${bad.code ? 1 : 0}`,
        bad.code ? 'სწორი პაროლი, არასწორი კოდი' : 'ადმინის პაროლს ცდილობენ', `ბოლო საათში ${bad.n} წარუმატებელი ცდა`);
    }
    for (const d of await q(`SELECT d.id,d.name,d.car,d.plate,d.status,r.class AS wants
        FROM drivers d LEFT JOIN class_requests r ON r.driver_id=d.id AND r.status='pending'
        WHERE ${WAITING} ORDER BY d.id DESC LIMIT 20`)) {
      const who = d.status === 'pending' ? 'ახალი მძღოლი' : 'მძღოლი';
      add('driver', d.id, `driver-${d.id}`,
        d.wants ? `${who} ითხოვს: ${CLASS_NAMES[d.wants]}` : 'ახალი მძღოლი ელოდება დადასტურებას', `${d.name} · ${d.car} · ${d.plate}`);
    }
    // გასაღები ვადის თარიღია: აპი თითო ვადაზე ერთხელ შეატყობინებს.
    const due = dueOf(await getSettings());
    const [late] = await q(`SELECT count(*)::int AS n, COALESCE(sum(${overdueSql('d.id', due)}),0)::int AS sum,
        to_char(${cutoffSql(due)} AT TIME ZONE 'Asia/Tbilisi','YYYY-MM-DD') AS day
      FROM drivers d WHERE d.balance < 0 AND ${overdueSql('d.id', due)} > 0`);
    if (late.n) add('fee', 0, `fee-${late.day}`, 'მოსაკრებელი მძღოლებიდან', `${late.n} მძღოლი ხაზიდან ამოვარდა · ${money(late.sum)}`);
  }
  for (const r of await q('SELECT id,kind,body FROM reports WHERE resolved_at IS NULL ORDER BY id DESC LIMIT 20')) {
    add('report', r.id, `report-${r.id}`, KINDS[r.kind] || 'შეტყობინება', r.body.slice(0, 120));
  }
  // ჩათში ახალი მიწერა: ყოველ ახალ შეტყობინებაზე ახალი გასაღები, რომ აპმა თავიდან შეატყობინოს.
  for (const m of await q(`SELECT DISTINCT ON (report_id) id, report_id, side, body FROM report_messages
      WHERE NOT from_staff AND read_at IS NULL ORDER BY report_id, id DESC LIMIT 20`)) {
    add('report', m.report_id, `support-${m.id}`, `ჩათი: ${m.side === 'driver' ? 'მძღოლი' : 'მგზავრი'} მოგწერა`, m.body.slice(0, 120));
  }
  return items;
}
