'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Logo from '@/components/Logo';
import { DOCS } from '@/components/DriverDocs';
import { api, gel, usePoll, stamp } from '@/lib/client';
import { CAN_SERVE } from '@/lib/pricing';
import Earnings from '@/components/Earnings';

const Map = dynamic(() => import('@/components/AdminMap'), { ssr: false, loading: () => <div className="map" /> });
const STATUS = { scheduled: 'წინასწარი', searching: 'ეძებს მძღოლს', assigned: 'გზაშია', arrived: 'ადგილზეა', ongoing: 'მგზავრობს',
  completed: 'დასრულდა', cancelled: 'გაუქმდა', expired: 'ვადა გაუვიდა', pending: 'ელოდება', approved: 'აქტიური', blocked: 'დაბლოკილი' };
const CLASSES = { eco: 'ეკონომი', comfort: 'კომფორტი', business: 'ბიზნესი', van: 'მინივენი' };
const KINDS = { taxi: 'ტაქსი', airport: 'აეროპორტი', intercity: 'ქალაქთაშორისი', delivery: 'მიწოდება', hourly: 'საათობრივი' };
const PLACE_KINDS = { village: 'სოფელი (ფიქსირებული ფასი)', city: 'ქალაქი', airport: 'აეროპორტი', landmark: 'ორიენტირი' };
const FIELDS = [['base', 'ჩაჯდომა'], ['per_km', '1 კმ'], ['per_min', '1 წთ'], ['min_price', 'მინიმუმი'], ['hourly', '1 საათი']];
const TABS = [['orders', 'შეკვეთები'], ['new', 'ახალი შეკვეთა'], ['drivers', 'მძღოლები'], ['places', 'ადგილები'],
  ['promos', 'პრომო და კომპანიები'], ['reports', 'ანგარიშები'], ['settings', 'პარამეტრები']];
const tetri = (v) => Math.round(Number(v || 0) * 100);
const formData = (e) => { e.preventDefault(); return Object.fromEntries(new FormData(e.target)); };

