import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { tick } from '@/lib/dispatch';
import { attention } from '@/lib/attention';

const local = (col) => `(${col} AT TIME ZONE 'Asia/Tbilisi')::date`;
const today = `(now() AT TIME ZONE 'Asia/Tbilisi')::date`;

// მთავარი გვერდი: დღეს და გუშინ, ბოლო 14 დღე და რას სჭირდება ყურადღება.
export const GET = route(async ({ req }) => {
  const staff = await requireStaff(req);
  await tick();
  const admin = staff.role === 'admin';
  const day = async (offset) => {
    // დღე დასრულების დროით ითვლება, როგორც ფული. წინასწარი შეკვეთა 14 დღემდე ადრე იქმნება.
    const [r] = await q(`SELECT
        count(*) FILTER (WHERE status='completed')::int AS completed,
        count(*) FILTER (WHERE status IN ('cancelled','expired'))::int AS cancelled,
        COALESCE(sum(price) FILTER (WHERE status='completed'),0)::int AS turnover
      FROM orders WHERE created_at > now() - interval '18 days' AND ${local('finished_at')} = ${today} - ${offset}`);
    if (!admin) delete r.turnover;
    else {
      [{ commission: r.commission }] = await q(`SELECT COALESCE(-sum(amount),0)::int AS commission FROM ledger
        WHERE kind='commission' AND created_at > now() - interval '3 days' AND ${local('created_at')} = ${today} - ${offset}`);
    }
    return r;
  };
  // „უპასუხო“: მძღოლი ვერ მოიძებნა, ან მგზავრმა აღებამდე გააუქმა (იგივეა, რაც სტატისტიკაში).
  const series = await q(`SELECT to_char(d,'DD.MM') AS full, to_char(d,'DD') AS label, COALESCE(o.orders,0)::int AS orders,
      COALESCE(o.unanswered,0)::int AS unanswered
    FROM generate_series(${today} - 13, ${today}, interval '1 day') d
    LEFT JOIN (SELECT ${local('created_at')} AS day, count(*) AS orders,
        count(*) FILTER (WHERE status='expired' OR (status='cancelled' AND cancelled_by='passenger' AND accepted_at IS NULL)) AS unanswered
      FROM orders WHERE created_at > now() - interval '16 days' GROUP BY 1) o ON o.day = d::date
    ORDER BY d`);
  const attentionItems = (await attention(staff.role, { session: staff.token_hash })).filter((i) => i.type !== 'order' && i.type !== 'fee');
  return { today: await day(0), yesterday: await day(1), series, attention: attentionItems };
});
