'use client';
import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { api, gel, stamp, usePoll } from '@/lib/client';
import { CAN_SERVE, PARTS } from '@/lib/pricing';
import { EXTRAS } from '@/lib/extras';
import Extras from '@/components/Extras';
import { STATUS, CLASSES, KINDS, LEDGER, ACTIVE, Ico, Tag, Trip, Kv, Chips, Sheet, Empty, Loading, Money, formData, download } from './ui';
import Icon from '@/components/Icon';

export const AdminMap = dynamic(() => import('@/components/AdminMap'), { ssr: false, loading: () => <div className="map" /> });

// მძღოლის მიბმა ხელით: ჯერ შესაბამისი კლასის და ხაზზე მყოფები.
function Assign({ order, drivers, save }) {
  const free = drivers.filter((d) => d.status === 'approved' && !d.busy)
    .map((d) => ({ ...d, fits: CAN_SERVE[d.class].includes(order.tariff) }))
    .sort((a, b) => b.fits - a.fits || b.online - a.online);
  return (
    <select value="" aria-label={`მძღოლი შეკვეთისთვის ${order.id}`} onChange={(e) => {
      const id = Number(e.target.value), d = free.find((x) => x.id === id);
      if (!d) return;
      const warn = [!d.fits && 'მანქანის კლასი არ შეესაბამება შეკვეთას.', !d.online && 'მძღოლი ხაზზე არ არის.'].filter(Boolean);
      if (confirm([...warn, `მივაბათ მძღოლი ${d.name}?`].join('\n'))) save('/api/admin/manage', { action: 'order.assign', id: order.id, driver: id });
    }}>
      <option value="">მძღოლის მიბმა…</option>
      {free.map((d) => <option key={d.id} value={d.id}>{d.online ? '● ' : ''}{d.name} · {CLASSES[d.class]}{d.fits ? '' : ' ⚠'}</option>)}
    </select>
  );
}

export function OrderCard({ o, go, children }) {
  return (
    <div className={`acard order ${o.status}`}>
      <button className="aplain" onClick={() => go(`orders/${o.id}`)}>
        <span className="row"><span><b>№{o.id}</b> <small>{stamp(o.created_at)}</small></span><Tag status={o.status} /></span>
        <Trip from={o.from_label} to={o.to_label} stops={o.stops} />
        {o.scheduled_at && <small><Icon name="clock" size={14} /> {stamp(o.scheduled_at)}</small>}
        {o.extras?.length > 0 && <small><Extras list={o.extras} /></small>}
        {o.comment && <small><Icon name="chat" size={14} /> {o.comment}</small>}
        <span className="row"><small>{o.kind !== 'taxi' && <b>{KINDS[o.kind]} · </b>}{o.customer_name} · ID {o.uid} · {o.customer_phone}</small><b>{gel(o.price)}</b></span>
        <small>{o.driver_name ? `მძღოლი: ${o.driver_name}${o.queued && o.status === 'assigned' ? ' (შემდეგი რიგში)' : ''}`
          : o.status === 'searching' ? (o.offered_name ? `ეთავაზება: ${o.offered_name}` : 'თავისუფალ მძღოლს ველოდებით') : ''}
          {o.rating ? ` · ★${o.rating}` : ''}{o.cancelled_by === 'noshow' ? ' · მგზავრი არ გამოცხადდა' : ''}</small>
      </button>
      {children}
    </div>
  );
}

