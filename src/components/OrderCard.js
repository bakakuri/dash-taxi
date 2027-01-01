'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { api, gel, usePoll } from '@/lib/client';
import { useT } from '@/lib/i18n';
import { useMe } from '@/lib/me';

const Map = dynamic(() => import('./Map'), { ssr: false, loading: () => <div className="map" /> });
const CARS = { eco: '/img/eco.webp', comfort: '/img/comfort.webp', business: '/img/business.webp', van: '/img/van.webp' };
const SERVICES = [['taxi', 'ტაქსი'], ['airport', 'აეროპორტი'], ['intercity', 'ქალაქთაშორისი'], ['delivery', 'მიწოდება'], ['hourly', 'საათობრივი']];
const PLACE_KIND = { taxi: 'village', airport: 'airport', intercity: 'city', delivery: 'village' };
const stored = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* არ არის კრიტიკული */ } };

function AddressField({ id, label, dot, value, onChoose, onFocus, onRemove, onPicked, onType, action, autoFocus, t }) {
  const [text, setText] = useState('');
  const [places, setPlaces] = useState([]);
  const [open, setOpen] = useState(false);
  const timer = useRef();
  const seq = useRef(0);
  const typing = useRef(false);
  // აკრეფისას არჩეული მისამართი უქმდება, აკრეფილი ტექსტი კი რჩება.
  useEffect(() => {
    if (typing.current && !value) return;
    typing.current = false;
    setText(value?.label || '');
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const type = (v) => {
    onType?.();
    setText(v);
    setOpen(true);
    if (value) { typing.current = true; onChoose(null); }
    clearTimeout(timer.current);
    const n = ++seq.current;
    timer.current = setTimeout(async () => {
      if (v.trim().length < 2) return setPlaces([]);
      const r = await api(`/api/geocode?q=${encodeURIComponent(v)}`).catch(() => ({ places: [] }));
      if (n === seq.current) setPlaces(r.places);
    }, 350);
  };

  return (
    <div className="field" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <label htmlFor={id}>
        <span className={`dot ${dot}`} aria-hidden="true" />
        <span className="fieldbody">
          <small>{label}</small>
          <input id={id} value={text} autoComplete="off" placeholder={t('მისამართი ან დააჭირე რუკას')}
            autoFocus={autoFocus} onChange={(e) => type(e.target.value)} onFocus={(e) => { e.target.select(); onFocus?.(); }} />
        </span>
        {action}
        {onRemove && <button type="button" className="remove" onClick={onRemove} aria-label={t('წაშლა')}>✕</button>}
      </label>
      {open && places.length > 0 && (
        <ul className="suggest">
          {places.map((p, i) => (
            <li key={i}><button type="button" onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onChoose(p); setText(p.label); setOpen(false); setPlaces([]); onPicked?.(); }}>{p.label}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

// app: Android აპის ეკრანი — რუკა და ქვედა პანელი, გვერდის გადახვევის გარეშე. children რუკაზე ჩანს (მენიუ).
export default function OrderSection({ app = false, children }) {
  const router = useRouter();
  const { t } = useT();
  const { data: config } = usePoll('/api/config', 600_000);
  const [places, setPlaces] = useState([]);
  const [kind, setKind] = useState('taxi');
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [stops, setStops] = useState([]);
  const [active, setActive] = useState('from');
  const [trip, setTrip] = useState(null);
  const [tariff, setTariff] = useState('eco');
  const [requote, setRequote] = useState(0);
  const [debt, setDebt] = useState(0);
  const [form, setForm] = useState({ name: '', phone: '', pin: '', recipient: '', recipientPhone: '', item: '', comment: '', when: '', promo: '', companyCode: '' });
  const [hours, setHours] = useState(2);
  const [more, setMore] = useState(false);
  const [saved, setSaved] = useState([]);
  const [near, setNear] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(null);
  const [search, setSearch] = useState(false); // აპში: მისამართის აკრეფის ეკრანი
  const [running, setRunning] = useState(false);
  const [options, setOptions] = useState(false); // აპში: „⋯“ ფანჯარა
  const [pickWhen, setPickWhen] = useState(false); // აპში: „მოგვიანებით“ ფანჯარა
  const [newStop, setNewStop] = useState('');
  const [weak, setWeak] = useState(false); // GPS-ის სიზუსტე დაბალია
  const gpsRun = useRef(null);
  const stopGps = () => { gpsRun.current?.(); gpsRun.current = null; setWeak(false); };
  // აპში „საიდან“ GPS-ით ივსება: რამდენიმე წამს ვუსმენთ და ყველაზე ზუსტ წერტილს ვიღებთ.
  const followGps = (asked) => {
    if (!navigator.geolocation) return asked && setError('ბრაუზერი მდებარეობას ვერ განსაზღვრავს');
    stopGps();
    let best = Infinity, n = 0, alive = true;
    const watch = navigator.geolocation.watchPosition(async (g) => {
      const { latitude: lat, longitude: lon, accuracy } = g.coords;
      if (accuracy > best * 0.7) return; // მხოლოდ შესამჩნევად უკეთესი
      best = accuracy;
      if (accuracy <= 30) navigator.geolocation.clearWatch(watch);
      const mine = ++n;
      const { label } = await api(`/api/reverse?lat=${lat}&lon=${lon}`).catch(() => ({}));
      if (!alive || mine !== n || !label) return;
      setFrom({ lat, lon, label });
      setActive((a) => (a === 'from' ? 'to' : a));
      setWeak(accuracy > 150);
      setError('');
    }, () => { if (asked && alive) setError('მდებარეობაზე წვდომა ვერ მოხერხდა'); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    const end = setTimeout(() => navigator.geolocation.clearWatch(watch), 15000);
    gpsRun.current = () => { alive = false; clearTimeout(end); navigator.geolocation.clearWatch(watch); };
  };
  useEffect(() => () => gpsRun.current?.(), []);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const { me, reload: reloadMe } = useMe();
  // შესულს სახელი და ნომერი ანგარიშიდან ევსება.
  useEffect(() => { if (me) setForm((f) => ({ ...f, name: me.name, phone: me.phone.replace('+995', '') })); }, [me?.uid]);
  const hourly = kind === 'hourly';

  useEffect(() => {
    api('/api/places').then((r) => setPlaces(r.places)).catch(() => {});
    const me = stored('dt_me', {});
    setForm((f) => ({ ...f, name: me.name || '', phone: me.phone || '', companyCode: me.companyCode || '' }));
    // დამახსოვრებული კომპანიის კოდი ხილული უნდა იყოს, თორემ შეკვეთა შეუმჩნევლად ინვოისზე წავა.
    if (me.companyCode) setMore(true);
    setSaved(stored('dt_places', []));
    try { setLast(localStorage.getItem('dt_order')); } catch { /* გამორთულია */ }
    const params = new URLSearchParams(window.location.search);
    const s = params.get('s');
    if (s === 'corporate') setMore(true);
    else if (SERVICES.some(([v]) => v === s)) setKind(s);
    // „გაიმეორე“: წინა შეკვეთის მისამართები და ტარიფი; ფასი თავიდან ითვლება.
    const again = params.get('repeat');
    if (app && !again) followGps(false);
    if (again) api(`/api/orders/${encodeURIComponent(again)}`).then((o) => {
      setKind(o.kind);
      setFrom({ lat: o.from_lat, lon: o.from_lon, label: o.from_label });
      if (o.kind === 'hourly') setHours(Number(o.hours) || 2);
      else {
        setTo({ lat: o.to_lat, lon: o.to_lon, label: o.to_label });
        setStops(o.stops.map((point, i) => ({ id: `stop${i}`, point })));
      }
      setTariff(o.tariff);
      setActive('to');
      if (o.comment) { setForm((f) => ({ ...f, comment: o.comment })); setMore(true); }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!app || !last) return;
    api(`/api/orders/${last}`).then((o) => setRunning(['scheduled', 'searching', 'assigned', 'arrived', 'ongoing'].includes(o.status))).catch(() => {});
  }, [app, last]);
  // ტელეფონის „უკან“ ძებნის ეკრანს ხურავს და არა აპს.
  useEffect(() => {
    const back = () => { document.activeElement?.blur(); setSearch(false); };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  const openSearch = () => {
    if (!app || search) return;
    window.history.pushState({ dtSearch: true }, '');
    setSearch(true);
  };
  const closeSearch = () => {
    if (!search) return;
    document.activeElement?.blur();
    setSearch(false);
    window.history.back();
  };

  const filled = useMemo(() => stops.filter((s) => s.point).map((s) => s.point), [stops]);
  const ready = from && (hourly || to);

  useEffect(() => {
    setTrip(null);
    if (!ready) return;
    let stale = false, retry;
    setError('');
    const timer = setTimeout(() => {
      api('/api/quote', { kind, from, to, stops: filled, hours, promo: form.promo.trim(), scheduledAt: form.when ? new Date(form.when).toISOString() : null })
        .then((r) => !stale && setTrip(r))
        .catch((e) => {
          if (stale) return;
          setError(e.message);
          if (!e.status) retry = setTimeout(() => setRequote((n) => n + 1), 4000); // კავშირი გაწყდა
        });
    }, 300);
    return () => { stale = true; clearTimeout(timer); clearTimeout(retry); };
  }, [kind, from, to, filled, hours, form.promo, form.when, requote]);
  useEffect(() => { setDebt(0); }, [form.phone, form.companyCode, form.when]);
  // ჩანართზე დაბრუნებისას ფასი თავიდან ითვლება: ადმინმა შეიძლება შეცვალა ან ღამე დაიწყო.
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && setRequote((n) => n + 1);
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);

  // ახლომახლო თავისუფალი მანქანები
  useEffect(() => {
    setNear(null);
    if (!from) return;
    let stale = false;
    const load = () => api(`/api/nearby?lat=${from.lat}&lon=${from.lon}`).then((r) => !stale && setNear(r)).catch(() => {});
    load();
    const timer = setInterval(load, 10_000);
    return () => { stale = true; clearInterval(timer); };
  }, [from]);

  const setStop = (id, point) => setStops((list) => list.map((s) => (s.id === id ? { ...s, point } : s)));
  const assign = (which, p) => {
    if (which === 'from') { setFrom(p); if (p) setActive('to'); } else if (which === 'to') setTo(p); else setStop(which, p);
  };
  const setPoint = async (which, p) => {
    const { label } = await api(`/api/reverse?lat=${p.lat}&lon=${p.lon}`).catch((e) => { setError(e.message); return {}; });
    if (label) assign(which, { ...p, label });
  };
  const locate = () => {
    if (!navigator.geolocation) return setError('ბრაუზერი მდებარეობას ვერ განსაზღვრავს');
    navigator.geolocation.getCurrentPosition(
      (g) => setPoint('from', { lat: g.coords.latitude, lon: g.coords.longitude }),
      () => setError('მდებარეობაზე წვდომა ვერ მოხერხდა'),
      { enableHighAccuracy: true, timeout: 10000 });
  };
  const savePlace = () => {
    const point = active === 'from' ? from : active === 'to' ? to : stops.find((s) => s.id === active)?.point;
    const name = point && window.prompt(t('რა სახელით შევინახო?'), '')?.trim().slice(0, 20);
    if (!name) return;
    const next = [{ name, lat: point.lat, lon: point.lon, label: point.label }, ...saved.filter((s) => s.name !== name)].slice(0, 6);
    setSaved(next); store('dt_places', next);
  };
  const forget = (name) => { const next = saved.filter((s) => s.name !== name); setSaved(next); store('dt_places', next); };

  const tariffs = trip?.tariffs || config?.tariffs || [];
  const current = tariffs.find((x) => x.id === tariff) || tariffs[0];
  const chips = places.filter((p) => p.kind === PLACE_KIND[kind]);

  const submit = async (e) => {
    e.preventDefault();
    // აპში ღილაკი მისამართების გარეშეც ჩანს: აკლია ველი — იმას ვხსნით.
    if (app && !ready) return document.getElementById(from ? 'to' : 'from')?.focus();
    if (!ready) return setError('აირჩიე საიდან და სად მიდიხარ (სიიდან ან რუკაზე)');
    if (!hourly && stops.some((s) => !s.point)) return setError('აირჩიე გაჩერება სიიდან ან წაშალე');
    setBusy(true); setError('');
    try {
      const { pin, ...data } = form;
      // პირველ შეკვეთაზე რეგისტრაცია (ან შესვლა) აქვე ხდება.
      if (me === null) {
        await api('/api/passenger', { name: form.name, phone: form.phone, pin });
        await reloadMe();
      }
      const { token } = await api('/api/orders', {
        ...data, ...(app && me && { name: form.name || me.name, phone: form.phone || me.phone }), kind, from, to, stops: filled, hours, tariff: current?.id, expectedPrice: current?.price, acceptDebt: debt,
        scheduledAt: form.when ? new Date(form.when).toISOString() : null,
      });
      store('dt_me', { name: form.name, phone: form.phone, companyCode: form.companyCode });
      store('dt_orders', [{ token, at: Date.now(), from: from.label, to: hourly ? '' : to.label }, ...stored('dt_orders', [])].slice(0, 30));
      try { localStorage.setItem('dt_order', token); } catch { /* გამორთულია */ }
      router.push(`/order/${token}`);
    } catch (err) {
      if (app && err.status === 401) return window.location.reload(); // ანგარიშიდან გამოსულია
      if (err.data?.debt) setDebt(err.data.debt);
      if (err.status === 409) { setRequote((n) => n + 1); setTimeout(() => setError(err.message), 800); }
      setError(err.message); setBusy(false);
    }
  };

  const services = (
    <>
      <div className="services" role="group" aria-label={t('სერვისები')}>
        {SERVICES.map(([v, label]) => (
          <button type="button" key={v} aria-pressed={v === kind}
            onClick={() => { setKind(v); if (v === 'airport') setMore(true); }}>{t(label)}</button>
        ))}
      </div>
    </>
  );
  const addresses = (
    <>
      <AddressField t={t} id="from" label={t('საიდან')} dot="" value={from} onChoose={setFrom} onPicked={closeSearch} onFocus={() => { setActive('from'); openSearch(); }} />
      {!hourly && stops.map((s) => (
        <AddressField t={t} key={s.id} id={s.id} label={t('გაჩერება')} dot="mid" value={s.point}
          onChoose={(p) => setStop(s.id, p)} onPicked={closeSearch} onFocus={() => { setActive(s.id); openSearch(); }}
          onRemove={() => { setStops((list) => list.filter((x) => x.id !== s.id)); setActive('to'); }} />
      ))}
      {!hourly && <AddressField t={t} id="to" label={t('სად')} dot="gold" value={to} onChoose={setTo} onPicked={closeSearch} onFocus={() => { setActive('to'); openSearch(); }} />}
    </>
  );
  const chipRow = (
    <>
      {(saved.length > 0 || (!hourly && chips.length > 0)) && (
        <div className="chips">
          {saved.map((p) => (
            <span key={p.name} className="chipgroup">
              <button type="button" onClick={() => { assign(active, p); closeSearch(); }}>★ {p.name}</button>
              <button type="button" onClick={() => forget(p.name)} aria-label={`${t('წაშლა')}: ${p.name}`}>✕</button>
            </span>
          ))}
          {!hourly && chips.map((p) => <button type="button" key={p.id} onClick={() => { setTo({ lat: p.lat, lon: p.lon, label: p.name }); closeSearch(); }}>{p.name}</button>)}
        </div>
      )}
    </>
  );
  const hoursField = (
    <>
      {hourly && (
        <label className="labelled">{t('რამდენი საათით')}
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((h) => <option key={h} value={h}>{h} {t('საათი')}</option>)}
          </select>
        </label>
      )}
    </>
  );
  const tariffRow = (
    <>
      <div className="tariffs">
        {tariffs.map((x) => (
          <button type="button" key={x.id} aria-pressed={x.id === current?.id} onClick={() => setTariff(x.id)}>
            <img src={CARS[x.id] || CARS.eco} alt="" />
            <b>{t(x.name)}</b>
            <span>{x.price != null ? gel(x.price) : hourly ? (x.hourly ? gel(x.hourly * hours) : '—')
              : x.min_price != null ? t('{x}-დან').replace('{x}', gel(Math.max(x.base, x.min_price)).replace('.00', '')) : '—'}</span>
            {x.discount > 0 && <s>{gel(x.full)}</s>}
          </button>
        ))}
      </div>
    </>
  );
  const deliveryFields = (
    <>
      {kind === 'delivery' && <>
        <div className="two">
          <input placeholder={t('მიმღების სახელი')} aria-label={t('მიმღების სახელი')} value={form.recipient} onChange={set('recipient')} required maxLength={40} />
          <input placeholder={t('მიმღების ნომერი')} aria-label={t('მიმღების ნომერი')} value={form.recipientPhone} onChange={set('recipientPhone')} required inputMode="tel" />
        </div>
        <input placeholder={t('რა იგზავნება')} aria-label={t('რა იგზავნება')} value={form.item} onChange={set('item')} required maxLength={100} />
      </>}
    </>
  );
  const extras = (
    <>
        <input placeholder={t('კომენტარი მძღოლს')} aria-label={t('კომენტარი მძღოლს')} value={form.comment} onChange={set('comment')} maxLength={200} />
        <label className="labelled">{t('წინასწარ, დროის მითითებით')}
          <input type="datetime-local" value={form.when} onChange={set('when')} />
        </label>
        <div className="two">
          <input placeholder={t('პრომო კოდი')} aria-label={t('პრომო კოდი')} value={form.promo} onChange={set('promo')} maxLength={20} />
          <input placeholder={t('კომპანიის კოდი')} aria-label={t('კომპანიის კოდი')} value={form.companyCode} onChange={set('companyCode')} maxLength={20} />
        </div>
        {trip?.promoInvalid && <p className="error">{t('პრომო კოდი არ მოქმედებს')}</p>}
    </>
  );
  const contacts = (
    <>
      <div className="two">
        <input id="name" placeholder={t('სახელი')} aria-label={t('სახელი')} value={form.name} onChange={set('name')} required maxLength={40} autoComplete="given-name" />
        <input id="phone" placeholder="5XX XX XX XX" aria-label="mobile" value={form.phone} onChange={set('phone')} required inputMode="tel" autoComplete="tel" />
      </div>
      {me === null && <input id="pin" type="password" inputMode="numeric" pattern="[0-9]{4,6}" maxLength={6} required autoComplete="off"
        value={form.pin} onChange={set('pin')} placeholder={t('კოდი: მოიფიქრე 4 ციფრი')} aria-label={t('კოდი (4 ციფრი)')} />}
    </>
  );
  const orderButton = (
    <>
      <button className="btn cta" disabled={busy || (!!ready && current?.price == null)}>
        {busy ? t('იგზავნება…') : `${t('შეკვეთა')}${ready && current?.price != null ? ` · ${gel(current.price + debt)}` : ''}`}
      </button>
    </>
  );
  const map = (
    <Map config={config} from={from} to={hourly ? null : to} stops={filled} cars={near?.cars} plain={app}
      path={trip?.path?.length ? trip.path : null} onPick={(p) => { if (active === 'from') stopGps(); setPoint(active, p); }} />
  );

  if (app) {
    // „მოგვიანებით“: ტელეფონის დროით, input-ის ფორმატში.
    const local = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    const chooseWhen = (ms) => { setForm((f) => ({ ...f, when: ms ? local(ms) : '' })); setPickWhen(false); };
    const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.getTime(); };
    const when = form.when && `${form.when.slice(8, 10)}.${form.when.slice(5, 7)} ${form.when.slice(11, 16)}`;
    const addStop = () => {
      const id = `stop${Date.now()}`;
      setStops((l) => [...l, { id, point: null }]);
      setActive(id); setNewStop(id);
    };
    const focus = (which) => () => { setActive(which); openSearch(); };
    const close = (set) => (e) => e.target === e.currentTarget && set(false);
    return (
      <section className={`appscreen${search ? ' searching' : ''}`} id="order">
        <div className="appmap">{map}{children}</div>
        <form className="appsheet" onSubmit={submit} onKeyDown={(e) => e.key === 'Enter' && e.target.tagName === 'INPUT' && e.preventDefault()}>
          <div className="appbody">
            {search && <button type="button" className="link onmap" onClick={closeSearch}>← {t('რუკაზე არჩევა')}</button>}
            {!search && running && <a className="resume" href={`/order/${last}`}>{t('ბოლო შეკვეთის ნახვა')} →</a>}
            {!search && !ready && services}
            <AddressField t={t} id="from" label={t('საიდან')} dot="" value={from} onChoose={setFrom} onType={stopGps}
              onPicked={() => { stopGps(); closeSearch(); }} onFocus={focus('from')}
              action={<button type="button" className="gps" onMouseDown={(e) => e.preventDefault()}
                onClick={() => { closeSearch(); followGps(true); }} aria-label={t('ჩემი მდებარეობა')}>◎</button>} />
            {!search && weak && <p className="meta">{t('GPS სუსტია, შეამოწმე მისამართი')}</p>}
            {!hourly && stops.map((s) => (
              <AddressField t={t} key={s.id} id={s.id} label={t('გაჩერება')} dot="mid" value={s.point} autoFocus={s.id === newStop}
                onChoose={(p) => setStop(s.id, p)} onPicked={closeSearch} onFocus={focus(s.id)}
                onRemove={() => { setStops((list) => list.filter((x) => x.id !== s.id)); setActive('to'); closeSearch(); }} />
            ))}
            {!search && <div className="pills">
              {!hourly && stops.length < 3 && <button type="button" className="pill" onClick={addStop}>+ {t('გაჩერება')}</button>}
              <button type="button" className={`pill${when ? ' on' : ''}`} onClick={() => setPickWhen(true)}>🕑 {when || t('მოგვიანებით')}</button>
            </div>}
            {!hourly && <AddressField t={t} id="to" label={t('სად')} dot="gold" value={to} onChoose={setTo} onPicked={closeSearch} onFocus={focus('to')} />}
            {search && chipRow}
            {!search && <>
              {hoursField}
              {tariffRow}
              {ready && <>
                <p className="meta">
                  {trip && !hourly && `${(trip.distanceM / 1000).toFixed(1)} ${t('კმ')} · ${Math.max(1, Math.round(trip.durationS / 60))} ${t('წთ')} · `}
                  {near && (near.eta ? `${t('უახლოესი მანქანა')} ~${near.eta} ${t('წთ')}` : t('თავისუფალი მანქანა ახლოს ჯერ არ ჩანს'))}
                </p>
                {current?.surge > 1 && <p className="meta"><b>{t('პიკის საათი')} ×{Number(current.surge.toFixed(2))}</b></p>}
                {current?.night > 0 && <p className="meta"><b>🌙 {t('ღამის ნამატი')} +{gel(current.night)}</b></p>}
                {debt > 0 && <p className="error">{t('წინა გაუქმების საფასური')}: +{gel(debt)}</p>}
                {deliveryFields}
              </>}
            </>}
          </div>
          {!search && <div className="appfoot">
            {(error || trip?.promoInvalid) && <p className="error" role="alert">{t(error || 'პრომო კოდი არ მოქმედებს')}</p>}
            <div className="orderrow">
              {/* ჯამი ღილაკზე მხოლოდ დათვლის შემდეგ ჩნდება. */}
              <button className="btn cta" disabled={busy || (!!ready && current?.price == null)}>
                {busy ? t('იგზავნება…') : ready && !trip && !error ? t('ფასი ითვლება…')
                  : `${t('შეკვეთა')}${ready && current?.price != null ? ` · ${gel(current.price + debt)}` : ''}`}
              </button>
              <button type="button" className={`moreopt${form.comment || form.promo || form.companyCode ? ' on' : ''}`}
                onClick={() => setOptions(true)} aria-label={t('დამატებით')}>⋯</button>
            </div>
          </div>}
        </form>

        {pickWhen && (
          <div className="optsheet" onClick={close(setPickWhen)}>
            <div>
              <h3>{t('როდის?')}</h3>
              <div className="pills">
                {[[30, '30 წუთში'], [60, '1 საათში'], [120, '2 საათში']].map(([min, label]) => (
                  <button type="button" className="pill" key={min} onClick={() => chooseWhen(Date.now() + min * 60_000)}>{t(label)}</button>
                ))}
                <button type="button" className="pill" onClick={() => chooseWhen(tomorrow())}>{t('ხვალ 08:00')}</button>
              </div>
              <input type="datetime-local" aria-label={t('წინასწარ, დროის მითითებით')} value={form.when} onChange={set('when')}
                min={local(Date.now() + 25 * 60_000)} max={local(Date.now() + 14 * 86400_000)} />
              <button type="button" className="btn" onClick={() => setPickWhen(false)}>{t('მზადაა')}</button>
              {form.when && <button type="button" className="btn grey" onClick={() => chooseWhen(null)}>{t('ახლავე')}</button>}
            </div>
          </div>
        )}
        {options && (
          <div className="optsheet" onClick={close(setOptions)}>
            <div>
              <h3>{t('დამატებით')}</h3>
              <input placeholder={t('კომენტარი მძღოლს')} aria-label={t('კომენტარი მძღოლს')} value={form.comment} onChange={set('comment')} maxLength={200} />
              <div className="two">
                <input placeholder={t('პრომო კოდი')} aria-label={t('პრომო კოდი')} value={form.promo} onChange={set('promo')} maxLength={20} />
                <input placeholder={t('კომპანიის კოდი')} aria-label={t('კომპანიის კოდი')} value={form.companyCode} onChange={set('companyCode')} maxLength={20} />
              </div>
              {trip?.promoInvalid && <p className="error">{t('პრომო კოდი არ მოქმედებს')}</p>}
              <p className="meta">{t('სხვისთვის იძახებ? შეცვალე სახელი და ნომერი.')}</p>
              <div className="two">
                <input placeholder={t('სახელი')} aria-label={t('სახელი')} value={form.name} onChange={set('name')} maxLength={40} />
                <input placeholder="5XX XX XX XX" aria-label="mobile" value={form.phone} onChange={set('phone')} inputMode="tel" />
              </div>
              {!hourly && <div className="tools">
                <button type="button" className="link" onClick={() => { stopGps(); setFrom(to); setTo(from); }}>⇅ {t('ადგილების შეცვლა')}</button>
                {(from || to) && <button type="button" className="link" onClick={savePlace}>★ {t('შენახვა')}</button>}
              </div>}
              <button type="button" className="btn" onClick={() => setOptions(false)}>{t('მზადაა')}</button>
            </div>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="hero" id="order">
      {map}
      {!from && !to && <img src="/img/hero-big.webp" alt="" className="herocar" />}
      <form className="card rise" onSubmit={submit}>
        <h1>{t('ტაქსი ერთ წუთში')}</h1>
        {services}
        {last && <a className="resume" href={`/order/${last}`}>{t('ბოლო შეკვეთის ნახვა')} →</a>}

        {addresses}
        <div className="tools">
          <button type="button" className="link" onClick={locate}>◎ {t('ჩემი მდებარეობა')}</button>
          {!hourly && <>
            {stops.length < 3 && <button type="button" className="link" onClick={() => setStops((l) => [...l, { id: `stop${Date.now()}`, point: null }])}>+ {t('გაჩერების დამატება')}</button>}
            <button type="button" className="link" onClick={() => { setFrom(to); setTo(from); }}>⇅ {t('ადგილების შეცვლა')}</button>
          </>}
          {(from || to) && <button type="button" className="link" onClick={savePlace}>★ {t('შენახვა')}</button>}
        </div>

        {chipRow}
        {hoursField}
        {tariffRow}
        {trip && !hourly && (
          <p className="meta">
            {(trip.distanceM / 1000).toFixed(1)} {t('კმ')} · {Math.max(1, Math.round(trip.durationS / 60))} {t('წთ')}
            {current?.fixed && ` · ${t('ფიქსირებული ფასი')}`}
            {trip.estimated && ` · ${t('მანძილი მიახლოებითია')}`}
          </p>
        )}
        {current?.surge > 1 && <p className="meta"><b>{t('პიკის საათი')} ×{Number(current.surge.toFixed(2))}</b></p>}
        {current?.night > 0 && <p className="meta"><b>🌙 {t('ღამის ნამატი')} +{gel(current.night)}</b></p>}
        {debt > 0 && <p className="error">{t('წინა გაუქმების საფასური')}: +{gel(debt)}</p>}
        {near && <p className="meta">{near.eta ? <><span className="live" />{t('უახლოესი მანქანა')} ~{near.eta} {t('წთ')}</> : t('თავისუფალი მანქანა ახლოს ჯერ არ ჩანს')}</p>}

        {deliveryFields}
        <button type="button" className="link" aria-expanded={more} onClick={() => setMore(!more)}>{more ? '−' : '+'} {t('დამატებით')}</button>
        {more && <>
          {extras}
        </>}

        {contacts}
        {me === null && <p className="meta">{t('კოდით სხვა ტელეფონიდანაც შეხვალ.')}</p>}
        {error && <p className="error" role="alert">{t(error)}</p>}
        {/* ფასის დათვლამდე შეკვეთა არ იგზავნება: მგზავრს ფასი ნანახი უნდა ჰქონდეს. */}
        {orderButton}
        {config?.dispatcher && <a className="btn grey" href={`tel:${config.dispatcher}`}>✆ {t('დარეკე დისპეტჩერს')}</a>}
        <p className="meta">{t('გადახდა ნაღდი ანგარიშსწორებით, მძღოლთან.')} <a href="/history">{t('ჩემი შეკვეთები')}</a></p>
      </form>
    </section>
  );
}
