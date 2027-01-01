'use client';
// მოსაკრებელი მძღოლებიდან: წითელი — აქვს გადასახდელი, მწვანე — არაფერი აქვს.
import { useEffect, useState } from 'react';
import { gel, usePoll } from '@/lib/client';
import { DUE_DAYS, dueText } from '@/lib/due';
import { Empty, Loading, Tag, Tiles, formData } from './ui';

export default function Fees({ save, go, notify, version }) {
  const { data: f, reload } = usePoll('/api/admin/fees', 15_000);
  const [busy, setBusy] = useState(0);
  const [find, setFind] = useState('');
  useEffect(() => { reload(); }, [version]);
  if (!f) return <Loading />;
  const owing = f.drivers.filter((d) => d.balance < 0);
  const word = find.trim().toLowerCase();
  const rows = f.drivers.filter((d) => `${d.name} ${d.plate} ${d.phone}`.toLowerCase().includes(word));

  const pay = async (d) => {
    if (!confirm(`${d.name}: მიიღე ${gel(-d.balance)}? მძღოლი გამწვანდება და ხაზზე ჩართვას შეძლებს.`)) return;
    setBusy(d.id);
    const ok = await save('/api/admin/manage', { action: 'driver.settle', id: d.id, amount: -d.balance });
    await reload();
    setBusy(0);
    if (ok) notify(`${d.name}: გადახდილია`);
  };
  const rules = async (e) => {
    const v = formData(e);
    const number = (x) => x.trim().replace(',', '.') || '0';
    if (await save('/api/admin/manage', { action: 'settings', ...v, commission_percent: number(v.commission_percent),
      ride_commission_percent: number(v.ride_commission_percent) })) notify('შენახულია');
  };

  return (
    <>
      <details className="acard fold" open={!f.percent}>
        <summary>მოსაკრებელი {f.percent}% · ვადა: {dueText(f.day, f.hour)}</summary>
        <div>
          <form className="arules" onSubmit={rules} key={`${f.percent}-${f.ridePercent}-${f.day}-${f.hour}`}>
            <label>მოსაკრებელი, %<input name="commission_percent" inputMode="decimal" defaultValue={f.percent} /></label>
            <label>რეისებიდან, %<input name="ride_commission_percent" inputMode="decimal" defaultValue={f.ridePercent} /></label>
            <label>გადახდის ვადა
              <select name="pay_day" defaultValue={f.day}>{DUE_DAYS.map((text, i) => <option key={i} value={i}>{text}</option>)}</select>
            </label>
            <label>საათი (0-23)<input name="pay_hour" inputMode="numeric" defaultValue={f.hour} /></label>
            <button className="abtn primary">შენახვა</button>
          </form>
          <p className="ahint">ირიცხება მგზავრობის დასრულებისას, იმ დროს მოქმედი პროცენტით. ვადის შემდეგ გადაუხდელი მძღოლი ხაზზე ვერ გადის, სანამ „გადაიხადა“-ს არ დააჭერ.</p>
        </div>
      </details>
      {!f.percent && <p className="acard awarn" role="alert">პროცენტი 0-ია, ამიტომ მოსაკრებელი არ ირიცხება. ჩაწერე პროცენტი და შეინახე.</p>}
      <Tiles items={[['გადასახდელი სულ', gel(owing.reduce((sum, d) => sum - d.balance, 0))], ['გადასახდელი აქვს', `${owing.length} / ${f.drivers.length}`],
        ['ვადაგასული', owing.filter((d) => d.overdue > 0).length]]} />
      {f.drivers.length > 8 && <input className="asearch" type="search" value={find} onChange={(e) => setFind(e.target.value)}
        placeholder="ძებნა: მძღოლი, ნომერი" aria-label="ძებნა" />}
      {f.drivers.length === 0 && <Empty>მძღოლი ჯერ არ არის რეგისტრირებული.</Empty>}
      {rows.length > 0 && (
        <div className="afees">
          <div className="afee head"><span className="name">მძღოლი</span><span className="plate">მანქანის ნომერი</span><span className="sum">გამომუშავა</span><span className="fee">გადასახდელი</span><span className="act" /></div>
          {rows.map((d) => (
            <div className={`afee ${d.balance < 0 ? 'owe' : 'clear'}`} key={d.id} data-driver={d.id}>
              <span className="name">
                <button className="link" onClick={() => go(`drivers/${d.id}`)}>{d.name}</button>
                {d.status !== 'approved' && <Tag status={d.status} />}
                {d.overdue > 0 && <small className="late">ვადაგასული, ხაზზე ვერ გადის</small>}
              </span>
              <span className="plate">{d.plate}</span>
              <span className="sum"><em>გამომუშავა</em>{gel(d.earned)}<small>{d.trips} მგზავრობა{d.paid_at && ` · ${d.paid_at}-დან`}</small></span>
              <span className="fee"><em>გადასახდელი</em><b>{gel(Math.max(0, -d.balance))}</b>{d.balance > 0 && <small>ერგება {gel(d.balance)}</small>}</span>
              <span className="act">{d.balance < 0
                ? <button className="abtn primary" disabled={busy === d.id} onClick={() => pay(d)}>გადაიხადა</button>
                : <span className="done" aria-label="გადასახდელი არ აქვს">✓</span>}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