// CSV Excel-ისთვის; ფორმულის მსგავსი ტექსტი ნეიტრალდება.
function download(name, head, rows) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replaceAll('"', '""')}"`; };
  const csv = [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

function PlaceInput({ label, value, onChoose, onFocus }) {
  const [text, setText] = useState('');
  const [places, setPlaces] = useState([]);
  const typing = useRef(false);
  useEffect(() => {
    if (typing.current && !value) return;
    typing.current = false;
    setText(value?.label || '');
  }, [value]);
  useEffect(() => {
    if (text.length < 2 || text === value?.label) return setPlaces([]);
    const timer = setTimeout(() => api(`/api/geocode?q=${encodeURIComponent(text)}`).then((r) => setPlaces(r.places)).catch(() => {}), 350);
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <div className="field">
      <input value={text} placeholder={label} aria-label={label} onFocus={onFocus}
        onChange={(e) => { setText(e.target.value); if (value) { typing.current = true; onChoose(null); } }} />
      {places.length > 0 && <ul className="suggest">{places.map((p, i) => (
        <li key={i}><button type="button" onClick={() => { onChoose(p); setPlaces([]); }}>{p.label}</button></li>
      ))}</ul>}
    </div>
  );
}

function NewOrder({ config, tariffs, run }) {
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [active, setActive] = useState('from');
  const [quote, setQuote] = useState(null);
  const [tariff, setTariff] = useState('eco');
  const [time, setTime] = useState('');
  useEffect(() => {
    setQuote(null);
    if (from && to) api('/api/quote', { from, to, scheduledAt: time ? new Date(time).toISOString() : null }).then(setQuote).catch(() => {});
  }, [from, to, time]);
  const pick = async (p) => {
    const { label } = await api(`/api/reverse?lat=${p.lat}&lon=${p.lon}`).catch(() => ({}));
    if (!label) return;
    if (active === 'from') { setFrom({ ...p, label }); setActive('to'); } else setTo({ ...p, label });
  };
  const submit = async (e) => {
    const f = formData(e), form = e.target;
    if (!from || !to) return alert('აირჩიე საიდან და სად');
    const ok = await run('/api/admin/manage', { action: 'order.create', ...f, tariff, from, to, scheduledAt: f.when ? new Date(f.when).toISOString() : null });
    if (ok) { form.reset(); setFrom(null); setTo(null); setTime(''); setActive('from'); alert(`შეკვეთა №${ok.id} შეიქმნა`); }
  };
  return (
    <div className="split">
      <form className="box wide-box" onSubmit={submit}>
        <p className="meta">ტელეფონით მიღებული შეკვეთა. მისამართი აკრიფე ან რუკაზე დააჭირე.</p>
        <PlaceInput label="საიდან" value={from} onChoose={setFrom} onFocus={() => setActive('from')} />
        <PlaceInput label="სად" value={to} onChoose={setTo} onFocus={() => setActive('to')} />
        <input name="name" placeholder="მგზავრის სახელი" aria-label="მგზავრის სახელი" required />
        <input name="phone" placeholder="5XX XX XX XX" aria-label="ნომერი" inputMode="tel" required />
        <select value={tariff} onChange={(e) => setTariff(e.target.value)} aria-label="ტარიფი">
          {tariffs.filter((t) => t.active).map((t) => {
            const q = quote?.tariffs.find((x) => x.id === t.id);
            return <option key={t.id} value={t.id}>{t.name}{q ? ` · ${gel(q.price)}` : ''}</option>;
          })}
        </select>
        <input name="comment" placeholder="კომენტარი" aria-label="კომენტარი" />
        <label className="labelled">წინასწარი შეკვეთის დრო (არასავალდებულო)<input type="datetime-local" name="when" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <button className="btn">შეკვეთის შექმნა</button>
      </form>
      <div className="adminmap"><Map config={config} points={[from, to].filter(Boolean)} onPick={pick} /></div>
    </div>
  );
}

const tariffUnit = (v) => Number(v || 0) / 100;

function Orders({ config, data, run }) {
  const { orders, drivers } = data;
  const onMap = drivers.filter((d) => d.online && d.lat != null);
  const free = drivers.filter((d) => d.status === 'approved' && !d.busy);
  // ჯერ შესაბამისი კლასის და ხაზზე მყოფი მძღოლები.
  const forOrder = (o) => free.map((d) => ({ ...d, fits: CAN_SERVE[d.class].includes(o.tariff) }))
    .sort((a, b) => b.fits - a.fits || b.online - a.online);
  return (
    <>
      <div className="adminmap"><Map config={config} drivers={onMap} /></div>
      <h2>შეკვეთები</h2>
      <div className="scroll"><table>
        <thead><tr><th>№</th><th>მარშრუტი</th><th>მგზავრი</th><th>მძღოლი</th><th>სტატუსი</th><th>ფასი</th><th /></tr></thead>
        <tbody>{orders.map((o) => (
          <tr key={o.id}>
            <td>{o.id}<br /><small>{stamp(o.created_at)}</small></td>
            <td>{o.kind !== 'taxi' && <b>{KINDS[o.kind]}: </b>}{o.from_label} → {o.stops.map((s) => `${s.label} → `)}{o.to_label}
              {o.scheduled_at && <><br />🕑 {stamp(o.scheduled_at)}</>}
              {o.comment && <><br />💬 {o.comment}</>}
              {o.details.recipient && <><br />📦 {o.details.item} · {o.details.recipient} {o.details.recipientPhone}</>}</td>
            <td>{o.customer_name}<br />{o.customer_phone}{o.company && <><br />🏢 {o.company}</>}</td>
            <td>{o.driver_name || (o.status === 'searching' ? (<>
              {o.offered_name && <small>ეთავაზება: {o.offered_name}<br /></small>}
              <select defaultValue="" aria-label={`მძღოლი შეკვეთისთვის ${o.id}`}
                onChange={(e) => {
                  const id = Number(e.target.value), d = free.find((x) => x.id === id);
                  e.target.value = '';
                  if (!d) return;
                  const warn = [!CAN_SERVE[d.class].includes(o.tariff) && 'მანქანის კლასი არ შეესაბამება შეკვეთას.', !d.online && 'მძღოლი ხაზზე არ არის.'].filter(Boolean);
                  if (confirm([...warn, `მივაბათ მძღოლი ${d.name}?`].join('\n'))) run('/api/admin/manage', { action: 'order.assign', id: o.id, driver: id });
                }}>
                <option value="">მიაბი…</option>
                {forOrder(o).map((d) => <option key={d.id} value={d.id}>{d.online ? '● ' : ''}{d.name} · {CLASSES[d.class]}{d.fits ? '' : ' ⚠'}</option>)}
              </select></>) : '—')}{o.queued && o.status === 'assigned' ? <small><br />შემდეგი რიგში</small> : ''}{o.rating ? ` ★${o.rating}` : ''}</td>
            <td><span className={`tag ${o.status}`}>{STATUS[o.status]}</span>{o.cancelled_by === 'noshow' && <><br /><small>არ გამოცხადდა</small></>}</td>
            <td>{gel(o.price)}{o.surge > 1 && <><br /><small>×{Number(o.surge.toFixed(2))}</small></>}
              {o.wait_fee > 0 && <><br /><small>ლოდინი {gel(o.wait_fee)}</small></>}{o.debt > 0 && <><br /><small>საფასური {gel(o.debt)}</small></>}</td>
            <td>{['scheduled', 'searching', 'assigned', 'arrived', 'ongoing'].includes(o.status) &&
              <button onClick={() => confirm(`გავაუქმოთ №${o.id}?`) && run(`/api/admin/orders/${o.id}`, {})}>გაუქმება</button>}
              <button onClick={() => confirm(`დავბლოკოთ ნომერი ${o.customer_phone}?`) && run('/api/admin/manage', { action: 'block.add', phone: o.customer_phone })}>ნომრის ბლოკი</button></td>
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

const FILTERS = [['', 'ყველა'], ['online', 'ხაზზე'], ['pending', 'დასადასტურებელი'], ['unpaid', 'გადაუხდელი'], ['blocked', 'დაბლოკილი']];

function Drivers({ drivers, run, filter, setFilter }) {
  const [history, setHistory] = useState(null);
  const reset = async (d) => {
    if (!confirm(`შევუცვალოთ პაროლი: ${d.name}?`)) return;
    const r = await run('/api/admin/manage', { action: 'driver.reset', id: d.id });
    if (r) window.prompt('დროებითი პაროლი (გადაეცი მძღოლს):', r.password);
  };
  const pay = (d, amount, question) => {
    const v = window.prompt(question, amount);
    if (v) run('/api/admin/manage', { action: 'driver.payment', id: d.id, amount: tetri(v.replace(',', '.')) });
  };
  return (
    <>
      <div className="seg" role="group" aria-label="ფილტრი">
        {FILTERS.map(([v, l]) => <button key={v} aria-pressed={v === filter} onClick={() => setFilter(v)}>{l}</button>)}
      </div>
      {history && (
        <div className="box">
          <div className="row"><b>{history.name}: ნამუშევარი</b><button className="link" onClick={() => setHistory(null)}>დახურვა</button></div>
          <Earnings url={`/api/admin/drivers/${history.id}/earnings`} />
        </div>
      )}
      <div className="scroll"><table>
        <thead><tr><th>№</th><th>სახელი</th><th>ნომერი</th><th>მანქანა</th><th>დოკუმენტები</th><th>★</th><th>ბალანსი</th><th>სტატუსი</th><th /></tr></thead>
        <tbody>{drivers.map((d) => (
          <tr key={d.id}>
            <td>{d.id}</td>
            <td>{d.online && <span className="live" title="ხაზზეა" />}{d.name}{d.vip && <> <span className="tag vip">VIP</span></>}</td><td>{d.phone}</td><td>{d.car} · {d.plate}<br />
              <select value={d.class} aria-label={`კლასი: ${d.name}`}
                onChange={(e) => confirm(`შევცვალოთ კლასი: ${d.name} → ${CLASSES[e.target.value]}?`) && run('/api/admin/manage', { action: 'driver.class', id: d.id, class: e.target.value })}>
                {Object.entries(CLASSES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></td>
            <td>{DOCS.map(([k, label]) => d.docs.includes(k)
              ? <a key={k} href={`/api/admin/drivers/${d.id}/docs/${k}`} target="_blank" rel="noreferrer">✓ {label}<br /></a>
              : <span key={k} className="meta">— {label}<br /></span>)}</td>
            <td>{d.rating ?? '—'}</td>
            <td className={d.balance < 0 ? 'minus' : ''}>{gel(d.balance)}
              {d.overdue > 0 && <><br /><span className="tag unpaid">გადაუხდელი {gel(d.overdue)}</span></>}</td>
            <td><span className={`tag ${d.status}`}>{STATUS[d.status]}</span></td>
            <td>{d.balance < 0 && <button onClick={() => pay(d, (-d.balance / 100).toFixed(2), `${d.name}: მიიღე გადახდა? თანხა ₾`)}>გადახდის დადასტურება</button>}
              {d.status !== 'approved'
                ? <button onClick={() => (d.docs.length === 4 || confirm('დოკუმენტები არასრულია. მაინც დავადასტუროთ?')) && run(`/api/admin/drivers/${d.id}`, { status: 'approved' })}>დადასტურება</button>
                : <button onClick={() => confirm(`დავბლოკოთ ${d.name}?`) && run(`/api/admin/drivers/${d.id}`, { status: 'blocked' })}>დაბლოკვა</button>}
              {d.status === 'pending' && <button onClick={() => confirm(`უარვყოთ განაცხადი: ${d.name}?`) && run(`/api/admin/drivers/${d.id}`, { status: 'blocked' })}>უარყოფა</button>}
              <button onClick={() => confirm(d.vip ? `მოვხსნათ VIP: ${d.name}?` : `მივანიჭოთ VIP: ${d.name}?`) && run('/api/admin/manage', { action: 'driver.vip', id: d.id, vip: !d.vip })}>{d.vip ? 'VIP მოხსნა' : 'VIP მინიჭება'}</button>
              <button onClick={() => setHistory(d)}>ნამუშევარი</button>
              <button onClick={() => pay(d, '', `${d.name}: ბალანსის ცვლილება ₾ (მინუსით ჩამოწერა)`)}>ბალანსი</button><button onClick={() => reset(d)}>პაროლი</button></td>
          </tr>
        ))}</tbody>
      </table></div>
      {drivers.length === 0 && <p className="meta">ვერ მოიძებნა.</p>}
    </>
  );
}

function Places({ config, places, tariffs, run }) {
  const [point, setPoint] = useState(null);
  const [kind, setKind] = useState('village');
  const submit = async (e) => {
    const f = formData(e), form = e.target;
    if (!point) return alert('რუკაზე მონიშნე ადგილი');
    const prices = Object.fromEntries(tariffs.map((t) => [t.id, tetri(f[`price-${t.id}`])]));
    if (await run('/api/admin/manage', { action: 'place.save', kind, name: f.name, ...point, prices })) { form.reset(); setPoint(null); }
  };
  return (
    <>
      <div className="split">
        <form className="box wide-box" onSubmit={submit}>
          <p className="meta">რუკაზე დააჭირე ადგილს, დაარქვი სახელი. ფასი მოქმედებს ცენტრიდან ამ ადგილამდე და უკან. ცარიელი ფასი = ითვლება მანძილით. იგივე სახელით შენახვა ცვლის ძველს.</p>
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="ტიპი">
            {Object.entries(PLACE_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <input name="name" placeholder="სახელი" aria-label="სახელი" required />
          {kind !== 'landmark' && <div className="two">{tariffs.map((t) => (
            <input key={t.id} name={`price-${t.id}`} type="number" min="0" step="0.5" placeholder={`${t.name}, ₾`} aria-label={`ფასი ${t.name}`} />
          ))}</div>}
          <p className="meta">{point ? `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}` : 'ადგილი არ არის მონიშნული'}</p>
          <button className="btn">შენახვა</button>
        </form>
        <div className="adminmap"><Map config={config} points={point ? [point] : []} onPick={setPoint} /></div>
      </div>
      <div className="scroll"><table>
        <thead><tr><th>ტიპი</th><th>სახელი</th><th>ფასები</th><th /></tr></thead>
        <tbody>{places.map((p) => (
          <tr key={p.id}>
            <td>{PLACE_KINDS[p.kind]}</td><td>{p.name}</td>
            <td>{tariffs.filter((t) => p.prices[t.id]).map((t) => `${t.name} ${gel(p.prices[t.id])}`).join(', ') || '—'}</td>
            <td><button onClick={() => confirm(`წავშალოთ ${p.name}?`) && run('/api/admin/manage', { action: 'place.delete', id: p.id })}>წაშლა</button></td>
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

function Promos({ promos, companies, run }) {
  const save = (action, map) => async (e) => {
    const f = formData(e), form = e.target;
    if (await run('/api/admin/manage', { action, ...f, ...map(f) })) form.reset();
  };
  return (
    <>
      <h2>პრომო კოდები</h2>
      <form className="tariffrow" onSubmit={save('promo.save', (f) => ({ amount: tetri(f.amount) }))}>
        <input name="code" placeholder="კოდი (ლათინური)" aria-label="კოდი" required />
        <input name="percent" type="number" min="0" max="100" placeholder="%" aria-label="პროცენტი" />
        <input name="amount" type="number" min="0" step="0.5" placeholder="ან თანხა ₾" aria-label="თანხა" />
        <input name="max_uses" type="number" min="0" placeholder="რამდენჯერ (0=∞)" aria-label="რაოდენობა" />
        <input name="expires_on" type="date" aria-label="ვადა" />
        <button className="btn">დამატება</button>
      </form>
      {promos.map((p) => (
        <div className="tariffrow" key={p.code}>
          <b>{p.code}</b><span>{p.percent ? `${p.percent}% ` : ''}{p.amount ? gel(p.amount) : ''} · გამოყენებული {p.used}{p.max_uses ? `/${p.max_uses}` : ''}{p.expires_on ? ` · ${p.expires_on}-მდე` : ''}</span>
          <button className="link" onClick={() => confirm(`წავშალოთ ${p.code}?`) && run('/api/admin/manage', { action: 'promo.delete', code: p.code })}>წაშლა</button>
        </div>
      ))}
      <h2>კორპორატიული კლიენტები</h2>
      <form className="tariffrow" onSubmit={save('company.save', (f) => ({ monthly_limit: tetri(f.monthly_limit) }))}>
        <input name="name" placeholder="კომპანია" aria-label="კომპანია" required />
        <input name="code" placeholder="საიდუმლო კოდი" aria-label="კოდი" required />
        <input name="monthly_limit" type="number" min="0" placeholder="თვიური ლიმიტი ₾ (0=∞)" aria-label="ლიმიტი" />
        <button className="btn">დამატება</button>
      </form>
      {companies.map((c) => (
        <div className="tariffrow" key={c.id}>
          <b>{c.name}</b><span>კოდი {c.code} · ამ თვეში {gel(c.spent)}{c.monthly_limit ? ` / ${gel(c.monthly_limit)}` : ''}{!c.active && ' · გათიშული'}</span>
          {c.active && <button className="link" onClick={() => confirm(`გავთიშოთ ${c.name}?`) && run('/api/admin/manage', { action: 'company.disable', id: c.id })}>გათიშვა</button>}
        </div>
      ))}
    </>
  );
}

function Reports() {
  const { data } = usePoll('/api/admin/reports', 30_000);
  if (!data) return <p>იტვირთება…</p>;
  const table = (title, file, head, rows) => (
    <>
      <h2>{title}</h2>
      <button className="link" onClick={() => download(file, head, rows)}>⬇ ჩამოტვირთვა (CSV)</button>
      <div className="scroll"><table>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table></div>
    </>
  );
  const money = (v) => (v / 100).toFixed(2);
  return (
    <>
      {table('ბოლო 30 დღე', 'days.csv', ['დღე', 'მგზავრობა', 'ბრუნვა ₾', 'ფასდაკლება ₾'], data.days.map((d) => [d.day, d.trips, money(d.turnover), money(d.discount)]))}
      {table('მძღოლები (30 დღე)', 'drivers.csv', ['მძღოლი', 'ნომერი', 'მგზავრობა', 'ბრუნვა ₾', 'საკომისიო ₾', 'პრომო ანაზღაურება ₾'], data.drivers.map((d) => [d.name, d.phone, d.trips, money(d.turnover), money(d.commission), money(d.promo)]))}
      {table('კორპორატიული ინვოისი', 'invoices.csv', ['კომპანია', 'დღე', 'მგზავრი', 'საიდან', 'სად', 'ფასი ₾'], data.invoices.map((r) => [r.company, r.day, r.passenger, r.from_label, r.to_label, money(r.price)]))}
    </>
  );
}

function Tariff({ t, run }) {
  const submit = (e) => {
    const f = formData(e);
    run(`/api/admin/tariffs/${t.id}`, { active: 'active' in f, ...Object.fromEntries(FIELDS.map(([k]) => [k, tetri(f[k])])) });
  };
  return (
    <form className="tariffrow" onSubmit={submit}>
      <b>{t.name}</b>
      {FIELDS.map(([k, label]) => (
        <label key={k}>{label}, ₾<input name={k} type="number" step="0.01" min="0" defaultValue={(t[k] / 100).toFixed(2)} /></label>
      ))}
      <label>ჩართული<input name="active" type="checkbox" defaultChecked={t.active} /></label>
      <button className="btn">შენახვა</button>
    </form>
  );
}

const MONEY = ['debt_limit', 'wait_per_min', 'cancel_fee', 'vip_min_price']; // ბაზაში თეთრებში ინახება
function Settings({ settings, blocked, fees, addresses, tariffs, run }) {
  const submit = async (e) => {
    const f = formData(e);
    const money = Object.fromEntries(MONEY.map((k) => [k, tetri(f[k].replace(',', '.'))]));
    if (await run('/api/admin/manage', { action: 'settings', ...f, ...money })) alert('შენახულია');
  };
  const block = async (e) => {
    const f = formData(e), form = e.target;
    if (await run('/api/admin/manage', { action: 'block.add', ...f })) form.reset();
  };
  const field = (name, label, value = settings[name]) => (
    <label className="labelled">{label}<input name={name} defaultValue={value} /></label>
  );
  return (
    <>
      <h2>ტარიფები</h2>
      {tariffs.map((t) => <Tariff key={t.id} t={t} run={run} />)}
      <h2>ზოგადი</h2>
      <form className="box wide-box" onSubmit={submit}>
        {field('dispatcher_phone', 'დისპეტჩერის ნომერი (საიტზე გამოჩნდება)')}
        {field('company_name', 'ორგანიზაციის სახელი')}{field('company_id', 'საიდენტიფიკაციო კოდი')}
        {field('company_address', 'მისამართი')}{field('company_email', 'ელფოსტა')}
        <h3>საკომისიო</h3>
        {field('commission_percent', 'საკომისიო მძღოლისგან, % (0 = არ ირიცხება)')}
        {field('pay_hour', 'გადახდის ვადა: ყოველდღე ამ საათზე (0-23). გადაუხდელი ხაზიდან ვარდება')}
        {field('debt_limit', 'დამატებით: დაუყოვნებლივი ლიმიტი, ₾ (0 = არ არის)', String(tariffUnit(settings.debt_limit)))}
        <h3>ფასიანი ლოდინი და გაუქმება</h3>
        {field('wait_free_min', 'უფასო ლოდინი, წუთი')}
        {field('wait_per_min', 'ლოდინის ფასი წუთში, ₾ (0 = გამორთული)', String(tariffUnit(settings.wait_per_min)))}
        {field('cancel_fee', 'გაუქმების საფასური, ₾ (0 = გამორთული)', String(tariffUnit(settings.cancel_fee)))}
        {field('cancel_free_min', 'უფასო გაუქმება შეკვეთის აღებიდან, წუთი (მისვლის შემდეგ ყოველთვის ფასიანია)')}
        <h3>პიკის საათი</h3>
        {field('surge_windows', 'საათები და კოეფიციენტი, მაგ.: 08:00-10:00=1.3, 17:00-19:00=1.5')}
        {field('surge_now', 'კოეფიციენტი ახლა, ხელით (1 = არ არის, მაქს. 3)')}
        <h3>შეკვეთის მიბმა</h3>
        <label className="labelled">მძღოლზე მიბმა
          <select name="auto_assign" defaultValue={settings.auto_assign}>
            <option value="0">შეთავაზება ერთ მძღოლს, ის ადასტურებს</option>
            <option value="1">ავტომატურად მიბმა, დადასტურების გარეშე</option>
          </select>
        </label>
        {field('offer_seconds', 'რამდენი წამი აქვს მძღოლს მისაღებად')}
        {field('dispatch_radius_km', 'მძღოლის მაქსიმალური მანძილი მგზავრამდე, კმ (0 = ულიმიტო)')}
        {field('next_order_km', 'შემდეგი შეკვეთა, როცა დანიშნულებამდე დარჩა, კმ (0 = გამორთული)')}
        {field('max_active_orders', 'ერთი ნომრიდან ერთდროული მანქანები (1-5)')}
        {field('missed_limit', 'ზედიზედ რამდენი გამოტოვებული შეთავაზების შემდეგ ითიშება მძღოლი (0 = არ ითიშება)')}
        <p className="meta">შეკვეთა ერგება ყველაზე ახლო მძღოლს. რეიტინგი (ბოლო 100 შეფასება) მანძილს მაქსიმუმ 20%-ით „ამოკლებს“. უარის ან დროის გასვლის შემდეგ გადადის შემდეგზე.</p>
        <h3>VIP მძღოლები</h3>
        {field('vip_radius_km', 'VIP-ს უპირატესობა აქვს ამ მანძილის ფარგლებში, კმ (მაქს. 5; 0 = გამორთული)')}
        {field('vip_min_price', 'უპირატესობა მოქმედებს ამ ფასიდან, ₾ (0 = ყველა შეკვეთაზე)', String(tariffUnit(settings.vip_min_price)))}
        <button className="btn">შენახვა</button>
      </form>
      <h2>გადაუხდელი გაუქმების საფასურები</h2>
      {fees.length === 0 && <p className="meta">არ არის.</p>}
      {fees.map((f) => (
        <div className="tariffrow" key={f.id}><b>{f.phone}</b><span>{gel(f.amount)} · {f.at}{f.added ? ' · დამატებულია მიმდინარე შეკვეთას' : ''}</span>
          {!f.added && <button className="link" onClick={() => confirm('ჩამოვწეროთ?') && run('/api/admin/manage', { action: 'fee.forgive', id: f.id })}>ჩამოწერა</button>}</div>
      ))}
      <h2>მძღოლების ჩაწერილი მისამართები</h2>
      {addresses.length === 0 && <p className="meta">არ არის.</p>}
      {addresses.map((a) => (
        <div className="tariffrow" key={a.id}><b>{a.name}</b>
          <span>{a.city} · {a.driver} · <a href={`https://www.openstreetmap.org/?mlat=${a.lat}&mlon=${a.lon}#map=18/${a.lat}/${a.lon}`} target="_blank" rel="noreferrer">რუკაზე</a></span>
          <button className="link" onClick={() => confirm('წავშალოთ?') && run('/api/admin/manage', { action: 'address.delete', id: a.id })}>წაშლა</button></div>
      ))}
      <h2>დაბლოკილი ნომრები</h2>
      <form className="tariffrow" onSubmit={block}>
        <input name="phone" placeholder="5XX XX XX XX" aria-label="ნომერი" required /><input name="reason" placeholder="მიზეზი" aria-label="მიზეზი" />
        <button className="btn">დაბლოკვა</button>
      </form>
      {blocked.map((b) => (
        <div className="tariffrow" key={b.phone}><b>{b.phone}</b><span>{b.reason}</span>
          <button className="link" onClick={() => run('/api/admin/manage', { action: 'block.remove', phone: b.phone })}>განბლოკვა</button></div>
      ))}
    </>
  );
}

function Panel({ data, run, problem, tab, setTab, find, setFind, filter, setFilter }) {
  const extra = usePoll('/api/admin/data', 10_000);
  const { data: config } = usePoll('/api/config', 600_000);
  const { stats, drivers, tariffs } = data;
  const pending = stats.pending;
  // ცვლილების შემდეგ ორივე სია ახლდება.
  const save = async (url, body) => { const r = await run(url, body); extra.reload(); return r; };
  const x = extra.data;
  return (
    <main className="panel">
      <header><Logo /><button className="link" onClick={() => run('/api/admin/logout', {})}>გასვლა</button></header>
      {problem && <p className="error sticky" role="alert">{problem}</p>}
      <div className="stats">
        {[['აქტიური შეკვეთები', stats.active], ['ხაზზე მყოფი მძღოლები', stats.online], ['დღეს შესრულებული', stats.done], ['დღის ბრუნვა', gel(stats.turnover)], ['ვადაგადაცილებული მძღოლები', stats.unpaid]]
          .map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
      </div>
      <nav className="tabs">{TABS.map(([v, l]) => (
        <button key={v} aria-pressed={v === tab} onClick={() => { setTab(v); setFind(''); setFilter(''); }}>{l}{v === 'drivers' && (pending > 0 || stats.unpaid > 0) && <em>{pending + stats.unpaid}</em>}</button>
      ))}</nav>
      {(tab === 'orders' || tab === 'drivers') && (
        <input className="search" type="search" value={find} onChange={(e) => setFind(e.target.value)}
          placeholder={tab === 'orders' ? 'ძებნა: №, მგზავრი, ნომერი, მისამართი, მძღოლი' : 'ძებნა: სახელი, ნომერი, მანქანა, სახ. ნომერი, №'} aria-label="ძებნა" />
      )}
      {tab === 'orders' && <Orders config={config} data={data} run={save} />}
      {tab === 'new' && <NewOrder config={config} tariffs={tariffs} run={save} />}
      {tab === 'drivers' && <Drivers drivers={drivers} run={save} filter={filter} setFilter={setFilter} />}
      {tab === 'places' && x && <Places config={config} places={x.places} tariffs={tariffs} run={save} />}
      {tab === 'promos' && x && <Promos promos={x.promos} companies={x.companies} run={save} />}
      {tab === 'reports' && <Reports />}
      {tab === 'settings' && x && <Settings settings={x.settings} blocked={x.blocked} fees={x.fees} addresses={x.addresses} tariffs={tariffs} run={save} />}
    </main>
  );
}

export default function AdminPage() {
  const [find, setFind] = useState('');
  const [filter, setFilter] = useState('');
  const [tab, setTab] = useState('orders');
  const { data, error, reload } = usePoll(`/api/admin/overview?q=${encodeURIComponent(find)}&f=${filter}&t=${tab === 'drivers' ? 'drivers' : 'orders'}`, 5000);
  const [problem, setProblem] = useState('');
  const run = async (url, body) => {
    setProblem('');
    try { const r = await api(url, body); reload(); return r; } catch (e) { setProblem(e.message); reload(); return null; }
  };
  if (!data) {
    if (error?.status !== 401) return <main className="center"><Logo /><p>{error ? error.message : 'იტვირთება…'}</p></main>;
    return (
      <main className="center"><Logo />
        <form className="box" onSubmit={(e) => { run('/api/admin/login', { password: formData(e).password }); }}>
          <h1>ადმინ პანელი</h1>
          <input name="password" id="password" type="password" placeholder="პაროლი" aria-label="პაროლი" autoComplete="current-password" required />
          {problem && <p className="error" role="alert">{problem}</p>}
          <button className="btn">შესვლა</button>
        </form>
      </main>
    );
  }
  return <Panel data={data} run={run} problem={problem} tab={tab} setTab={setTab} find={find} setFind={setFind} filter={filter} setFilter={setFilter} />;
}
