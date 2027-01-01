'use client';
// ნაკლებად ხშირად საჭირო განყოფილებები.
import { useMemo, useState } from 'react';
import { gel, usePoll, stamp } from '@/lib/client';
import StatChart from '@/components/StatChart';
import { Empty, Loading, Tiles, formData, tetri } from './ui';
import { AdminMap } from './Orders';

const PLACE_KINDS = { village: 'სოფელი (ფიქსირებული ფასი)', city: 'ქალაქი', airport: 'აეროპორტი', landmark: 'ორიენტირი' };
const FIELDS = [['base', 'ჩაჯდომა'], ['per_km', '1 კმ'], ['per_min', '1 წთ'], ['min_price', 'მინიმუმი'], ['hourly', '1 საათი']];
const REPORT_KINDS = { lost: 'დარჩენილი ნივთი', complaint: 'საჩივარი', other: 'სხვა' };
const RIDE_STATUS = { open: 'აქტიური', done: 'დასრულდა', cancelled: 'გაუქმდა' };
const WEEKDAYS = [['ორშ', 'ორშაბათი'], ['სამ', 'სამშაბათი'], ['ოთხ', 'ოთხშაბათი'], ['ხუთ', 'ხუთშაბათი'], ['პარ', 'პარასკევი'], ['შაბ', 'შაბათი'], ['კვ', 'კვირა']];
const tariffUnit = (v) => Number(v || 0) / 100;

const Fold = ({ title, open, children }) => <details className="acard fold" open={open}><summary>{title}</summary><div>{children}</div></details>;

