'use client';
import { useEffect } from 'react';
import { gel, usePoll } from '@/lib/client';
import { LEDGER, Tiles, Empty, Loading, Money, download } from './ui';

export default function Finance({ go, version }) {
  const { data: f, reload } = usePoll('/api/admin/finance', 30_000);
  useEffect(() => { reload(); }, [version]);
  if (!f) return <Loading />;
  const s = f.sums;
  const owedTo = f.drivers.filter((d) => d.balance > 0);
  return (
    <>
      <h2>მოსაკრებელი (შემოსავალი)</h2>
      <Tiles items={[['დღეს', gel(s.commission_today)], ['გუშინ', gel(s.commission_yesterday)], ['ბოლო 7 დღე', gel(s.commission_week)], ['ამ თვეში', gel(s.commission_month)]]} />
      <h2>მიღებული გადახდები</h2>
      <Tiles items={[['დღეს', gel(s.paid_today)], ['გუშინ', gel(s.paid_yesterday)], ['ბოლო 7 დღე', gel(s.paid_week)], ['ამ თვეში', gel(s.paid_month)]]} />
      <div className="row"><h2>მძღოლების ვალი: {gel(f.owed)}</h2><button className="abtn primary" onClick={() => go('fees')}>მოსაკრებელი →</button></div>
      {owedTo.length > 0 && (
        <>
          <h2>გადასარიცხი მძღოლებისთვის: {gel(f.credit)}</h2>
          <div className="acard">{owedTo.map((d) => <div className="akv" key={d.id}><button className="link" onClick={() => go(`drivers/${d.id}`)}>{d.name}</button><span>{gel(d.balance)}</span></div>)}</div>
        </>
      )}
      <div className="row"><h2>ბოლო ოპერაციები</h2>
        {f.entries.length > 0 && <button className="link" onClick={() => download('ledger.csv', ['დრო', 'მძღოლი', 'სახე', 'თანხა ₾', 'შენიშვნა'],
          f.entries.map((e) => [e.at, e.name, LEDGER[e.kind] ?? e.kind, (e.amount / 100).toFixed(2), e.note]))}>⬇ CSV</button>}</div>
      <div className="acard">
        {f.entries.length === 0 && <Empty>ჯერ არ არის.</Empty>}
        {f.entries.map((e) => <div className="akv" key={e.id}><span>{e.at} · {e.name}<br />{LEDGER[e.kind] ?? e.kind}</span><span><Money value={e.amount} signed /></span></div>)}
      </div>
    </>
  );
}

export function Reports() {
  const { data } = usePoll('/api/admin/reports', 30_000);
  if (!data) return <Loading />;
  const table = (title, file, head, rows) => (
    <div className="acard">
      <div className="row"><h3>{title}</h3><button className="link" onClick={() => download(file, head, rows)}>⬇ ჩამოტვირთვა (CSV)</button></div>
      <div className="scroll"><table>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table></div>
    </div>
  );
  const money = (v) => (v / 100).toFixed(2);
  return (
    <>
      {table('ბოლო 30 დღე', 'days.csv', ['დღე', 'მგზავრობა', 'ბრუნვა ₾', 'ფასდაკლება ₾'], data.days.map((d) => [d.day, d.trips, money(d.turnover), money(d.discount)]))}
      {table('მძღოლები (30 დღე)', 'drivers.csv', ['მძღოლი', 'ნომერი', 'მგზავრობა', 'ბრუნვა ₾', 'მოსაკრებელი ₾', 'პრომო ანაზღაურება ₾'], data.drivers.map((d) => [d.name, d.phone, d.trips, money(d.turnover), money(d.commission), money(d.promo)]))}
      {table('კორპორატიული ინვოისი', 'invoices.csv', ['კომპანია', 'დღე', 'მგზავრი', 'საიდან', 'სად', 'ფასი ₾'], data.invoices.map((r) => [r.company, r.day, r.passenger, r.from_label, r.to_label, money(r.price)]))}
    </>
  );
}
