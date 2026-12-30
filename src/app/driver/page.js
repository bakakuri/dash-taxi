'use client';
import { useEffect, useRef, useState } from 'react';
import Logo from '@/components/Logo';
import { api, gel, usePoll } from '@/lib/client';

const CLASSES = [['eco', 'ეკონომი'], ['comfort', 'კომფორტი'], ['business', 'ბიზნესი'], ['van', 'მინივენი']];
const NEXT = { assigned: ['arrived', 'ადგილზე ვარ'], arrived: ['start', 'მგზავრობის დაწყება'], ongoing: ['complete', 'დასრულება'] };
const nav = (lat, lon) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=driving`;

function Auth({ onDone }) {
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const form = Object.fromEntries(new FormData(e.target));
    try {
      if (mode === 'register') {
        await api('/api/driver/register', form);
        setMode('login');
        setNote('განაცხადი მიღებულია. შედი და დაელოდე ადმინისტრატორის დადასტურებას.');
      } else { await api('/api/driver/login', form); onDone(); }
    } catch (err) { setError(err.message); }
  };
  return (
    <form className="box" onSubmit={submit}>
      <h1>{mode === 'login' ? 'მძღოლის შესვლა' : 'მძღოლის რეგისტრაცია'}</h1>
      {note && <p>{note}</p>}
      {mode === 'register' && <>
        <input name="name" id="name" placeholder="სახელი და გვარი" aria-label="სახელი და გვარი" required />
        <input name="car" id="car" placeholder="მანქანა (მარკა, მოდელი, ფერი)" aria-label="მანქანა" required />
        <input name="plate" id="plate" placeholder="სახელმწიფო ნომერი" aria-label="სახელმწიფო ნომერი" required />
        <select name="class" id="class" aria-label="მანქანის კლასი">{CLASSES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
      </>}
      <input name="phone" id="phone" placeholder="5XX XX XX XX" aria-label="მობილური" inputMode="tel" autoComplete="tel" required />
      <input name="password" id="password" type="password" placeholder="პაროლი (მინ. 8)" aria-label="პაროლი" required minLength={8}
        autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn">{mode === 'login' ? 'შესვლა' : 'განაცხადის გაგზავნა'}</button>
      <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
        {mode === 'login' ? 'ახალი მძღოლი ხარ? დარეგისტრირდი' : 'უკვე გაქვს ანგარიში? შესვლა'}
      </button>
    </form>
  );
}

export default function DriverPage() {
  const { data, error, reload } = usePoll('/api/driver/state');
  const [problem, setProblem] = useState('');
  const sent = useRef(0);
  const online = data?.me.online && data.me.status === 'approved';

  // ხაზზე ყოფნისას მდებარეობა იგზავნება არაუმეტეს 5 წამში ერთხელ.
  useEffect(() => {
    if (!online || !navigator.geolocation) return;
    let last = null;
    const send = () => { if (last) api('/api/driver/location', last).catch(() => {}); };
    const watch = navigator.geolocation.watchPosition((g) => {
      last = { lat: g.coords.latitude, lon: g.coords.longitude };
      if (Date.now() - sent.current > 5000) { sent.current = Date.now(); send(); }
    }, () => setProblem('ჩართე მდებარეობაზე წვდომა, რომ მგზავრმა გნახოს'), { enableHighAccuracy: true });
    const beat = setInterval(send, 30000);
    return () => { navigator.geolocation.clearWatch(watch); clearInterval(beat); };
  }, [online]);

  const run = async (url, body) => {
    setProblem('');
    try { await api(url, body); } catch (e) { setProblem(e.message); }
    reload();
  };

  if (!data) {
    if (error?.status === 401) return <main className="center"><Logo /><Auth onDone={reload} /></main>;
    return <main className="center"><Logo /><p>{error ? error.message : 'იტვირთება…'}</p></main>;
  }
  const { me, order, available, today } = data;
  return (
    <main className="panel narrow">
      <header><Logo /><button className="link" onClick={() => run('/api/driver/logout', {})}>გასვლა</button></header>
      <h1>{me.name}</h1>
      <p className="meta">{me.car} · {me.plate}</p>
      {me.status === 'pending' && <p className="notice">განაცხადი განიხილება. დადასტურების შემდეგ შეძლებ შეკვეთების მიღებას.</p>}
      {me.status === 'blocked' && <p className="notice">ანგარიში დაბლოკილია. დაუკავშირდი ადმინისტრატორს.</p>}
      {me.status === 'approved' && <>
        <button className={`btn ${me.online ? 'grey' : ''}`} onClick={() => run('/api/driver/location', { online: !me.online })}>
          {me.online ? 'ხაზიდან გასვლა' : 'ხაზზე ჩართვა'}
        </button>
        <p className="meta">დღეს: {today.count} მგზავრობა · {gel(today.sum)}</p>
        {problem && <p className="error" role="alert">{problem}</p>}
        {order && (
          <article className="job rise">
            <h2>{gel(order.price)} · {order.customer_name}</h2>
            <p>ასაყვანი: <a href={nav(order.from_lat, order.from_lon)} target="_blank" rel="noreferrer">{order.from_label}</a></p>
            <p>დანიშნულება: <a href={nav(order.to_lat, order.to_lon)} target="_blank" rel="noreferrer">{order.to_label}</a></p>
            <a className="btn dark" href={`tel:${order.customer_phone}`}>დარეკვა</a>
            <button className="btn" onClick={() => run(`/api/driver/orders/${order.id}`, { action: NEXT[order.status][0] })}>{NEXT[order.status][1]}</button>
            {order.status !== 'ongoing' && <button className="link" onClick={() => confirm('უარი ამ შეკვეთაზე?') && run(`/api/driver/orders/${order.id}`, { action: 'release' })}>შეკვეთაზე უარი</button>}
          </article>
        )}
        {!order && me.online && (available.length === 0 ? <p>ახალი შეკვეთა ჯერ არ არის.</p> : available.map((o) => (
          <article className="job rise" key={o.id}>
            <h2>{gel(o.price)} · {(o.distance_m / 1000).toFixed(1)} კმ</h2>
            <p>{o.from_label} → {o.to_label}</p>
            {o.away_km != null && <p className="meta">შენგან დაახლ. {o.away_km.toFixed(1)} კმ</p>}
            <button className="btn" onClick={() => run(`/api/driver/orders/${o.id}`, { action: 'accept' })}>აღება</button>
          </article>
        )))}
      </>}
    </main>
  );
}
