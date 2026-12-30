'use client';
import { useState } from 'react';
import Logo from '@/components/Logo';
import { api, gel, usePoll } from '@/lib/client';

const STATUS = { searching: 'ეძებს მძღოლს', assigned: 'გზაშია', arrived: 'ადგილზეა', ongoing: 'მგზავრობს',
  completed: 'დასრულდა', cancelled: 'გაუქმდა', expired: 'ვადა გაუვიდა', pending: 'ელოდება', approved: 'აქტიური', blocked: 'დაბლოკილი' };
const FIELDS = [['base', 'ჩაჯდომა'], ['per_km', '1 კმ'], ['per_min', '1 წთ'], ['min_price', 'მინიმუმი']];

function Tariff({ t, save }) {
  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    save(`/api/admin/tariffs/${t.id}`, { active: f.has('active'),
      ...Object.fromEntries(FIELDS.map(([k]) => [k, Math.round(Number(f.get(k)) * 100)])) });
  };
  return (
    <form className="tariffrow" onSubmit={submit}>
      <b>{t.name}</b>
      {FIELDS.map(([k, label]) => (
        <label key={k}>{label}, ₾<input name={k} id={`${t.id}-${k}`} type="number" step="0.01" min="0" defaultValue={(t[k] / 100).toFixed(2)} /></label>
      ))}
      <label>ჩართული<input name="active" id={`${t.id}-active`} type="checkbox" defaultChecked={t.active} /></label>
      <button className="btn">შენახვა</button>
    </form>
  );
}

export default function AdminPage() {
  const { data, error, reload } = usePoll('/api/admin/overview', 5000);
  const [problem, setProblem] = useState('');
  const run = async (url, body) => {
    setProblem('');
    try { await api(url, body); } catch (e) { setProblem(e.message); }
    reload();
  };
  if (!data) {
    if (error?.status !== 401) return <main className="center"><Logo /><p>{error ? error.message : 'იტვირთება…'}</p></main>;
    return (
      <main className="center"><Logo />
        <form className="box" onSubmit={(e) => { e.preventDefault(); run('/api/admin/login', { password: new FormData(e.target).get('password') }); }}>
          <h1>ადმინ პანელი</h1>
          <input name="password" id="password" type="password" placeholder="პაროლი" aria-label="პაროლი" autoComplete="current-password" required />
          {problem && <p className="error" role="alert">{problem}</p>}
          <button className="btn">შესვლა</button>
        </form>
      </main>
    );
  }
  const { stats, orders, drivers, tariffs } = data;
  return (
    <main className="panel">
      <header><Logo /><button className="link" onClick={() => run('/api/admin/logout', {})}>გასვლა</button></header>
      {problem && <p className="error" role="alert">{problem}</p>}
      <div className="stats">
        {[['აქტიური შეკვეთები', stats.active], ['ხაზზე მყოფი მძღოლები', stats.online], ['დღეს შესრულებული', stats.done], ['დღის ბრუნვა', gel(stats.turnover)]]
          .map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
      </div>
      <h2>მძღოლები</h2>
      <div className="scroll"><table>
        <thead><tr><th>სახელი</th><th>ნომერი</th><th>მანქანა</th><th>კლასი</th><th>სტატუსი</th><th /></tr></thead>
        <tbody>{drivers.map((d) => (
          <tr key={d.id}>
            <td>{d.online && <span className="live" title="ხაზზეა" />}{d.name}</td><td>{d.phone}</td><td>{d.car} · {d.plate}</td><td>{d.class}</td>
            <td><span className={`tag ${d.status}`}>{STATUS[d.status]}</span></td>
            <td>{d.status !== 'approved'
              ? <button onClick={() => run(`/api/admin/drivers/${d.id}`, { status: 'approved' })}>დადასტურება</button>
              : <button onClick={() => confirm(`დავბლოკოთ ${d.name}?`) && run(`/api/admin/drivers/${d.id}`, { status: 'blocked' })}>დაბლოკვა</button>}</td>
          </tr>
        ))}</tbody>
      </table></div>
      <h2>შეკვეთები</h2>
      <div className="scroll"><table>
        <thead><tr><th>№</th><th>მარშრუტი</th><th>მგზავრი</th><th>მძღოლი</th><th>სტატუსი</th><th>ფასი</th><th /></tr></thead>
        <tbody>{orders.map((o) => (
          <tr key={o.id}>
            <td>{o.id}</td><td>{o.from_label} → {o.to_label}</td><td>{o.customer_name}<br />{o.customer_phone}</td>
            <td>{o.driver_name || '—'}{o.rating ? ` ★${o.rating}` : ''}</td>
            <td><span className={`tag ${o.status}`}>{STATUS[o.status]}</span></td><td>{gel(o.price)}</td>
            <td>{['searching', 'assigned', 'arrived', 'ongoing'].includes(o.status) &&
              <button onClick={() => confirm(`გავაუქმოთ №${o.id}?`) && run(`/api/admin/orders/${o.id}`, {})}>გაუქმება</button>}</td>
          </tr>
        ))}</tbody>
      </table></div>
      <h2>ტარიფები</h2>
      {tariffs.map((t) => <Tariff key={t.id} t={t} save={run} />)}
    </main>
  );
}
