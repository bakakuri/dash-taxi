'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Logo from '@/components/Logo';
import AppLink from '@/components/AppLink';
import { DOCS } from '@/components/DriverDocs';
import { api, gel, usePoll, stamp } from '@/lib/client';
import { CAN_SERVE } from '@/lib/pricing';
import Earnings from '@/components/Earnings';
import StatChart from '@/components/StatChart';

const Map = dynamic(() => import('@/components/AdminMap'), { ssr: false, loading: () => <div className="map" /> });
const STATUS = { scheduled: 'წინასწარი', searching: 'ეძებს მძღოლს', assigned: 'გზაშია', arrived: 'ადგილზეა', ongoing: 'მგზავრობს',
  completed: 'დასრულდა', cancelled: 'გაუქმდა', expired: 'ვადა გაუვიდა', pending: 'ელოდება', approved: 'აქტიური', blocked: 'დაბლოკილი' };
const CLASSES = { eco: 'ეკონომი', comfort: 'კომფორტი', business: 'ბიზნესი', van: 'მინივენი' };
const KINDS = { taxi: 'ტაქსი', airport: 'აეროპორტი', intercity: 'ქალაქთაშორისი', delivery: 'მიწოდება', hourly: 'საათობრივი' };
const PLACE_KINDS = { village: 'სოფელი (ფიქსირებული ფასი)', city: 'ქალაქი', airport: 'აეროპორტი', landmark: 'ორიენტირი' };
const FIELDS = [['base', 'ჩაჯდომა'], ['per_km', '1 კმ'], ['per_min', '1 წთ'], ['min_price', 'მინიმუმი'], ['hourly', '1 საათი']];
const TABS = [['orders', 'შეკვეთები'], ['new', 'ახალი შეკვეთა'], ['drivers', 'მძღოლები'], ['complaints', 'საჩივრები'], ['rides', 'რეისები'],
  ['places', 'ადგილები'], ['promos', 'პრომო და კომპანიები'], ['stats', 'სტატისტიკა'], ['reports', 'ანგარიშები'], ['settings', 'პარამეტრები']];
const DISPATCHER_TABS = ['orders', 'new', 'drivers', 'complaints', 'rides'];
const REPORT_KINDS = { lost: 'დარჩენილი ნივთი', complaint: 'საჩივარი', other: 'სხვა' };
const RIDE_STATUS = { open: 'აქტიური', done: 'დასრულდა', cancelled: 'გაუქმდა' };
const WEEKDAYS = [['ორშ', 'ორშაბათი'], ['სამ', 'სამშაბათი'], ['ოთხ', 'ოთხშაბათი'], ['ხუთ', 'ხუთშაბათი'], ['პარ', 'პარასკევი'], ['შაბ', 'შაბათი'], ['კვ', 'კვირა']];
const tetri = (v) => Math.round(Number(v || 0) * 100);
const formData = (e) => { e.preventDefault(); return Object.fromEntries(new FormData(e.target)); };