// დასრულებული და გაუქმებული: სერვერიდან, თარიღებით და გვერდებად.
function History({ state, find, go, version }) {
  const [days, setDays] = useState({ from: '', to: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const query = new URLSearchParams({ state, q: find, ...days }).toString();
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => api(`/api/admin/orders?${query}`)
      .then((d) => { if (!stale) { setData({ ...d, query }); setError(''); } })
      .catch((e) => !stale && setError(e.message)), 300);
    return () => { stale = true; clearTimeout(timer); };
  }, [query, version]);
  const more = async () => {
    const d = await api(`/api/admin/orders?${query}&before=${data.orders.at(-1).id}`).catch((e) => { setError(e.message); return null; });
    if (d) setData((old) => (old.query === query ? { ...d, query, orders: [...old.orders, ...d.orders] } : old));
  };
  const csv = async () => {
    const d = await api(`/api/admin/orders?${query}&all=1`).catch((e) => { setError(e.message); return null; });
    if (!d) return;
    download('orders.csv', ['№', 'დრო', 'სტატუსი', 'საიდან', 'სად', 'მგზავრი', 'ID', 'ნომერი', 'მძღოლი', 'ფასი ₾'],
      d.orders.map((o) => [o.id, stamp(o.created_at), STATUS[o.status], o.from_label, o.to_label, o.customer_name, o.uid, o.customer_phone, o.driver_name, (o.price / 100).toFixed(2)]));
    if (d.more) alert('ფაილში მხოლოდ ბოლო 2000 შეკვეთაა. შეამცირე თარიღების შუალედი.');
  };
  return (
    <>
      <div className="adates">
        <label>დან<input type="date" value={days.from} onChange={(e) => setDays({ ...days, from: e.target.value })} /></label>
        <label>მდე<input type="date" value={days.to} onChange={(e) => setDays({ ...days, to: e.target.value })} /></label>
      </div>
      {error && <p className="error">{error}</p>}
      {data?.query !== query ? <Loading /> : (
        <>
          <div className="row">
            <span className="meta">სულ {data.total.count} · შესრულდა {data.total.completed}{data.total.turnover != null && ` · ბრუნვა ${gel(data.total.turnover)}`}</span>
            {data.total.count > 0 && <button className="abtn" onClick={csv}><Icon name="download" size={16} /> CSV</button>}
          </div>
          {data.orders.length === 0 && <Empty>ასეთი შეკვეთა არ არის.</Empty>}
          <div className="alist">{data.orders.map((o) => <OrderCard key={o.id} o={o} go={go} />)}</div>
          {data.more && <button className="abtn wide" onClick={more}>მეტის ჩვენება</button>}
        </>
      )}
    </>
  );
}

export default function Orders({ data, save, go, find, setFind, version }) {
  const [state, setState] = useState('active');
  const live = data.orders.filter((o) => (state === 'scheduled' ? o.status === 'scheduled' : ACTIVE.includes(o.status)));
  const count = (list) => data.orders.filter((o) => list.includes(o.status)).length;
  return (
    <>
      <input className="asearch" type="search" value={find} onChange={(e) => setFind(e.target.value)}
        placeholder="ძებნა: №, მგზავრი, ნომერი, მისამართი, მძღოლი" aria-label="ძებნა" />
      <Chips label="შეკვეთების სახე" value={state} onChange={setState} options={[['active', 'აქტიური', count(ACTIVE)],
        ['scheduled', 'წინასწარი', count(['scheduled'])], ['completed', 'დასრულებული'], ['cancelled', 'გაუქმებული'], ['all', 'ყველა']]} />
      {state === 'active' || state === 'scheduled' ? (
        <>
          {live.length === 0 && <Empty>{find ? 'ვერ მოიძებნა. სცადე „ყველა“.' : 'ახლა შეკვეთა არ არის.'}</Empty>}
          <div className="alist">{live.map((o) => (
            <OrderCard key={o.id} o={o} go={go}>
              {o.status === 'searching' && <Assign order={o} drivers={data.drivers} save={save} />}
            </OrderCard>
          ))}</div>
        </>
      ) : <History state={state} find={find} go={go} version={version} />}
    </>
  );
}

