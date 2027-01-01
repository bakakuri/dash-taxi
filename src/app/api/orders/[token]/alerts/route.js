import { q } from '@/lib/db';
import { tick } from '@/lib/dispatch';
import { route, fail } from '@/lib/http';
import { DICT } from '@/lib/dict';
import { visibleTo } from '@/lib/support';

// მგზავრის Android აპის ფონური შემოწმება: რა ეცნობოს და რამდენ ხანს უყუროს შეკვეთას.
const LANGS = { ru: 0, hy: 1, az: 2, en: 3 };
const LINES = {
  scheduled: 'წინასწარი შეკვეთა მიღებულია', searching: 'ვეძებთ მძღოლს…', assigned: 'მძღოლი გზაშია', arrived: 'მძღოლი ადგილზეა',
  ongoing: 'მგზავრობა მიმდინარეობს', completed: 'მგზავრობა დასრულდა', cancelled: 'შეკვეთა გაუქმდა', expired: 'მძღოლი ვერ მოიძებნა',
};
const LIVE = ['searching', 'assigned', 'arrived', 'ongoing'];

export const GET = route(async ({ params, query }) => {
  await tick();
  const [o] = await q(
    `SELECT o.status, o.price, o.driver_id, o.scheduled_at > now() + interval '20 minutes' AS later, d.car, d.plate,
       (SELECT json_build_object('id', m.id, 'body', m.body) FROM messages m
          WHERE m.order_id=o.id AND m.sender='driver' ORDER BY m.id DESC LIMIT 1) AS chat,
       (SELECT json_build_object('id', x.id, 'body', x.body) FROM report_messages x JOIN reports r ON r.id=x.report_id
          WHERE r.order_id=o.id AND x.side='passenger' AND x.from_staff AND x.read_at IS NULL ORDER BY x.id DESC LIMIT 1) AS reply,
       EXISTS (SELECT 1 FROM reports r WHERE r.order_id=o.id AND r.resolved_at IS NULL AND ${visibleTo('passenger')}) AS open
     FROM orders o LEFT JOIN drivers d ON d.id=o.driver_id WHERE o.token=$1`, [params.token]);
  if (!o) fail(404, 'შეკვეთა ვერ მოიძებნა');
  const tr = (s) => DICT[s]?.[LANGS[query.get('lang')]] ?? s;
  const car = o.car && !['searching', 'scheduled', 'expired'].includes(o.status) ? `${o.car} · ${o.plate}` : '';
  const line = tr(LINES[o.status]);
  const items = [];
  // მძღოლის შეცვლა ახალი ამბავია, ამიტომ გასაღებში მძღოლიცაა. „მგზავრობა მიმდინარეობს“ არ საჭიროებს ზარს.
  if (o.status !== 'ongoing' && o.status !== 'scheduled') {
    items.push({ key: `s-${o.status}-${o.driver_id ?? 0}`, type: 'order', title: line,
      text: o.status === 'completed' ? `${(o.price / 100).toFixed(2)} ₾` : car });
  }
  if (o.chat && ['assigned', 'arrived', 'ongoing'].includes(o.status)) {
    items.push({ key: `m-${o.chat.id}`, type: 'chat', title: tr('შეტყობინება მძღოლისგან'), text: o.chat.body });
  }
  if (o.reply) items.push({ key: `r-${o.reply.id}`, type: 'support', title: tr('პასუხი დისპეტჩერისგან'), text: o.reply.body });
  const live = LIVE.includes(o.status) || (o.status === 'scheduled' && !o.later);
  return { mode: live ? 'live' : o.status === 'scheduled' || o.open ? 'later' : 'done', line: car ? `${line} · ${car}` : line, items };
});