export function Places({ config, places, tariffs, run }) {
  const [point, setPoint] = useState(null);
  const [kind, setKind] = useState('village');
  const points = useMemo(() => (point ? [point] : []), [point]);
  const submit = async (e) => {
    const f = formData(e), form = e.target;
    if (!point) return alert('რუკაზე მონიშნე ადგილი');
    const prices = Object.fromEntries(tariffs.map((t) => [t.id, tetri(f[`price-${t.id}`])]));
    if (await run('/api/admin/manage', { action: 'place.save', kind, name: f.name, ...point, prices })) { form.reset(); setPoint(null); }
  };
  return (
    <>
      <div className="asplit">
        <form className="acard aform" onSubmit={submit}>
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
        <div className="amap tall"><AdminMap config={config} points={points} onPick={setPoint} /></div>
      </div>
      <div className="acard scroll"><table>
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

export function Promos({ promos, companies, run }) {
  const save = (action, map) => async (e) => {
    const f = formData(e), form = e.target;
    if (await run('/api/admin/manage', { action, ...f, ...map(f) })) form.reset();
  };
  return (
    <>
      <div className="acard">
      <h3>პრომო კოდები</h3>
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
      </div>
      <div className="acard">
      <h3>კორპორატიული კლიენტები</h3>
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
      </div>
    </>
  );
}

export function Complaints({ reports, run, go }) {
  if (!reports.length) return <Empty>შეტყობინება არ არის.</Empty>;
  return <div className="alist">{reports.map((r) => (
    <div className="acard" key={r.id}>
      <div className="row"><button className="link" onClick={() => go(`orders/${r.order_id}`)}><b>{REPORT_KINDS[r.kind]} · შეკვეთა №{r.order_id}</b></button>
        <span className={`tag ${r.resolved_at ? 'completed' : 'pending'}`}>{r.resolved_at ? 'მოგვარებული' : 'ახალი'}</span></div>
      <p className="note">{r.body}</p>
      <p className="meta">{stamp(r.created_at)} · {r.from_label} → {r.to_label}</p>
      <p className="meta">მგზავრი: {r.customer_name} <a href={`tel:${r.customer_phone}`}>{r.customer_phone}</a>
        {r.driver && <> · მძღოლი: {r.driver} <a href={`tel:${r.driver_phone}`}>{r.driver_phone}</a></>}</p>
      {!r.resolved_at && <button className="abtn" onClick={() => run('/api/admin/manage', { action: 'report.resolve', id: r.id })}>მოგვარებულია</button>}
    </div>
  ))}</div>;
}

export function Rides({ rides, run }) {
  if (!rides.length) return <Empty>რეისი არ არის. რეისს მძღოლი აცხადებს თავისი კაბინეტის მენიუდან.</Empty>;
  return <div className="alist">{rides.map((r) => (
    <div className="acard" key={r.id}>
      <div className="row"><b>{r.from_label} → {r.to_label}</b><span className={`tag ${r.status === 'done' ? 'completed' : ''}`}>{RIDE_STATUS[r.status]}</span></div>
      <p className="meta">{stamp(r.departs_at)} · {gel(r.price)} · დაჯავშნილი {r.bookings.reduce((n, b) => n + b.seats, 0)}/{r.seats}</p>
      <p className="meta">მძღოლი: {r.driver} <a href={`tel:${r.driver_phone}`}>{r.driver_phone}</a></p>
      {r.bookings.map((b, i) => <p className="meta" key={i}>{b.seats}× {b.name} <a href={`tel:${b.phone}`}>{b.phone}</a>{b.pickup && ` · ${b.pickup}`}</p>)}
      {r.status === 'open' && <button className="abtn" onClick={() => confirm('გავაუქმოთ რეისი? მგზავრებს დაურეკე.') && run('/api/admin/manage', { action: 'ride.cancel', id: r.id })}>რეისის გაუქმება</button>}
    </div>
  ))}</div>;
}

export function Stats() {
  const { data } = usePoll('/api/admin/stats', 60_000);
  if (!data) return <Loading />;
  const s = data.totals, find = (list, key) => list.find((x) => x.key === key) ?? { orders: 0, unanswered: 0 };
  const hours = Array.from({ length: 24 }, (_, h) => ({ ...find(data.hours, h), label: String(h), full: `${String(h).padStart(2, '0')}:00-${String(h).padStart(2, '0')}:59` }));
  const week = WEEKDAYS.map(([label, full], i) => ({ ...find(data.weekdays, i + 1), label, full }));
  const tiles = [['შეკვეთები', s.total], ['შესრულდა', s.completed], ['უპასუხო', s.expired + s.left_waiting], ['მგზავრმა გააუქმა აღების შემდეგ', s.left_driver],
    ['არ გამოცხადდა', s.noshow], ['ადმინმა გააუქმა', s.by_admin], ['აღებამდე საშუალოდ', s.accept_seconds == null ? '—' : `${Math.floor(s.accept_seconds / 60)}:${String(s.accept_seconds % 60).padStart(2, '0')}`],
    ['რეისები / ადგილები', `${data.rides.rides} / ${data.rides.seats}`]];
  return (
    <>
      <h2>ბოლო 30 დღე</h2>
      <Tiles items={tiles} />
      <p className="meta">უპასუხო: მძღოლი ვერ მოიძებნა ({s.expired}) ან მგზავრმა აღებამდე გააუქმა ({s.left_waiting}).</p>
      <div className="acard"><StatChart title="შეკვეთები საათების მიხედვით" rows={hours} every={3} /></div>
      <div className="acard"><StatChart title="შეკვეთები კვირის დღეების მიხედვით" rows={week} /></div>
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
export function Settings({ settings, blocked, fees, addresses, staff, tariffs, run }) {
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
      <p><a className="abtn" href="/poster" target="_blank" rel="noreferrer">🖨 დასაბეჭდი პოსტერები QR კოდით</a></p>
      <Fold title="ტარიფები">
      {tariffs.map((t) => <Tariff key={t.id} t={t} run={run} />)}
      </Fold>
      <form className="aform" onSubmit={submit}>
        <Fold title="კომპანიის მონაცემები" open>
        {field('dispatcher_phone', 'დისპეტჩერის ნომერი (საიტზე გამოჩნდება)')}
        {field('company_name', 'ორგანიზაციის სახელი')}{field('company_id', 'საიდენტიფიკაციო კოდი')}
        {field('company_address', 'მისამართი')}{field('company_email', 'ელფოსტა')}
        </Fold>
        <Fold title="საკომისიო">
        {field('commission_percent', 'საკომისიო მძღოლისგან, % (0 = არ ირიცხება)')}
        {field('pay_hour', 'გადახდის ვადა: ყოველდღე ამ საათზე (0-23). გადაუხდელი ხაზიდან ვარდება')}
        {field('debt_limit', 'დამატებით: დაუყოვნებლივი ლიმიტი, ₾ (0 = არ არის)', String(tariffUnit(settings.debt_limit)))}
        {field('ride_commission_percent', 'საკომისიო ქალაქთაშორისი რეისის ადგილებიდან, % (0 = არ ირიცხება)')}
        </Fold>
        <Fold title="ფასიანი ლოდინი და გაუქმება">
        {field('wait_free_min', 'უფასო ლოდინი, წუთი')}
        {field('wait_per_min', 'ლოდინის ფასი წუთში, ₾ (0 = გამორთული)', String(tariffUnit(settings.wait_per_min)))}
        {field('cancel_fee', 'გაუქმების საფასური, ₾ (0 = გამორთული)', String(tariffUnit(settings.cancel_fee)))}
        {field('cancel_free_min', 'უფასო გაუქმება შეკვეთის აღებიდან, წუთი (მისვლის შემდეგ ყოველთვის ფასიანია)')}
        </Fold>
        <Fold title="პიკის საათი">
        {field('surge_windows', 'საათები და კოეფიციენტი, მაგ.: 08:00-10:00=1.3, 17:00-19:00=1.5')}
        {field('surge_now', 'კოეფიციენტი ახლა, ხელით (1 = არ არის, მაქს. 3)')}
        </Fold>
        <Fold title="შეკვეთის მიბმა">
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
        </Fold>
        <Fold title="VIP მძღოლები">
        {field('vip_radius_km', 'VIP-ს უპირატესობა აქვს ამ მანძილის ფარგლებში, კმ (მაქს. 5; 0 = გამორთული)')}
        {field('vip_min_price', 'უპირატესობა მოქმედებს ამ ფასიდან, ₾ (0 = ყველა შეკვეთაზე)', String(tariffUnit(settings.vip_min_price)))}
        </Fold>
        <button className="btn">შენახვა</button>
      </form>
      <Fold title="გადაუხდელი გაუქმების საფასურები">
      {fees.length === 0 && <p className="meta">არ არის.</p>}
      {fees.map((f) => (
        <div className="tariffrow" key={f.id}><b>{f.phone}</b><span>{gel(f.amount)} · {f.at}{f.added ? ' · დამატებულია მიმდინარე შეკვეთას' : ''}</span>
          {!f.added && <button className="link" onClick={() => confirm('ჩამოვწეროთ?') && run('/api/admin/manage', { action: 'fee.forgive', id: f.id })}>ჩამოწერა</button>}</div>
      ))}
      </Fold>
      <Fold title="მძღოლების ჩაწერილი მისამართები">
      {addresses.length === 0 && <p className="meta">არ არის.</p>}
      {addresses.map((a) => (
        <div className="tariffrow" key={a.id}><b>{a.name}</b>
          <span>{a.city} · {a.driver} · <a href={`https://www.openstreetmap.org/?mlat=${a.lat}&mlon=${a.lon}#map=18/${a.lat}/${a.lon}`} target="_blank" rel="noreferrer">რუკაზე</a></span>
          <button className="link" onClick={() => confirm('წავშალოთ?') && run('/api/admin/manage', { action: 'address.delete', id: a.id })}>წაშლა</button></div>
      ))}
      </Fold>
      <Fold title="დისპეტჩერები">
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
      </Fold>
      <Fold title="დაბლოკილი ნომრები">
      <form className="tariffrow" onSubmit={block}>
        <input name="phone" placeholder="5XX XX XX XX" aria-label="ნომერი" required /><input name="reason" placeholder="მიზეზი" aria-label="მიზეზი" />
        <button className="btn">დაბლოკვა</button>
      </form>
      {blocked.map((b) => (
        <div className="tariffrow" key={b.phone}><b>{b.phone}</b><span>{b.reason}</span>
          <button className="link" onClick={() => run('/api/admin/manage', { action: 'block.remove', phone: b.phone })}>განბლოკვა</button></div>
      ))}
      </Fold>
    </>
  );
}
