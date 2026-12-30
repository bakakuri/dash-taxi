'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { api, gel } from '@/lib/client';

const Map = dynamic(() => import('./Map'), { ssr: false, loading: () => <div className="map" /> });
const CARS = { eco: '/img/eco.webp', comfort: '/img/comfort.webp', business: '/img/business.webp', van: '/img/van.webp' };

function AddressField({ id, label, dot, value, onChoose, onFocus }) {
  const [text, setText] = useState('');
  const [places, setPlaces] = useState([]);
  const [open, setOpen] = useState(false);
  const timer = useRef();
  const seq = useRef(0);
  useEffect(() => { setText(value?.label || ''); }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const type = (v) => {
    setText(v);
    setOpen(true);
    if (value) onChoose(null);
    clearTimeout(timer.current);
    const n = ++seq.current;
    timer.current = setTimeout(async () => {
      if (v.trim().length < 3) return setPlaces([]);
      const r = await api(`/api/geocode?q=${encodeURIComponent(v)}`).catch(() => ({ places: [] }));
      if (n === seq.current) setPlaces(r.places);
    }, 350);
  };

  return (
    <div className="field">
      <label htmlFor={id}>
        <span className={`dot ${dot}`} aria-hidden="true" />
        <span className="fieldbody">
          <small>{label}</small>
          <input id={id} value={text} autoComplete="off" placeholder="მისამართი ან დააჭირე რუკას"
            onChange={(e) => type(e.target.value)} onFocus={onFocus}
            onBlur={() => setTimeout(() => setOpen(false), 200)} />
        </span>
      </label>
      {open && places.length > 0 && (
        <ul className="suggest">
          {places.map((p, i) => (
            <li key={i}><button type="button" onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onChoose(p); setText(p.label); setOpen(false); setPlaces([]); }}>{p.label}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function OrderSection() {
  const router = useRouter();
  const [config, setConfig] = useState(null);
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [active, setActive] = useState('from');
  const [trip, setTrip] = useState(null);
  const [tariff, setTariff] = useState('eco');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(null);

  useEffect(() => {
    api('/api/config').then(setConfig).catch((e) => setError(e.message));
    try {
      const me = JSON.parse(localStorage.getItem('dt_me') || '{}');
      setName(me.name || ''); setPhone(me.phone || '');
      setLast(localStorage.getItem('dt_order'));
    } catch { /* localStorage შეიძლება გამორთული იყოს */ }
  }, []);

  useEffect(() => {
    setTrip(null);
    if (!from || !to) return;
    let stale = false;
    setError('');
    api('/api/quote', { from, to }).then((t) => !stale && setTrip(t)).catch((e) => !stale && setError(e.message));
    return () => { stale = true; };
  }, [from, to]);

  const setPoint = async (which, p) => {
    const set = which === 'from' ? setFrom : setTo;
    const { label } = await api(`/api/reverse?lat=${p.lat}&lon=${p.lon}`).catch((e) => { setError(e.message); return {}; });
    if (label) { set({ ...p, label }); if (which === 'from') setActive('to'); }
  };

  const locate = () => {
    if (!navigator.geolocation) return setError('ბრაუზერი მდებარეობას ვერ განსაზღვრავს');
    navigator.geolocation.getCurrentPosition(
      (g) => setPoint('from', { lat: g.coords.latitude, lon: g.coords.longitude }),
      () => setError('მდებარეობაზე წვდომა ვერ მოხერხდა'),
      { enableHighAccuracy: true, timeout: 10000 });
  };

  const tariffs = trip?.tariffs || config?.tariffs || [];
  const current = tariffs.find((t) => t.id === tariff) || tariffs[0];

  const submit = async (e) => {
    e.preventDefault();
    if (!from || !to) return setError('აირჩიე საიდან და სად მიდიხარ (სიიდან ან რუკაზე)');
    setBusy(true); setError('');
    try {
      const { token } = await api('/api/orders', { from, to, tariff: current?.id, name, phone });
      try {
        localStorage.setItem('dt_me', JSON.stringify({ name, phone }));
        localStorage.setItem('dt_order', token);
      } catch { /* არ არის კრიტიკული */ }
      router.push(`/order/${token}`);
    } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <section className="hero" id="order">
      <Map tiles={config?.tiles} from={from} to={to} path={trip?.path} onPick={(p) => setPoint(active, p)} />
      {!from && !to && <img src="/img/hero-big.webp" alt="" className="herocar" />}
      <form className="card rise" onSubmit={submit}>
        <h1>ტაქსი ერთ წუთში</h1>
        {last && <a className="resume" href={`/order/${last}`}>ბოლო შეკვეთის ნახვა →</a>}
        <AddressField id="from" label="საიდან" dot="" value={from} onChoose={setFrom} onFocus={() => setActive('from')} />
        <AddressField id="to" label="სად" dot="gold" value={to} onChoose={setTo} onFocus={() => setActive('to')} />
        <button type="button" className="link" onClick={locate}>◎ ჩემი მდებარეობა</button>
        <div className="tariffs">
          {tariffs.map((t) => (
            <button type="button" key={t.id} aria-pressed={t.id === current?.id} onClick={() => setTariff(t.id)}>
              <img src={CARS[t.id] || CARS.eco} alt="" />
              <b>{t.name}</b>
              <span>{t.price ? gel(t.price) : '—'}</span>
            </button>
          ))}
        </div>
        {trip && (
          <p className="meta">
            {(trip.distanceM / 1000).toFixed(1)} კმ · დაახლ. {Math.max(1, Math.round(trip.durationS / 60))} წთ
            {trip.estimated && ' · მანძილი მიახლოებითია'}
          </p>
        )}
        <div className="two">
          <input id="name" placeholder="სახელი" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} autoComplete="given-name" aria-label="სახელი" />
          <input id="phone" placeholder="5XX XX XX XX" value={phone} onChange={(e) => setPhone(e.target.value)} required inputMode="tel" autoComplete="tel" aria-label="მობილური" />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn cta" disabled={busy}>
          {busy ? 'იგზავნება…' : `შეკვეთა${current?.price ? ` · ${gel(current.price)}` : ''}`}
        </button>
        <p className="meta">გადახდა ნაღდი ანგარიშსწორებით, მძღოლთან.</p>
      </form>
    </section>
  );
}
