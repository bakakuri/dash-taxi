'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Logo from '@/components/Logo';
import Swipe from '@/components/Swipe';
import { api, gel, usePoll } from '@/lib/client';
import './driver.css';

const Map = dynamic(() => import('@/components/DriverMap'), { ssr: false, loading: () => <div className="map" /> });
const CLASSES = [['eco', 'ეკონომი'], ['comfort', 'კომფორტი'], ['business', 'ბიზნესი'], ['van', 'მინივენი']];
const STEPS = {
  assigned: ['arrived', 'ადგილზე ვარ', 'მიდიხარ მგზავრთან'],
  arrived: ['start', 'მგზავრობის დაწყება', 'ელოდები მგზავრს'],
  ongoing: ['complete', 'დასრულება', 'მგზავრობა'],
};
const OFFER_SECONDS = 30;
const nav = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}&travelmode=driving`;
const km = (m) => `${(m / 1000).toFixed(1)} კმ`;

// მიმართულება ორ წერტილს შორის გრადუსებში; null, თუ მანქანა თითქმის არ განძრეულა.
function bearing(a, b) {
  const y = b.lat - a.lat, x = (b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(x, y) < 0.00005 ? null : (Math.atan2(x, y) * 180) / Math.PI;
}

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
  if (!data) {
    if (error?.status === 401) return <main className="center"><Logo /><Auth onDone={reload} /></main>;
    return <main className="center"><Logo /><p>{error ? error.message : 'იტვირთება…'}</p></main>;
  }
  if (data.me.status !== 'approved') {
    return (
      <main className="center"><Logo /><h1>{data.me.name}</h1>
        <p className="notice">{data.me.status === 'pending'
          ? 'განაცხადი განიხილება. დადასტურების შემდეგ შეძლებ შეკვეთების მიღებას.'
          : 'ანგარიში დაბლოკილია. დაუკავშირდი ადმინისტრატორს.'}</p>
        <button className="link" onClick={async () => { await api('/api/driver/logout', {}).catch(() => {}); reload(); }}>გასვლა</button>
      </main>
    );
  }
  return <DriverApp data={data} offline={error && error.message} reload={reload} />;
}

function DriverApp({ data, offline, reload }) {
  const { me, order, available, today, trips, rating } = data;
  const { data: config } = usePoll('/api/config', 600_000);
  const [problem, setProblem] = useState('');
  const [gps, setGps] = useState('');
  const [pos, setPos] = useState(null);
  const [leg, setLeg] = useState(null);
  const [skipped, setSkipped] = useState([]);
  const [done, setDone] = useState(null);
  const [menu, setMenu] = useState(false);
  const [view, setView] = useState(null);
  const [height, setHeight] = useState(200);
  const [tick, setTick] = useState(0);
  const sheet = useRef(null), sent = useRef(0), audio = useRef(null);
  const online = me.online;

  const offer = online && !order && !done ? available.find((o) => !skipped.includes(o.id)) : null;
  const job = order ?? offer;
  const toPickup = order?.status === 'assigned';
  const pickup = job && order?.status !== 'ongoing' ? { lat: job.from_lat, lon: job.from_lon } : null;
  const dest = job && !toPickup ? { lat: job.to_lat, lon: job.to_lon } : null;
  const target = toPickup ? pickup : dest;

  // ბრაუზერი ხმას მხოლოდ შეხების შემდეგ უშვებს.
  const unlock = () => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio.current ??= new Ctx();
    audio.current.resume();
  };

  // ხაზზე ყოფნისას მდებარეობა იგზავნება არაუმეტეს 5 წამში ერთხელ.
  useEffect(() => {
    if (!navigator.geolocation) return;
    let last = null;
    const send = () => { if (online && last) api('/api/driver/location', { lat: last.lat, lon: last.lon }).catch(() => {}); };
    const watch = navigator.geolocation.watchPosition((g) => {
      const next = { lat: g.coords.latitude, lon: g.coords.longitude };
      next.heading = g.coords.heading ?? (last && bearing(last, next)) ?? last?.heading ?? 0;
      last = next;
      setPos(next);
      setGps('');
      if (Date.now() - sent.current > 5000) { sent.current = Date.now(); send(); }
    }, () => setGps('ჩართე მდებარეობაზე წვდომა, რომ მგზავრმა გნახოს'), { enableHighAccuracy: true });
    const beat = setInterval(send, 30000);
    return () => { navigator.geolocation.clearWatch(watch); clearInterval(beat); };
  }, [online]);

  // ხაზზე ყოფნისას ეკრანი არ ქრება.
  useEffect(() => {
    if (!online || !navigator.wakeLock) return;
    let lock, stopped = false;
    const take = async () => {
      if (document.visibilityState !== 'visible') return;
      try { lock = await navigator.wakeLock.request('screen'); if (stopped) lock.release(); } catch {}
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => { stopped = true; document.removeEventListener('visibilitychange', take); lock?.release().catch(() => {}); };
  }, [online]);

  // ახალი შეთავაზება: ხმა, ვიბრაცია და უკუთვლა.
  useEffect(() => {
    if (!offer) return;
    const ring = () => {
      navigator.vibrate?.([300, 150, 300]);
      const a = audio.current;
      if (!a || a.state !== 'running') return;
      [880, 1320].forEach((f, i) => {
        const o = a.createOscillator(), g = a.createGain(), at = a.currentTime + i * 0.18;
        o.frequency.value = f;
        g.gain.setValueAtTime(0.35, at);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
        o.connect(g).connect(a.destination);
        o.start(at);
        o.stop(at + 0.17);
      });
    };
    ring();
    const again = setInterval(ring, 2500);
    const timeout = setTimeout(() => setSkipped((s) => [...s, offer.id]), OFFER_SECONDS * 1000);
    return () => { clearInterval(again); clearTimeout(timeout); };
  }, [offer?.id]);

  // მიმდინარე შეკვეთაზე მარშრუტს პერიოდულად ვაახლებთ.
  useEffect(() => {
    if (!order) return;
    const t = setInterval(() => setTick((n) => n + 1), 45_000);
    return () => clearInterval(t);
  }, [order?.id, order?.status]);

  // შეთავაზებაზე ჩანს მთელი მგზავრობა, აღების შემდეგ გზა მგზავრამდე, მგზავრობისას დანიშნულებამდე.
  const legKey = job ? `${job.id}:${order?.status ?? 'offer'}` : '';
  const hasPos = !!pos;
  useEffect(() => {
    if (!job) return;
    const a = toPickup || (order?.status === 'ongoing' && pos) ? pos : { lat: job.from_lat, lon: job.from_lon };
    if (!a) return;
    let live = true;
    api('/api/quote', { from: a, to: target }).then((r) => { if (live) setLeg({ key: legKey, ...r }); }).catch(() => {});
    return () => { live = false; };
  }, [legKey, hasPos, tick]);
  const route = leg && leg.key === legKey ? leg : null;

  useEffect(() => { setView(null); }, [legKey]);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setHeight(Math.round(e.target.offsetHeight)));
    ro.observe(sheet.current);
    return () => ro.disconnect();
  }, []);

  const run = async (url, body) => {
    setProblem('');
    try { await api(url, body); return true; } catch (e) { setProblem(e.message); return false; } finally { reload(); }
  };
  const act = (action) => run(`/api/driver/orders/${order.id}`, { action });
  const step = async () => {
    const summary = { price: order.price, name: order.customer_name };
    if (await act(STEPS[order.status][0]) && order.status === 'ongoing') setDone(summary);
  };
  const toggle = () => { unlock(); setSkipped([]); run('/api/driver/location', { online: !online }); };
  const release = async () => {
    if (!confirm('უარი ამ შეკვეთაზე?')) return;
    setSkipped((s) => [...s, order.id]);
    await act('release');
  };
  const logout = async () => {
    if (online) await run('/api/driver/location', { online: false });
    await run('/api/driver/logout', {});
  };

  return (
    <main className="drive" onPointerDown={unlock}>
      <div className="drive-map">
        <Map tiles={config?.tiles} me={pos} from={pickup} to={dest} path={route?.path}
          view={view ?? (offer ? 'overview' : 'follow')} bottom={height} onDrag={() => setView('free')} />
      </div>

      <div className="drive-top">
        <button className="round" onClick={() => setMenu(true)} aria-label="მენიუ">☰</button>
        <button className="earn" onClick={() => setMenu(true)}><b>{gel(today.sum)}</b><small>დღეს · {today.count} მგზავრობა</small></button>
        <span className={`round state ${online ? 'on' : ''}`} title={online ? 'ხაზზე' : 'ხაზგარეშე'}>★ {rating?.toFixed(1) ?? '—'}</span>
      </div>

      <div className="drive-bottom">
        <div className="drive-tools">
          {pickup && <button className="round" onClick={() => setView('overview')} aria-label="მთელი მარშრუტი">⤢</button>}
          <button className="round" onClick={() => setView('follow')} aria-label="ჩემი მდებარეობა">◎</button>
        </div>
        <section className="drive-sheet" ref={sheet}>
          {offline && <p className="banner" role="alert">კავშირი წყდება: {offline}</p>}
          {gps && <p className="banner" role="alert">{gps}</p>}
          {problem && <p className="error" role="alert">{problem}</p>}

          {done ? (
            <div className="rise center-text">
              <p className="meta">მგზავრობა დასრულდა · {done.name}</p>
              <p className="price">{gel(done.price)}</p>
              <p className="meta">აიღე ნაღდი ფული მგზავრისგან</p>
              <button className="btn" onClick={() => setDone(null)}>გასაგებია</button>
            </div>
          ) : order ? (
            <div key={order.status} className="rise">
              <div className="row">
                <div>
                  <h2>{STEPS[order.status][2]}</h2>
                  <p className="meta">{route ? `${Math.max(1, Math.round(route.durationS / 60))} წთ · ${km(route.distanceM)}` : km(order.distance_m)}</p>
                </div>
                <b className="price small">{gel(order.price)}</b>
              </div>
              <p className="address">{order.status === 'ongoing' ? order.to_label : order.from_label}</p>
              <div className="actions">
                <a href={nav(order.status === 'ongoing' ? dest : { lat: order.from_lat, lon: order.from_lon })} target="_blank" rel="noreferrer"><i>➤</i>ნავიგატორი</a>
                <a href={`tel:${order.customer_phone}`}><i>✆</i>{order.customer_name}</a>
                {order.status !== 'ongoing' && <button onClick={release}><i>✕</i>უარი</button>}
              </div>
              <Swipe key={order.status} label={STEPS[order.status][1]} onConfirm={step} />
            </div>
          ) : offer ? (
            <div key={offer.id} className="rise">
              <div className="countdown"><i style={{ animationDuration: `${OFFER_SECONDS}s` }} /></div>
              <div className="row">
                <p className="price">{gel(offer.price)}</p>
                <span className="chip">{CLASSES.find(([v]) => v === offer.tariff)?.[1]} · ნაღდი</span>
              </div>
              <ul className="way">
                <li><b>{offer.from_label}</b><small>{offer.away_km == null ? 'ასაყვანი' : `შენგან ${offer.away_km.toFixed(1)} კმ`}</small></li>
                <li><b>{offer.to_label}</b><small>მგზავრობა {km(offer.distance_m)}</small></li>
              </ul>
              <button className="btn accept" onClick={() => run(`/api/driver/orders/${offer.id}`, { action: 'accept' })}>მიღება</button>
              <button className="link wide" onClick={() => setSkipped((s) => [...s, offer.id])}>გამოტოვება</button>
            </div>
          ) : online ? (
            <div className="center-text">
              <div className="seek" aria-hidden="true"><i /></div>
              <h2>ვეძებთ შეკვეთებს</h2>
              <p className="meta">არ დახურო ეს გვერდი</p>
              {available.length > 0 && <button className="link wide" onClick={() => setSkipped([])}>გამოტოვებული შეკვეთები ({available.length})</button>}
              <button className="btn grey" onClick={toggle}>ხაზიდან გასვლა</button>
            </div>
          ) : (
            <div className="center-text">
              <h2>ხაზგარეშე ხარ</h2>
              <p className="meta">ჩაირთე, რომ შეკვეთები მიიღო</p>
              <button className="btn go cta" onClick={toggle}>ხაზზე ჩართვა</button>
            </div>
          )}
        </section>
      </div>

      {menu && (
        <div className="drawer" onClick={() => setMenu(false)}>
          <aside onClick={(e) => e.stopPropagation()}>
            <button className="round" onClick={() => setMenu(false)} aria-label="დახურვა">✕</button>
            <h2>{me.name}</h2>
            <p className="meta">{me.car} · {me.plate} · {CLASSES.find(([v]) => v === me.class)?.[1]}</p>
            <div className="tiles">
              <div><small>დღეს</small><b>{gel(today.sum)}</b></div>
              <div><small>მგზავრობა</small><b>{today.count}</b></div>
              <div><small>რეიტინგი</small><b>{rating?.toFixed(2) ?? '—'}</b></div>
            </div>
            <h3>ბოლო მგზავრობები</h3>
            {trips.length === 0 ? <p className="meta">ჯერ არ არის.</p> : (
              <ul className="trips">{trips.map((t) => (
                <li key={t.id}><div><b>{t.from_label} → {t.to_label}</b><small>{t.at}</small></div><span>{gel(t.price)}</span></li>
              ))}</ul>
            )}
            <button className="link" onClick={logout} disabled={!!order}>ანგარიშიდან გასვლა</button>
          </aside>
        </div>
      )}
    </main>
  );
}
