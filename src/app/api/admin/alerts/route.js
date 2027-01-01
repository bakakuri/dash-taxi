import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { tick } from '@/lib/dispatch';

// ადმინის Android აპისთვის: რას სჭირდება ყურადღება. აპი აცნობებს ახალ key-ს და აქრობს გამქრალს.
const money = (tetri) => `${(tetri / 100).toFixed(2)} ₾`;
const KINDS = { lost: 'დარჩენილი ნივთი', complaint: 'საჩივარი', other: 'შეტყობინება' };

export const GET = route(async ({ req }) => {
  const staff = await requireStaff(req);
  await tick();
  const items = [];
  const add = (type, key, title, text) => items.push({ type, key, title, text });

  for (const o of await q(`SELECT id,status,from_label,to_label,price FROM orders
      WHERE created_at > now() - interval '15 minutes' AND status IN ('scheduled','searching','assigned','arrived','ongoing')
      ORDER BY id DESC LIMIT 20`)) {
    add('order', `order-${o.id}`, `${o.status === 'scheduled' ? 'წინასწარი' : 'ახალი'} შეკვეთა №${o.id} · ${money(o.price)}`,
      `${o.from_label} → ${o.to_label}`);
  }
  // 2 წუთია ვერავინ აიღო, ან ძებნა უშედეგოდ დაიხურა.
  for (const o of await q(`SELECT id,status,from_label FROM orders
      WHERE (status='searching' AND created_at < now() - interval '2 minutes')
         OR (status='expired' AND finished_at > now() - interval '30 minutes')
      ORDER BY id DESC LIMIT 20`)) {
    const lost = o.status === 'expired';
    add('nodriver', `${lost ? 'lost' : 'stuck'}-${o.id}`,
      lost ? `№${o.id}: მძღოლი ვერ მოიძებნა` : `№${o.id}: მძღოლი ჯერ არ ჩანს`, o.from_label);
  }
  if (staff.role === 'admin') {
    for (const d of await q(`SELECT id,name,car,plate FROM drivers WHERE status='pending' ORDER BY id DESC LIMIT 20`)) {
      add('driver', `driver-${d.id}`, 'ახალი მძღოლი ელოდება დადასტურებას', `${d.name} · ${d.car} · ${d.plate}`);
    }
  }
  for (const r of await q('SELECT id,kind,body FROM reports WHERE resolved_at IS NULL ORDER BY id DESC LIMIT 20')) {
    add('report', `report-${r.id}`, KINDS[r.kind] || 'შეტყობინება', r.body.slice(0, 120));
  }
  return { items };
});