export function OrderSheet({ id, data, config, admin, save, go, close, notify, repeat, version }) {
  const { data: d, error, reload } = usePoll(`/api/admin/orders/${id}`, 5000);
  useEffect(() => { reload(); }, [version]);
  const o = d?.order;
  const points = useMemo(() => (o ? [{ lat: o.from_lat, lon: o.from_lon, kind: 'from' }, ...o.stops.map((s) => ({ ...s, kind: 'stop' })),
    ...(o.kind === 'hourly' ? [] : [{ lat: o.to_lat, lon: o.to_lon, kind: 'to' }])] : []), [o?.from_lat, o?.from_lon, o?.to_lat, o?.to_lon]);
  const car = useMemo(() => (o?.driver_lat != null ? [{ name: o.driver_name, plate: o.plate, busy: false, lat: o.driver_lat, lon: o.driver_lon }] : []),
    [o?.driver_lat, o?.driver_lon]);
  const path = useMemo(() => d?.path ?? [], [JSON.stringify(d?.path)]);
  if (!o) return <Sheet title={`შეკვეთა №${id}`} onClose={close}>{error ? <p className="error">{error.message}</p> : <Loading />}</Sheet>;

  const link = () => `${location.origin}/order/${o.token}`;
  const show = () => window.prompt('მგზავრის ბმული', link());
  const copy = () => (navigator.clipboard ? navigator.clipboard.writeText(link()).then(() => notify('ბმული დაკოპირდა'), show) : show());
  const act = (question, url, body) => confirm(question) && save(url, body);
  const live = [...ACTIVE, 'scheduled'].includes(o.status);
  const steps = [['შეიქმნა', o.created_at], ['მძღოლმა აიღო', o.accepted_at], ['მძღოლი მივიდა', o.arrived_at],
    [o.status === 'completed' ? 'დასრულდა' : o.status === 'expired' ? 'ვადა გაუვიდა' : 'გაუქმდა', o.finished_at]].filter(([, at]) => at);
  const who = { passenger: 'მგზავრმა', admin: 'ადმინმა', noshow: 'მგზავრი არ გამოცხადდა' }[o.cancelled_by];
  return (
    <Sheet title={`შეკვეთა №${o.id}`} onClose={close}>
      <div className="row"><Tag status={o.status} /><b className="abig">{gel(o.price)}</b></div>
      <div className="amap"><AdminMap config={config} points={points} drivers={car} path={path} fit={`${o.id}-${path.length}`} /></div>
      <div className="acard">
        <Trip from={o.from_label} to={o.to_label} stops={o.stops} />
        {o.scheduled_at && <Kv k="დანიშნული დრო">{stamp(o.scheduled_at)}</Kv>}
        {o.extras?.length > 0 && <Kv k="ნიშნები"><Extras list={o.extras} /></Kv>}
        {o.comment && <Kv k="კომენტარი">{o.comment}</Kv>}
        {o.details.recipient && <Kv k="მიწოდება">{o.details.item} · {o.details.recipient} <a href={`tel:${o.details.recipientPhone}`}>{o.details.recipientPhone}</a></Kv>}
      </div>

      <div className="acard">
        <h3>მგზავრი</h3>
        <p className="who"><b>{o.customer_name}</b> {o.customer_phone} · ID {o.uid}</p>
        <div className="actions">
          <a className="abtn" href={`tel:${o.customer_phone}`}><Ico name="phone" /> დარეკვა</a>
          <a className="abtn" href={`sms:${o.customer_phone}?body=${encodeURIComponent(`Dash Taxi: თქვენი შეკვეთა ${link()}`)}`}>SMS ბმულით</a>
          <button className="abtn" onClick={copy}>ბმულის კოპირება</button>
          <button className="abtn" onClick={() => go(`passengers/${o.customer_phone}`)}>ისტორია</button>
        </div>
      </div>

      <div className="acard">
        <h3>მძღოლი</h3>
        {o.driver_id ? (
          <>
            <p className="who"><b>{o.driver_name}</b> {o.car} · {o.plate}{o.rating ? ` · მგზავრის შეფასება ★${o.rating}` : ''}</p>
            <div className="actions">
              <a className="abtn" href={`tel:${o.driver_phone}`}><Ico name="phone" /> დარეკვა</a>
              <button className="abtn" onClick={() => go(`drivers/${o.driver_id}`)}>ბარათი</button>
              {['assigned', 'arrived'].includes(o.status) && (
                <button className="abtn" onClick={() => act('მოვხსნათ მძღოლი? შეკვეთა სხვას მოეძებნება.', '/api/admin/manage', { action: 'order.release', id: o.id })}>მძღოლის მოხსნა</button>
              )}
            </div>
          </>
        ) : o.status === 'searching' ? (
          <>
            <p className="meta">{o.offered_name ? `ეთავაზება: ${o.offered_name}` : 'თავისუფალ მძღოლს ველოდებით'}{o.declines > 0 && ` · უარი/გამოტოვება: ${o.declines}`}</p>
            <Assign order={o} drivers={data.drivers} save={save} />
          </>
        ) : <p className="meta">მძღოლი არ ჰყოლია.</p>}
      </div>

      <div className="acard">
        <h3>ფასი</h3>
        <Kv k="ტარიფი">{o.tariff_name}{o.kind !== 'taxi' && ` · ${KINDS[o.kind]}`}</Kv>
        {o.kind === 'hourly' ? <Kv k="საათები">{o.details.hours}</Kv>
          : <Kv k="მანძილი">{(o.distance_m / 1000).toFixed(1)} კმ · {Math.round(o.duration_s / 60)} წთ</Kv>}
        {o.fare?.map(([key, amount]) => <Kv key={key} k={key === 'surge' ? `${PARTS[key]} ×${Number(o.surge.toFixed(2))}` : PARTS[key]}>{gel(amount)}</Kv>)}
        {!o.fare && o.surge > 1 && <Kv k="პიკის კოეფიციენტი">×{Number(o.surge.toFixed(2))}</Kv>}
        {o.wait_fee > 0 && <Kv k="ფასიანი ლოდინი">{gel(o.wait_fee)}</Kv>}
        {o.debt > 0 && <Kv k="წინა გაუქმების საფასური">{gel(o.debt)}</Kv>}
        {o.discount > 0 && <Kv k={`ფასდაკლება ${o.promo ?? ''}`}>−{gel(o.discount)}</Kv>}
        {o.company && <Kv k="ინვოისი">{o.company}</Kv>}
        <Kv k="გადასახდელი"><b>{gel(o.price)}</b></Kv>
        {d.money.map((m, i) => <Kv key={i} k={LEDGER[m.kind] ?? m.kind}><Money value={m.amount} signed /></Kv>)}
      </div>

      <div className="acard">
        <h3>ქრონოლოგია</h3>
        <ol className="atime">{steps.map(([label, at]) => <li key={label}><b>{label}</b><small>{stamp(at)}</small></li>)}</ol>
        {who && <p className="meta">გააუქმა: {who}</p>}
      </div>

      {d.messages.length > 0 && (
        <div className="acard chat">
          <h3>მიმოწერა</h3>
          <ul>{d.messages.map((m, i) => <li key={i} className={m.sender === 'driver' ? 'mine' : ''}>{m.body}<small>{m.sender === 'driver' ? 'მძღოლი' : 'მგზავრი'} · {stamp(m.created_at)}</small></li>)}</ul>
        </div>
      )}
      {d.reports.map((r) => (
        <div className="acard" key={r.id}><h3>საჩივარი {r.author === 'driver' ? 'მძღოლისგან' : 'მგზავრისგან'}</h3><p className="note">{r.body}</p>
          {r.resolved_at && <p className="meta">მოგვარებულია</p>}<button className="abtn" onClick={() => go(`complaints/${r.id}`)}>ჩათის გახსნა →</button></div>
      ))}

      <div className="actions">
        <button className="abtn" onClick={() => repeat(o)}>იგივე შეკვეთის გამეორება</button>
        {admin && o.status === 'ongoing' && (
          <button className="abtn dark" onClick={() => act(`დავასრულოთ №${o.id}? მოსაკრებელი ჩვეულებრივად დაირიცხება.`, '/api/admin/manage', { action: 'order.complete', id: o.id })}>მგზავრობის დასრულება</button>
        )}
        {live && <button className="abtn danger" onClick={() => act(`გავაუქმოთ №${o.id}?`, `/api/admin/orders/${o.id}`, {})}>შეკვეთის გაუქმება</button>}
      </div>
    </Sheet>
  );
}

