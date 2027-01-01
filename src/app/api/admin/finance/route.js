import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { overdueSql, payHour } from '@/lib/money';

// საკომისიო (კომპანიის შემოსავალი), მიღებული გადახდები და მძღოლების ბალანსები. დღეები თბილისის დროით.
export const GET = route(async ({ req }) => {
  await requireAdmin(req);
  const hour = payHour(await getSettings());
  const day = `(created_at AT TIME ZONE 'Asia/Tbilisi')::date`, today = `(now() AT TIME ZONE 'Asia/Tbilisi')::date`;
  const periods = {
    today: `${day} = ${today}`, yesterday: `${day} = ${today} - 1`, week: `${day} > ${today} - 7`,
    month: `date_trunc('month', created_at AT TIME ZONE 'Asia/Tbilisi') = date_trunc('month', now() AT TIME ZONE 'Asia/Tbilisi')`,
  };
  const columns = Object.entries(periods).map(([k, when]) => `
    COALESCE(-sum(amount) FILTER (WHERE kind='commission' AND ${when}),0)::int AS commission_${k},
    COALESCE(sum(amount) FILTER (WHERE kind='payment' AND amount > 0 AND ${when}),0)::int AS paid_${k}`).join(',');
  const [sums] = await q(`SELECT ${columns} FROM ledger WHERE created_at > now() - interval '33 days'`);
  const [balances] = await q(`SELECT COALESCE(-sum(balance) FILTER (WHERE balance < 0),0)::int AS owed,
    COALESCE(sum(balance) FILTER (WHERE balance > 0),0)::int AS credit FROM drivers`);
  const drivers = await q(`SELECT d.id,d.name,d.phone,d.balance, CASE WHEN d.balance < 0 THEN ${overdueSql('d.id', hour)} ELSE 0 END AS overdue
    FROM drivers d WHERE d.balance <> 0 ORDER BY d.balance LIMIT 500`);
  const entries = await q(`SELECT l.id,l.amount,l.kind,l.note,d.id AS driver_id,d.name,
      to_char(l.created_at AT TIME ZONE 'Asia/Tbilisi','DD.MM HH24:MI') AS at
    FROM ledger l JOIN drivers d ON d.id=l.driver_id ORDER BY l.id DESC LIMIT 80`);
  return { sums, ...balances, drivers, entries, payHour: hour };
});
