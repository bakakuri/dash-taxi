'use client';
import { useState } from 'react';
import { gel, usePoll } from '@/lib/client';

const UNITS = [['day', 'დღიური'], ['week', 'კვირეული'], ['month', 'თვიური']];
const KIND = { payment: 'გადახდა', commission: 'მოსაკრებელი', fee_in: 'გაუქმების საფასური', fee_out: 'სხვისი საფასური', invoice: 'ინვოისი', promo: 'პრომო ანაზღაურება' };
const day = (s) => s.split('-').reverse().join('.');
const label = (by, period) => (by === 'month' ? period.slice(0, 7).split('-').reverse().join('.') : by === 'week' ? `${day(period)}-დან` : day(period));

// ნამუშევრის ჩანაწერი: მძღოლის მენიუში და ადმინში. url = API, რომელიც ?by= იღებს.
export default function Earnings({ url }) {
  const [by, setBy] = useState('day');
  const { data } = usePoll(`${url}?by=${by}`, 30_000);
  const fresh = data?.by === by;
  return (
    <div className="earnings">
      <div className="seg" role="group" aria-label="პერიოდი">
        {UNITS.map(([v, t]) => <button type="button" key={v} aria-pressed={v === by} onClick={() => setBy(v)}>{t}</button>)}
      </div>
      {fresh && (data.rows.length === 0 ? <p className="meta">ჯერ არ არის.</p> : (
        <ul className="trips">{data.rows.map((r) => (
          <li key={r.period}>
            <div><b>{label(by, r.period)} · {r.trips} მგზავრობა</b>
              <small>ნამუშევარი {gel(r.turnover)} · მოსაკრებელი {gel(r.commission)}</small></div>
            <span>{gel(r.turnover - r.commission)}</span>
          </li>
        ))}</ul>
      ))}
      {fresh && data.entries.length > 0 && (
        <details><summary>ბალანსის ოპერაციები</summary>
          <table><tbody>{data.entries.map((e) => (
            <tr key={e.id}><td>{e.at}</td><td>{KIND[e.kind] || e.kind}</td><td className={e.amount < 0 ? 'minus' : ''}>{e.amount > 0 ? '+' : ''}{gel(e.amount)}</td></tr>
          ))}</tbody></table>
        </details>
      )}
    </div>
  );
}