function PlaceInput({ label, value, onChoose, onFocus }) {
  const [text, setText] = useState(value?.label || '');
  const [places, setPlaces] = useState([]);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (typing && !value) return;
    setTyping(false);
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
        onChange={(e) => { setText(e.target.value); if (value) { setTyping(true); onChoose(null); } }} />
      {places.length > 0 && <ul className="suggest">{places.map((p, i) => (
        <li key={i}><button type="button" onClick={() => { onChoose(p); setPlaces([]); }}>{p.label}</button></li>
      ))}</ul>}
    </div>
  );
}

// ტელეფონით მიღებული შეკვეთა. ნომრის ჩაწერისას ჩანს მგზავრის ძველი მარშრუტები.
export function NewOrder({ config, data, save, go, prefill, notify }) {
  const { tariffs } = data;
  const [from, setFrom] = useState(prefill?.from ?? null);
  const [to, setTo] = useState(prefill?.to ?? null);
  const [active, setActive] = useState('from');
  const [quote, setQuote] = useState(null);
  const [tariff, setTariff] = useState(prefill?.tariff ?? 'eco');
  const [time, setTime] = useState('');
  const [extras, setExtras] = useState(prefill?.extras ?? []);
  const [tel, setTel] = useState(prefill?.phone ?? '');
  const [name, setName] = useState(prefill?.name ?? '');
  const [known, setKnown] = useState(null);
  const digits = tel.replace(/\D/g, '').replace(/^995/, '');
  useEffect(() => {
    setKnown(null);
    if (!/^5\d{8}$/.test(digits)) return;
    let stale = false;
    api(`/api/admin/passengers?phone=${digits}`).then((p) => { if (stale) return; setKnown(p); setName((n) => n || p.name); }).catch(() => {});
    return () => { stale = true; };
  }, [digits]);
  useEffect(() => {
    setQuote(null);
    let stale = false;
    if (from && to) api('/api/quote', { from, to, scheduledAt: time ? new Date(time).toISOString() : null }).then((r) => !stale && setQuote(r)).catch(() => {});
    return () => { stale = true; };
  }, [from, to, time]);
  const points = useMemo(() => [from && { ...from, kind: 'from' }, to && { ...to, kind: 'to' }].filter(Boolean), [from, to]);
  const pick = async (p) => {
    const { label } = await api(`/api/reverse?lat=${p.lat}&lon=${p.lon}`).catch(() => ({}));
    if (!label) return;
    if (active === 'from') { setFrom({ ...p, label }); setActive('to'); } else setTo({ ...p, label });
  };
  // მგზავრის ხშირი/ბოლო მარშრუტები, განმეორებების გარეშე.
  const past = [...new Map((known?.list ?? []).filter((o) => o.kind === 'taxi' || o.kind === 'airport' || o.kind === 'intercity')
    .map((o) => [`${o.from_label}>${o.to_label}`, o])).values()].slice(0, 4);
  const submit = async (e) => {
    const f = formData(e);
    if (!from || !to) return alert('აირჩიე საიდან და სად');
    const r = await save('/api/admin/manage', { action: 'order.create', ...f, name, phone: tel, tariff, from, to, extras, scheduledAt: time ? new Date(time).toISOString() : null });
    if (r) { notify(`შეკვეთა №${r.id} შეიქმნა`); go(`orders/${r.id}`); }
  };
  return (
    <div className="asplit">
      <form className="acard aform" onSubmit={submit}>
        <input value={tel} onChange={(e) => setTel(e.target.value)} placeholder="ნომერი: 5XX XX XX XX" aria-label="ნომერი" inputMode="tel" required />
        {known && (
          <div className="known">
            {known.blocked && <p className="error">ეს ნომერი დაბლოკილია</p>}
            <p className="meta">ნაცნობი მგზავრი · ID {known.uid}: {known.orders} შეკვეთა, {known.cancelled} გაუქმება{known.note && ` · ${known.note}`}</p>
            {past.map((o) => (
              <button type="button" key={o.id} onClick={() => { setFrom({ lat: o.from_lat, lon: o.from_lon, label: o.from_label }); setTo({ lat: o.to_lat, lon: o.to_lon, label: o.to_label }); }}>
                {o.from_label} → {o.to_label}
              </button>
            ))}
          </div>
        )}
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="მგზავრის სახელი" aria-label="მგზავრის სახელი" required />
        <PlaceInput label="საიდან" value={from} onChoose={setFrom} onFocus={() => setActive('from')} />
        <PlaceInput label="სად" value={to} onChoose={setTo} onFocus={() => setActive('to')} />
        <select value={tariff} onChange={(e) => setTariff(e.target.value)} aria-label="ტარიფი">
          {tariffs.filter((t) => t.active).map((t) => {
            const q = quote?.tariffs.find((x) => x.id === t.id);
            return <option key={t.id} value={t.id}>{t.name}{q ? ` · ${gel(q.price)}${q.night ? ' (ღამის)' : ''}` : ''}</option>;
          })}
        </select>
        <div className="achips" role="group" aria-label="ნიშნები მძღოლისთვის">
          {EXTRAS.map(([id, , label, icon]) => (
            <button type="button" key={id} aria-pressed={extras.includes(id)}
              onClick={() => setExtras((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))}><Icon name={icon} size={16} />{label}</button>
          ))}
        </div>
        <input name="comment" placeholder="კომენტარი" aria-label="კომენტარი" />
        <label className="labelled">წინასწარი შეკვეთის დრო (არასავალდებულო)<input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <button className="btn">შეკვეთის შექმნა</button>
      </form>
      <div>
        <p className="meta">მისამართი აკრიფე ან რუკაზე დააჭირე.</p>
        <div className="amap tall"><AdminMap config={config} points={points} onPick={pick} /></div>
      </div>
    </div>
  );
}

// ცოცხალი რუკა: ხაზზე მყოფი მძღოლები და მომლოდინე შეკვეთები.
export function LiveMap({ data, config, go }) {
  const drivers = useMemo(() => data.drivers.filter((d) => d.online && d.lat != null), [data.drivers]);
  const points = useMemo(() => data.orders.filter((o) => o.status === 'searching' && o.from_lat != null)
    .map((o) => ({ id: o.id, lat: o.from_lat, lon: o.from_lon, kind: 'to' })), [data.orders]);
  return (
    <>
      <div className="alegend">
        <span><i className="free" />თავისუფალი {drivers.filter((d) => !d.busy).length}</span>
        <span><i className="busy" />დაკავებული {drivers.filter((d) => d.busy).length}</span>
        <span><i className="wait" />ელოდება მძღოლს {points.length}</span>
      </div>
      <div className="amap full">
        <AdminMap config={config} drivers={drivers} points={points} onDriver={(d) => go(`drivers/${d.id}`)} onPoint={(p) => go(`orders/${p.id}`)} />
      </div>
    </>
  );
}
