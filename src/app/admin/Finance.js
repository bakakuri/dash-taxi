'use client';
import { useEffect, useState } from 'react';
import { dueText } from '@/lib/due';
import { gel, usePoll } from '@/lib/client';
import { LEDGER, Chips, Empty, Loading, Money, download } from './ui';
import Icon from '@/components/Icon';

const PERIODS = [['today', 'დღეს'], ['yesterday', 'გუშინ'], ['week', '7 დღე'], ['month', 'ამ თვეში']];

export default function Finance({ go, version }) {
  const { data: f, reload } = usePoll('/api/admin/finance', 30_000);
  const [period, setPeriod] = useState('today');
  useEffect(() => { reload(); }, [version]);
  if (!f) return <Loading />;
  const of = (row, key) => row[`${key}_${period}`] ?? 0;
  const drivers = f.byDriver.filter((d) => of(d, 'trips') || of(d, 'fee'))
    .sort((a, b) => of(b, 'turnover') - of(a, 'turnover'));
  return (
    <>
      <Chips label="პერიოდი" value={period} onChange={setPeriod} options={PERIODS} />
      <div className="amoney">
        <span>შენი შემოსავალი (მოსაკრებელი)</span>
        <b>{gel(of(f.sums, 'fee'))}</b>
        <div>
          <span>მგზავრობა<b>{of(f.sums, 'trips')}</b></span>
          <span>მძღოლების ბრუნვა<b>{gel(of(f.sums, 'turnover'))}</b></span>
          <span>შენ მიიღე<b>{gel(of(f.sums, 'paid'))}</b></span>
        </div>
      </div>
      <div className={`acard arule ${f.percent ? '' : 'warn'}`}>
        <span>{f.percent
          ? <>მოსაკრებელი <b>{f.percent}%</b><small>გადახდის ვადა: {dueText(f.payDay, f.payHour)}</small></>
          : <>მოსაკრებელი <b>0%</b>-ია<small>ამიტომ შემოსავალი არ ირიცხება. მიუთითე პროცენტი.</small></>}</span>
        <button className="abtn primary" onClick={() => go('fees')}>{f.percent ? 'შეცვლა' : 'მითითება'} →</button>
      </div>
      <div className="acard arule">
        <span>მძღოლების ვალი<b className="abig">{gel(f.owed)}</b></span>
        <button className="abtn" onClick={() => go('fees')}>ვინ არ გადაიხადა →</button>
      </div>

      <h2>მძღოლები: {PERIODS.find(([v]) => v === period)[1].toLowerCase()}</h2>
      <div className="acard">
        {drivers.length === 0 && <Empty>ამ პერიოდში დასრულებული მგზავრობა არ არის. ციფრები თვითონ ივსება, როცა მძღოლი მგზავრობას დაასრულებს.</Empty>}
        {drivers.map((d) => (
          <div className="aper" key={d.id}>
            <button className="link" onClick={() => go(`drivers/${d.id}`)}>{d.name}</button><b>{gel(of(d, 'turnover'))}</b>
            <small>{d.plate} · {of(d, 'trips')} მგზავრობა</small><small>მოსაკრებელი {gel(of(d, 'fee'))}</small>
          </div>
        ))}
      </div>
      {f.drivers.length > 0 && (
        <>
          <h2>გადასარიცხი მძღოლებისთვის: {gel(f.credit)}</h2>
          <div className="acard">{f.drivers.map((d) => <div className="akv" key={d.id}><button className="link" onClick={() => go(`drivers/${d.id}`)}>{d.name}</button><span>{gel(d.balance)}</span></div>)}</div>
        </>
      )}
      <div className="row"><h2>ბოლო ოპერაციები</h2>
        {f.entries.length > 0 && <button className="abtn" onClick={() => download('ledger.csv', ['დრო', 'მძღოლი', 'სახე', 'თანხა ₾', 'შენიშვნა'],
          f.entries.map((e) => [e.at, e.name, LEDGER[e.kind] ?? e.kind, (e.amount / 100).toFixed(2), e.note]))}><Icon name="download" size={16} /> CSV</button>}</div>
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
      <div className="row"><h3>{title}</h3><button className="abtn" onClick={() => download(file, head, rows)}><Icon name="download" size={16} />CSV</button></div>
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