// CSV Excel-ისთვის; ფორმულის მსგავსი ტექსტი ნეიტრალდება.
function download(name, head, rows) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replaceAll('"', '""')}"`; };
  const csv = [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  // Android აპში blob-ის ჩამოტვირთვა არ მუშაობს; ფაილს აპი ინახავს.
  if (window.DashAdmin) return window.DashAdmin.save(name, `\ufeff${csv}`);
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

function Drivers({ drivers, run, filter, setFilter, admin }) {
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
        {FILTERS.filter(([v]) => admin || v !== 'unpaid').map(([v, l]) => <button key={v} aria-pressed={v === filter} onClick={() => setFilter(v)}>{l}</button>)}
      </div>
      {!admin && (
        <div className="scroll"><table>
          <thead><tr><th>№</th><th>სახელი</th><th>ნომერი</th><th>მანქანა</th><th>★</th><th>სტატუსი</th></tr></thead>
          <tbody>{drivers.map((d) => (
            <tr key={d.id}>
              <td>{d.id}</td><td>{d.online && <span className="live" title="ხაზზეა" />}{d.name}{d.busy && <small> · დაკავებული</small>}</td>
              <td><a href={`tel:${d.phone}`}>{d.phone}</a></td><td>{d.car} · {d.plate} · {CLASSES[d.class]}</td>
              <td>{d.rating ?? '—'}</td><td><span className={`tag ${d.status}`}>{STATUS[d.status]}</span></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {admin && history && (
        <div className="box">
          <div className="row"><b>{history.name}: ნამუშევარი</b><button className="link" onClick={() => setHistory(null)}>დახურვა</button></div>
          <Earnings url={`/api/admin/drivers/${history.id}/earnings`} />
        </div>
      )}
      {admin && <div className="scroll"><table>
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
      </table></div>}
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

function Complaints({ reports, run }) {
  if (!reports.length) return <p className="meta">შეტყობინება არ არის.</p>;
  return reports.map((r) => (
    <div className="job" key={r.id}>
      <div className="row"><b>{REPORT_KINDS[r.kind]} · შეკვეთა №{r.order_id}</b>
        <span className={`tag ${r.resolved_at ? 'completed' : 'pending'}`}>{r.resolved_at ? 'მოგვარებული' : 'ახალი'}</span></div>
      <p className="note">{r.body}</p>
      <p className="meta">{stamp(r.created_at)} · {r.from_label} → {r.to_label}</p>
      <p className="meta">მგზავრი: {r.customer_name} <a href={`tel:${r.customer_phone}`}>{r.customer_phone}</a>
        {r.driver && <> · მძღოლი: {r.driver} <a href={`tel:${r.driver_phone}`}>{r.driver_phone}</a></>}</p>
      {!r.resolved_at && <button className="btn grey" onClick={() => run('/api/admin/manage', { action: 'report.resolve', id: r.id })}>მოგვარებულია</button>}
    </div>
  ));
}

function Rides({ rides, run }) {
  if (!rides.length) return <p className="meta">რეისი არ არის. რეისს მძღოლი აცხადებს თავისი კაბინეტის მენიუდან.</p>;
  return rides.map((r) => (
    <div className="job" key={r.id}>
      <div className="row"><b>{r.from_label} → {r.to_label}</b><span className={`tag ${r.status === 'done' ? 'completed' : ''}`}>{RIDE_STATUS[r.status]}</span></div>
      <p className="meta">{stamp(r.departs_at)} · {gel(r.price)} · დაჯავშნილი {r.bookings.reduce((n, b) => n + b.seats, 0)}/{r.seats}</p>
      <p className="meta">მძღოლი: {r.driver} <a href={`tel:${r.driver_phone}`}>{r.driver_phone}</a></p>
      {r.bookings.map((b, i) => <p className="meta" key={i}>{b.seats}× {b.name} <a href={`tel:${b.phone}`}>{b.phone}</a>{b.pickup && ` · ${b.pickup}`}</p>)}
      {r.status === 'open' && <button className="btn grey" onClick={() => confirm('გავაუქმოთ რეისი? მგზავრებს დაურეკე.') && run('/api/admin/manage', { action: 'ride.cancel', id: r.id })}>რეისის გაუქმება</button>}
    </div>
  ));
}

function Stats() {
  const { data } = usePoll('/api/admin/stats', 60_000);
  if (!data) return <p>იტვირთება…</p>;
  const s = data.totals, find = (list, key) => list.find((x) => x.key === key) ?? { orders: 0, unanswered: 0 };
  const hours = Array.from({ length: 24 }, (_, h) => ({ ...find(data.hours, h), label: String(h), full: `${String(h).padStart(2, '0')}:00-${String(h).padStart(2, '0')}:59` }));
  const week = WEEKDAYS.map(([label, full], i) => ({ ...find(data.weekdays, i + 1), label, full }));
  const tiles = [['შეკვეთები', s.total], ['შესრულდა', s.completed], ['უპასუხო', s.expired + s.left_waiting], ['მგზავრმა გააუქმა აღების შემდეგ', s.left_driver],
    ['არ გამოცხადდა', s.noshow], ['ადმინმა გააუქმა', s.by_admin], ['აღებამდე საშუალოდ', s.accept_seconds == null ? '—' : `${Math.floor(s.accept_seconds / 60)}:${String(s.accept_seconds % 60).padStart(2, '0')}`],
    ['რეისები / ადგილები', `${data.rides.rides} / ${data.rides.seats}`]];
  return (
    <>
      <h2>ბოლო 30 დღე</h2>
      <div className="stats">{tiles.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>
      <p className="meta">უპასუხო: მძღოლი ვერ მოიძებნა ({s.expired}) ან მგზავრმა აღებამდე გააუქმა ({s.left_waiting}).</p>
      <StatChart title="შეკვეთები საათების მიხედვით" rows={hours} every={3} />
      <StatChart title="შეკვეთები კვირის დღეების მიხედვით" rows={week} />
    </>
  );
}

const MONEY = ['debt_limit', 'wait_per_min', 'cancel_fee', 'vip_min_price']; // ბაზაში თეთრებში ინახება
function Settings({ settings, blocked, fees, addresses, staff, tariffs, run }) {
  const submit = async (e) => {
    const f = formData(e);
    const money = Object.fromEntries(MONEY.map((k) => [k, tetri(f[k].replace(',', '.'))]));
    if (await run('/api/admin/manage', { action: 'settings', ...f, ...money })) alert('შენახულია');
  };
  const block = async (e) => {
    const f = formData(e), form = e.target;
    if (await run('/api/admin/manage', { action: 'block.add', ...f })) form.reset();
  };
  const addStaff = async (e) => {
    const f = formData(e), form = e.target;
    if (await run('/api/admin/manage', { action: 'staff.save', ...f })) form.reset();
  };
  const field = (name, label, value = settings[name]) => (
    <label className="labelled">{label}<input name={name} defaultValue={value} /></label>
  );
  return (
    <>
      <p><a href="/poster" target="_blank" rel="noreferrer">🖨 დასაბეჭდი პოსტერები QR კოდით</a></p>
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
        {field('ride_commission_percent', 'საკომისიო ქალაქთაშორისი რეისის ადგილებიდან, % (0 = არ ირიცხება)')}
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
        {field('push_minutes', 'შეტყობინებებჩართული მძღოლი საიტის დახურვის შემდეგ რამდენ წუთს რჩება ხაზზე (0-60; 0 = არ რჩება)')}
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
      <h2>დისპეტჩერები</h2>
      <p className="meta">შედის ამავე გვერდზე სახელით და პაროლით: იღებს შეკვეთებს, აბამს მძღოლს, აუქმებს, ხედავს საჩივრებსა და რეისებს. პარამეტრები, ფული და დოკუმენტები მისთვის დახურულია. იგივე სახელით დამატება ცვლის პაროლს.</p>
      <form className="tariffrow" onSubmit={addStaff}>
        <input name="name" placeholder="სახელი" aria-label="დისპეტჩერის სახელი" required minLength={2} maxLength={40} />
        <input name="password" type="password" placeholder="პაროლი (მინ. 8)" aria-label="დისპეტჩერის პაროლი" autoComplete="new-password" required minLength={8} />
        <button className="btn">დამატება</button>
      </form>
      {staff.map((x) => (
        <div className="tariffrow" key={x.id}><b>{x.name}</b>
          <button className="link" onClick={() => confirm(`წავშალოთ ${x.name}?`) && run('/api/admin/manage', { action: 'staff.delete', id: x.id })}>წაშლა</button></div>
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
  const admin = data.role === 'admin';
  const tabs = admin ? TABS : TABS.filter(([v]) => DISPATCHER_TABS.includes(v));
  const current = tabs.some(([v]) => v === tab) ? tab : 'orders';
  const extra = usePoll(admin ? '/api/admin/data' : null, 10_000);
  const inbox = usePoll(current === 'complaints' || current === 'rides' ? '/api/admin/inbox' : null, 10_000);
  const { data: config } = usePoll('/api/config', 600_000);
  const { stats, drivers, tariffs } = data;
  // ცვლილების შემდეგ ყველა სია ახლდება.
  const save = async (url, body) => { const r = await run(url, body); extra.reload(); inbox.reload(); return r; };
  const x = extra.data;
  const badge = { drivers: admin ? stats.pending + stats.unpaid : 0, complaints: stats.reports };
  const tiles = [['აქტიური შეკვეთები', stats.active], ['ხაზზე მყოფი მძღოლები', stats.online], ['დღეს შესრულებული', stats.done],
    ...(admin ? [['დღის ბრუნვა', gel(stats.turnover)], ['ვადაგადაცილებული მძღოლები', stats.unpaid]] : [])];
  return (
    <main className="panel">
      <header><Logo />{data.staffName && <span>დისპეტჩერი<br />{data.staffName}</span>}<button className="link" onClick={() => run('/api/admin/logout', {})}>გასვლა</button></header>
      {problem && <p className="error sticky" role="alert">{problem}</p>}
      <div className="stats">{tiles.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>
      <nav className="tabs">{tabs.map(([v, l]) => (
        <button key={v} aria-pressed={v === current} onClick={() => { setTab(v); setFind(''); setFilter(''); }}>{l}{badge[v] > 0 && <em>{badge[v]}</em>}</button>
      ))}</nav>
      {(current === 'orders' || current === 'drivers') && (
        <input className="search" type="search" value={find} onChange={(e) => setFind(e.target.value)}
          placeholder={current === 'orders' ? 'ძებნა: №, მგზავრი, ნომერი, მისამართი, მძღოლი' : 'ძებნა: სახელი, ნომერი, მანქანა, სახ. ნომერი, №'} aria-label="ძებნა" />
      )}
      {current === 'orders' && <Orders config={config} data={data} run={save} />}
      {current === 'new' && <NewOrder config={config} tariffs={tariffs} run={save} />}
      {current === 'drivers' && <Drivers drivers={drivers} run={save} filter={filter} setFilter={setFilter} admin={admin} />}
      {current === 'complaints' && inbox.data && <Complaints reports={inbox.data.reports} run={save} />}
      {current === 'rides' && inbox.data && <Rides rides={inbox.data.rides} run={save} />}
      {current === 'places' && x && <Places config={config} places={x.places} tariffs={tariffs} run={save} />}
      {current === 'promos' && x && <Promos promos={x.promos} companies={x.companies} run={save} />}
      {current === 'stats' && <Stats />}
      {current === 'reports' && <Reports />}
      {current === 'settings' && x && <Settings settings={x.settings} blocked={x.blocked} fees={x.fees} addresses={x.addresses} staff={x.staff} tariffs={tariffs} run={save} />}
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
  // Android აპმა უნდა იცოდეს, შესულია თუ არა ადმინი, რომ ფონში შეტყობინებები მოიტანოს.
  useEffect(() => {
    if (data) window.DashAdmin?.setAlerts(true);
    else if (error?.status === 401) window.DashAdmin?.setAlerts(false);
  }, [!!data, error?.status]);
  if (!data) {
    if (error?.status !== 401) return <main className="center"><Logo /><p>{error ? error.message : 'იტვირთება…'}</p></main>;
    return (
      <main className="center"><Logo />
        <form className="box" onSubmit={(e) => { run('/api/admin/login', formData(e)); }}>
          <h1>ადმინ პანელი</h1>
          <input name="name" placeholder="სახელი (მხოლოდ დისპეტჩერისთვის)" aria-label="სახელი" autoComplete="username" maxLength={40} />
          <input name="password" id="password" type="password" placeholder="პაროლი" aria-label="პაროლი" autoComplete="current-password" required />
          {problem && <p className="error" role="alert">{problem}</p>}
          <button className="btn">შესვლა</button>
        </form>
        <AppLink href="/dashtaxi-admin.apk" />
      </main>
    );
  }
  return <Panel data={data} run={run} problem={problem} tab={tab} setTab={setTab} find={find} setFind={setFind} filter={filter} setFilter={setFilter} />;
}
