'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Logo from '@/components/Logo';
import Swipe from '@/components/Swipe';
import Chat from '@/components/Chat';
import Icon from '@/components/Icon';
import { ChatScreen, PersonCard } from '@/components/trip';
import DriverSupport from '@/components/DriverSupport';
import DriverDocs from '@/components/DriverDocs';
import DriverRegister, { CarRequest } from '@/components/DriverRegister';
import { CLASS_NAMES, docsFor } from '@/lib/classes';
import { CAN_SERVE, accepts } from '@/lib/pricing';
import Earnings from '@/components/Earnings';
import NavSearch from '@/components/NavSearch';
import DriverRides from '@/components/DriverRides';
import PushButton from '@/components/PushButton';
import InstallPrompt from '@/components/InstallPrompt';
import AppLink from '@/components/AppLink';
import { api, gel, usePoll, stamp } from '@/lib/client';
import { dueText } from '@/lib/due';
import { meters, ARRIVE_M, inGeorgia } from '@/lib/nav';
import './driver.css';
import Extras from '@/components/Extras';

const Navigator = dynamic(() => import('@/components/Navigator'), { ssr: false });
const Map = dynamic(() => import('@/components/DriverMap'), { ssr: false, loading: () => <div className="map" /> });
const STEPS = {
  assigned: ['arrived', 'ადგილზე ვარ', 'მიდიხარ მგზავრთან'],
  arrived: ['start', 'მგზავრობის დაწყება', 'ელოდები მგზავრს'],
  ongoing: ['complete', 'დასრულება', 'მგზავრობა'],
};
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const KINDS = { airport: 'აეროპორტი', intercity: 'ქალაქთაშორისი', delivery: 'მიწოდება', hourly: 'საათობრივი' };
const km = (m) => `${(m / 1000).toFixed(1)} კმ`;
const size = (o) => (o.kind === 'hourly' ? o.details.hours && `${o.details.hours} საათი` : km(o.distance_m));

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
    try { await api('/api/driver/login', Object.fromEntries(new FormData(e.target))); onDone(); }
    catch (err) { setError(err.message); }
  };
  const swap = (next, text = '') => { setMode(next); setNote(text); setError(''); };
  if (mode === 'register') {
    return (
      <>
        <DriverRegister onDone={onDone} onLogin={(text) => swap('login', text)} />
        <button type="button" className="link" onClick={() => swap('login')}>უკვე გაქვს ანგარიში? შესვლა</button>
      </>
    );
  }
  return (
    <form className="box" onSubmit={submit}>
      <h1>მძღოლის შესვლა</h1>
      {note && <p>{note}</p>}
      <input name="phone" id="phone" placeholder="5XX XX XX XX" aria-label="მობილური" inputMode="tel" autoComplete="tel" required />
      <input name="password" id="password" type="password" placeholder="პაროლი (მინ. 8)" aria-label="პაროლი" required minLength={8} autoComplete="current-password" />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn">შესვლა</button>
      <button type="button" className="link" onClick={() => swap('register')}>ახალი მძღოლი ხარ? დარეგისტრირდი</button>
    </form>
  );
}

export default function DriverPage() {
  const { data, error, reload } = usePoll('/api/driver/state');
  if (!data) {
    if (error?.status === 401) return <main className="center"><Logo /><Auth onDone={reload} /><AppLink href="/dashtaxi-driver.apk" /><InstallPrompt /></main>;
    return <main className="center"><Logo /><p>{error ? error.message : 'იტვირთება…'}</p></main>;
  }
  if (data.me.status !== 'approved' && !data.order) {
    const request = data.request, rejected = request?.status === 'rejected';
    const wanted = request?.status === 'pending' ? request.class : data.me.class;
    return (
      <main className="center"><Logo /><h1>{data.me.name}</h1>
        <p className="notice">{data.me.status !== 'pending' ? 'ანგარიში დაბლოკილია. დაუკავშირდი ადმინისტრატორს.'
          : rejected ? <><b>განაცხადი არ დადასტურდა:</b> {request.reason}. შეასწორე და თავიდან გაგზავნე.</>
            : `განაცხადი განიხილება (კატეგორია: ${CLASS_NAMES[wanted]}). ატვირთე ყველა ფოტო, რომ დაგიდასტურონ.`}</p>
        {data.dispatcher && <a className="btn grey box" href={`tel:${data.dispatcher}`}><Icon name="phone" size={18} /> დარეკვა</a>}
        {data.me.status === 'pending' && rejected && <CarRequest from={request} reload={reload} />}
        {data.me.status === 'pending' && <div className="box"><h3>ფოტოები</h3><DriverDocs docs={data.docs} kinds={docsFor(wanted)} reload={reload} /></div>}
        <button className="link" onClick={async () => { await api('/api/driver/logout', {}).catch(() => {}); reload(); }}>გასვლა</button>
      </main>
    );
  }
  return <DriverApp data={data} offline={error && error.message} reload={reload} />;
}

function Info({ job }) {
  if (!job.scheduled_at && !job.stops?.length && !job.extras?.length) return null;
  return (
    <p className="note">
      {job.extras?.length > 0 && <b><Extras list={job.extras} /> </b>}
      {job.scheduled_at && <><Icon name="clock" size={15} /> {stamp(job.scheduled_at)} </>}
      {job.stops?.length > 0 && <>＋ {job.stops.length} გაჩერება: {job.stops.map((s) => s.label).join(' → ')}</>}
    </p>
  );
}

function Offer({ offer, onAccept, onSkip }) {
  const [seconds] = useState(offer.seconds_left);
  return (
    <div className={`rise ${offer.next ? 'next-offer' : ''}`}>
      {offer.next && <h3>შემდეგი შეკვეთა</h3>}
      <div className="countdown"><i style={{ animationDuration: `${seconds}s` }} /></div>
      <div className="row">
        <p className="price">{gel(offer.price)}</p>
        <span className="chip">{KINDS[offer.kind] ? `${KINDS[offer.kind]} · ` : ''}{CLASS_NAMES[offer.tariff]} · {offer.invoice ? 'ინვოისი' : 'ნაღდი'}{offer.passenger ? ` · ★${offer.passenger}` : ''}{offer.surge > 1 ? ` · ×${Number(offer.surge.toFixed(2))}` : ''}{offer.night > 0 ? ' · ღამის ნამატი' : ''}</span>
      </div>
      <ul className="way">
        <li><b>{offer.from_label}</b><small>{offer.away_km == null ? 'ასაყვანი' : `${offer.next ? 'დანიშნულებიდან' : 'შენგან'} ${offer.away_km.toFixed(1)} კმ`}</small></li>
        <li><b>{offer.to_label}</b><small>{offer.kind === 'hourly' ? `${offer.hours} საათი` : `მგზავრობა ${km(offer.distance_m)}`}</small></li>
      </ul>
      <Info job={offer} />
      <button className="btn accept" onClick={onAccept}>მიღება</button>
      <button className="link wide" onClick={onSkip}>გამოტოვება</button>
    </div>
  );
}

// მისამართი იწერება იმ წერტილში, სადაც მძღოლი დგას გახსნისას.
function AddAddress({ at, onClose }) {
  const [point] = useState(() => ({ lat: at.lat, lon: at.lon }));
  const [note, setNote] = useState('');
  const save = async (e) => {
    e.preventDefault();
    try { await api('/api/driver/addresses', { ...point, name: e.target.name.value }); onClose(); }
    catch (err) { setNote(err.message); }
  };
  return (
    <div className="search-screen">
      <form className="box" onSubmit={save}>
        <h2>მისამართის ჩაწერა</h2>
        <p className="meta">შეინახება იქ, სადაც ახლა დგახარ, და ყველას ძებნაში გამოჩნდება.</p>
        <input name="name" autoFocus placeholder="ქუჩა და ნომერი, ან ადგილის სახელი" aria-label="მისამართის სახელი" minLength={2} maxLength={80} required />
        <button className="btn">შენახვა</button>
        <button type="button" className="link" onClick={onClose}>გაუქმება</button>
        {note && <p className="error" role="alert">{note}</p>}
      </form>
    </div>
  );
}

// მანქანის ამბავი: შესავსები მონაცემები, ადმინის პასუხი ან შეცვლილი კატეგორია (ნახვამდე რჩება).
function CarNotice({ me, request, onOpen }) {
  const now = `${me.class}|${request ? `${request.id}:${request.status}` : ''}`;
  const [was, setWas] = useState(null);
  useEffect(() => {
    const saved = localStorage.getItem('dt-car');
    if (saved === null) localStorage.setItem('dt-car', now);
    setWas(saved ?? now);
  }, [now]);
  const seen = () => { localStorage.setItem('dt-car', now); setWas(now); };
  const [cls, req] = (was ?? now).split('|');
  const fresh = request && req !== `${request.id}:${request.status}`;
  const news = fresh && request.status === 'rejected' ? `მანქანის მოთხოვნა არ დადასტურდა: ${request.reason}`
    : cls !== me.class ? `შენი კატეგორია ახლა: ${CLASS_NAMES[me.class]}`
      : fresh && request.status === 'approved' ? `მოთხოვნა დადასტურდა: ${CLASS_NAMES[me.class]}` : '';
  const empty = (!me.year || !me.seats) && me.class !== 'van' && request?.status !== 'pending';
  if (news) return <p className="note car-note" role="status"><span>{news}</span><button className="link" onClick={seen}>გასაგებია</button></p>;
  if (empty) return <p className="note car-note"><span>შეავსე მანქანის მონაცემები, რომ კატეგორია მოგენიჭოს.</span><button className="link" onClick={onOpen}>შევსება</button></p>;
  return null;
}

// რომელი კატეგორიის შეკვეთები მივიღო. ჩანს მხოლოდ მაშინ, როცა მანქანა ერთზე მეტში გადის.
function Tariffs({ me, save }) {
  const mine = CAN_SERVE[me.class];
  if (mine.length < 2) return null;
  const on = accepts({ class: me.class, tariffs_off: me.off });
  const flip = (t) => {
    const next = on.includes(t) ? on.filter((x) => x !== t) : [...on, t];
    if (next.length) save(mine.filter((x) => !next.includes(x)));
  };
  return (
    <div className="mytariffs" role="group" aria-label="რომელ შეკვეთებს იღებ">
      <small>შეკვეთები</small>
      <div>{mine.map((t) => (
        <button type="button" key={t} aria-pressed={on.includes(t)} onClick={() => flip(t)}>
          {on.includes(t) && <Icon name="check" size={14} />}{CLASS_NAMES[t]}
        </button>
      ))}</div>
    </div>
  );
}

function DriverApp({ data, offline, reload }) {
  const { request, me, docs, order, next, available, today, trips, rating, balance, overdue, payDay, payHour, wait, dispatcher } = data;
  const { data: config } = usePoll('/api/config', 600_000);
  const [problem, setProblem] = useState('');
  const [gps, setGps] = useState('');
  const [pos, setPos] = useState(null);
  const [leg, setLeg] = useState(null);
  const [done, setDone] = useState(null);
  const [chat, setChat] = useState(false);
  const [seen, setSeen] = useState(0);
  const [note, setNote] = useState('');
  const [menu, setMenu] = useState(false);
  const [carOpen, setCarOpen] = useState(false);
  const [view, setView] = useState(null);
  const [height, setHeight] = useState(200);
  const [tick, setTick] = useState(0);
  const [adding, setAdding] = useState(false);
  const [rides, setRides] = useState(false);
  const [help, setHelp] = useState(false);
  const [pushed, setPushed] = useState(false);
  const [guide, setGuide] = useState(null); // 'order' | 'search' | {lat,lon,label}
  const sheet = useRef(null), sent = useRef(0), audio = useRef(null);
  const online = me.online;
  const kinds = docsFor(request?.status === 'pending' ? request.class : me.class);

  // შეთავაზებას სერვერი ირჩევს; მგზავრობისას ის „შემდეგი შეკვეთაა“ და მიმდინარეს ქვემოთ ჩანს.
  const offer = online ? available[0] ?? null : null;
  const job = order ?? offer;
  const toPickup = order?.status === 'assigned';
  const pickup = job && order?.status !== 'ongoing' ? { lat: job.from_lat, lon: job.from_lon } : null;
  const dest = job && !toPickup && job.kind !== 'hourly' ? { lat: job.to_lat, lon: job.to_lon } : null;
  const stops = job && !toPickup ? job.stops : undefined;
  const target = toPickup ? pickup : dest;
  const atTarget = !!(pos && target && meters([pos.lon, pos.lat], [target.lon, target.lat]) < 120);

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
    sent.current = 0; // ხაზზე ჩართვისთანავე იგზავნება პირველი მდებარეობა
    // Android აპში მდებარეობას ფონური სერვისი აგზავნის.
    const send = () => { if (online && last && !window.DashDriver?.tracking()) api('/api/driver/location', { lat: last.lat, lon: last.lon, speed: last.speed, heading: last.heading }).catch(() => {}); };
    const watch = navigator.geolocation.watchPosition((g) => {
      const next = { lat: g.coords.latitude, lon: g.coords.longitude };
      next.heading = g.coords.heading ?? (last && bearing(last, next)) ?? last?.heading ?? 0;
      next.accuracy = g.coords.accuracy;
      const passed = last && (g.timestamp - last.at) / 1000;
      next.at = g.timestamp;
      next.speed = g.coords.speed != null ? g.coords.speed * 3.6
        : passed > 0 ? Math.min(160, (Math.hypot(next.lat - last.lat, (next.lon - last.lon) * 0.75) * 111_320 / passed) * 3.6) : 0;
      last = next;
      setPos(next);
      setGps('');
      if (online && Date.now() - sent.current > 5000) { sent.current = Date.now(); send(); }
    }, () => setGps('ჩართე მდებარეობაზე წვდომა, რომ მგზავრმა გნახოს'), { enableHighAccuracy: true });
    const beat = setInterval(send, 30000);
    return () => { navigator.geolocation.clearWatch(watch); clearInterval(beat); };
  }, [online]);

  // Android აპმა უნდა იცოდეს, როდის ჩართოს ფონური GPS და ზარი.
  useEffect(() => { window.DashDriver?.setOnline(online); }, [online]);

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
      if (window.DashDriver && document.hidden) return; // ფონში Android აპი თვითონ რეკავს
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
    return () => clearInterval(again);
  }, [offer?.id]);

  // ახალი შეთავაზება მენიუსა და სხვა ფანჯრების უკან არ უნდა დაიმალოს.
  useEffect(() => {
    if (!offer) return;
    setMenu(false);
    setAdding(false);
    setGuide((g) => (g === 'search' ? null : g));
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
    if (!a || !target || meters([a.lon, a.lat], [target.lon, target.lat]) < 120) return setLeg(null);
    let live = true;
    api('/api/quote', { from: a, to: target, stops }).then((r) => { if (live) setLeg({ key: legKey, ...r }); }).catch(() => {});
    return () => { live = false; };
  }, [legKey, hasPos, atTarget, tick]);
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
  const act = (action, extra) => run(`/api/driver/orders/${order.id}`, { action, ...extra });
  const step = async () => {
    const summary = { id: order.id, price: order.price, name: order.customer_name, uid: order.uid, invoice: order.invoice, discount: order.discount };
    let here;
    if (order.status === 'assigned' && pos) {
      const away = meters([pos.lon, pos.lat], [order.from_lon, order.from_lat]);
      if (away > ARRIVE_M && !confirm(`ასაყვანი ადგილიდან ${km(away)} მანძილზე ხარ. მაინც „ადგილზე ვარ“? ამ შეკვეთაზე ლოდინი და საფასური არ დაგერიცხება.`)) return;
      here = { lat: pos.lat, lon: pos.lon };
    }
    if (await act(STEPS[order.status][0], here) && order.status === 'ongoing') setDone(summary);
  };
  const toggle = () => { unlock(); run('/api/driver/location', { online: !online }); };
  const answer = (id, action) => run(`/api/driver/orders/${id}`, { action });
  const release = async () => {
    if (!confirm('უარი ამ შეკვეთაზე?')) return;
    await act('release');
  };
  const changePassword = async (e) => {
    e.preventDefault();
    const form = e.target;
    setNote('');
    try { await api('/api/driver/password', Object.fromEntries(new FormData(form))); form.reset(); setNote('პაროლი შეიცვალა'); }
    catch (err) { setNote(err.message); }
  };
  // ახალი შეტყობინება მგზავრისგან
  const unread = order ? Math.max(0, order.messages - seen) : 0;
  useEffect(() => { setChat(false); setSeen(0); }, [order?.id]);
  useEffect(() => { if (chat && order) setSeen(order.messages); }, [chat, order?.messages]);
  useEffect(() => { if (unread && !chat) navigator.vibrate?.(200); }, [order?.messages]);
  useEffect(() => { if (data.support) navigator.vibrate?.([200, 100, 200]); }, [data.support]);
  const logout = async () => {
    window.DashDriver?.setOnline(false);
    if (online) await run('/api/driver/location', { online: false });
    await run('/api/driver/logout', {});
  };

  // ნავიგაციის მიზანი: შეკვეთისას ასაყვანი ან დანიშნულება, თავისუფალ რეჟიმში არჩეული მისამართი.
  const goal = guide === 'order' ? (order && target && { ...target, label: order.status === 'assigned' ? order.from_label : order.to_label })
    : typeof guide === 'object' ? guide : null;
  useEffect(() => { if (guide === 'order' && (done || !goal)) setGuide(null); }, [guide, done, !goal]);
  useEffect(() => { if (order && typeof guide === 'object' && guide) setGuide('order'); }, [order?.id]);
  const push = <PushButton id="driver" onChange={setPushed} />;
  const tariffs = <Tariffs me={me} save={(off) => run('/api/driver/tariffs', { off })} />;
  const offerCard = offer && <Offer key={offer.id} offer={offer} onAccept={() => { setDone(null); answer(offer.id, 'accept'); }} onSkip={() => answer(offer.id, 'decline')} />;

  return (
    <main className="drive" onPointerDown={unlock}>
      <div className="drive-map">
        <Map config={config} me={pos} from={pickup} to={dest} stops={stops} path={route?.path}
          view={view ?? (offer ? 'overview' : 'follow')} bottom={height} onDrag={() => setView('free')} />
      </div>

      <div className="drive-top">
        <button className="round" onClick={() => setMenu(true)} aria-label="მენიუ"><Icon name="menu" />{data.support > 0 && <em className="unread">{data.support}</em>}</button>
        <button className="earn" onClick={() => setMenu(true)}><b>{gel(today.sum)}</b><small>დღეს · {today.count} მგზავრობა</small></button>
        <span className={`round state ${online ? 'on' : ''}`} title={online ? 'ხაზზე' : 'ხაზგარეშე'}>★ {rating?.toFixed(1) ?? '—'}</span>
      </div>

      <div className="drive-bottom">
        <div className="drive-tools">
          {pickup && <button className="round" onClick={() => setView('overview')} aria-label="მთელი მარშრუტი"><Icon name="overview" /></button>}
          {!order && <button className="round" onClick={() => setGuide('search')} aria-label="ნავიგაცია"><Icon name="compass" /></button>}
          {pos && <button className="round" onClick={() => setAdding(true)} aria-label="მისამართის ჩაწერა"><Icon name="pinAdd" /></button>}
          <button className="round" onClick={() => setView('follow')} aria-label="ჩემი მდებარეობა"><Icon name="locate" /></button>
        </div>
        <section className="drive-sheet" ref={sheet}>
          {offline && <p className="banner" role="alert">კავშირი წყდება: {offline}</p>}
          {gps && <p className="banner" role="alert">{gps}</p>}
          {problem && <p className="error" role="alert">{problem}</p>}
          {!done && !order && !offer && <CarNotice me={me} request={request} onOpen={() => { setCarOpen(true); setMenu(true); }} />}

          {done ? (
            <div className="rise center-text">
              <p className="meta">მგზავრობა დასრულდა · {done.name} · ID {done.uid}</p>
              <p className="price">{gel(done.price)}</p>
              <p className="meta">{done.invoice ? 'კორპორატიული შეკვეთა: ფულს ნუ გამოართმევ' : 'აიღე ნაღდი ფული მგზავრისგან'}</p>
              {done.discount > 0 && <p className="meta">პრომო ფასდაკლება {gel(done.discount)} ბალანსზე დაგერიცხა</p>}
              <p className="meta">შეაფასე მგზავრი</p>
              <div className="stars">{[1, 2, 3, 4, 5].map((n) => (
                <button key={n} aria-label={`${n}★`} onClick={async () => { await run(`/api/driver/orders/${done.id}`, { action: 'rate', stars: n }); setDone(null); }}>★</button>
              ))}</div>
              <button className="btn grey" onClick={() => setDone(null)}>გამოტოვება</button>
              {/* შეფასების ეკრანი ახალ შეთავაზებას არ უნდა მალავდეს, თორემ უპასუხოდ ითვლება. */}
              {offerCard}
            </div>
          ) : order ? (
            <div key={order.status} className="rise">
              <div className="row">
                <div>
                  <h2>{STEPS[order.status][2]}</h2>
                  <p className="meta">{toPickup && atTarget ? 'ასაყვან ადგილთან ხარ' : route ? `${Math.max(1, Math.round(route.durationS / 60))} წთ · ${km(route.distanceM)}` : size(order)}</p>
                </div>
                <b className="price small">{gel(order.price)}</b>
              </div>
              <p className="address">{order.status === 'ongoing' ? order.to_label : order.from_label}</p>
              <Info job={order} />
              {order.status === 'arrived' && order.arrived_far && <p className="note"><Icon name="pin" size={15} /> შორიდან მონიშნე: ლოდინი და საფასური ამ შეკვეთაზე არ ირიცხება.</p>}
              {order.status === 'arrived' && !order.arrived_far && order.kind !== 'hourly' && wait.perMin > 0 && (
                <p className="note"><Icon name="timer" size={15} /> ლოდინი {mmss(Math.max(0, order.waited))} · უფასო {wait.free} წთ
                  {order.waited > wait.free * 60 && <> · <b>+{gel(Math.ceil(order.waited / 60 - wait.free) * wait.perMin)}</b></>}</p>
              )}
              {order.wait_fee > 0 && <p className="note">ფასში შედის ლოდინი: {gel(order.wait_fee)}</p>}
              {order.debt > 0 && <p className="note">ფასში შედის წინა გაუქმების საფასური: {gel(order.debt)}</p>}
              {next && <p className="note"><Icon name="next" size={15} /> შემდეგი: {next.from_label} · {gel(next.price)} <button className="link" onClick={() => confirm('უარი შემდეგ შეკვეთაზე?') && answer(next.id, 'release')}>უარი</button></p>}
              {guide !== 'order' && offerCard}
              <PersonCard small name={order.customer_name} note={order.passenger ? `★ ${order.passenger}` : ''} sub={`ID ${order.uid}`} />
              {order.details.recipient && <p className="note"><Icon name="box" size={15} /> {order.details.item} · მიმღები: {order.details.recipient}, <a href={`tel:${order.details.recipientPhone}`}>{order.details.recipientPhone}</a></p>}
              {order.comment && <p className="note"><Icon name="chat" size={15} /> {order.comment}</p>}
              <div className="actions">
                {target && <button onClick={() => setGuide('order')}><i><Icon name="navigate" /></i>ნავიგატორი</button>}
                <a href={`tel:${order.customer_phone}`}><i><Icon name="phone" /></i>{order.customer_name}{order.passenger ? ` ★${order.passenger}` : ''}</a>
                <button onClick={() => setChat(true)} aria-expanded={chat}><i><Icon name="chat" /></i>ჩატი{unread > 0 && <em>{unread}</em>}</button>
                {order.status !== 'ongoing' && <button onClick={release}><i><Icon name="close" /></i>უარი</button>}
              </div>
              <Swipe key={order.status} label={STEPS[order.status][1]} onConfirm={step} />
              {order.status === 'arrived' && !order.arrived_far && order.waited >= Math.max(5, wait.free) * 60 && (
                <button className="link wide" onClick={() => confirm('მგზავრი არ გამოცხადდა? შეკვეთა გაუქმდება.') && act('noshow')}>მგზავრი არ გამოცხადდა</button>
              )}
            </div>
          ) : offer ? (
            !goal && offerCard
          ) : online ? (
            <div className="center-text">
              <div className="seek" aria-hidden="true"><i /></div>
              <h2>ვეძებთ შეკვეთებს</h2>
              <p className="meta">{pos && !inGeorgia(pos.lat, pos.lon) ? 'საქართველოს გარეთ ხარ: აქ რუკა და შეკვეთები არ არის'
                : !me.located ? 'ველოდებით GPS-ს: შეკვეთები მდებარეობის გარეშე არ მოვა'
                : window.DashDriver ? 'აპი შეგიძლია ჩაკეცო: ახალ შეკვეთაზე დარეკავს'
                : pushed ? 'ეკრანი რომც ჩააქრო, ახალ შეკვეთაზე შეტყობინება მოგივა' : 'არ დახურო ეს გვერდი'}</p>
              {tariffs}
              {push}
              <button className="btn grey" onClick={toggle}>ხაზიდან გასვლა</button>
            </div>
          ) : overdue > 0 ? (
            <div className="center-text">
              <h2>მოსაკრებელი გადასახდელია</h2>
              <p className="price">{gel(overdue)}</p>
              <p className="meta">გადაუხადე ადმინისტრატორს. დადასტურების შემდეგ ხაზზე ჩაირთვები.</p>
              {dispatcher && <a className="btn accept" href={`tel:${dispatcher}`}><Icon name="phone" /> დარეკვა</a>}
            </div>
          ) : (
            <div className="center-text">
              <h2>ხაზგარეშე ხარ</h2>
              {me.paused
                ? <p className="note" role="alert">{me.paused} შეთავაზება ზედიზედ უპასუხოდ დარჩა, ამიტომ ხაზიდან გამოხვედი. ჩაირთე, როცა მზად იქნები.</p>
                : <p className="meta">ჩაირთე, რომ შეკვეთები მიიღო</p>}
              {tariffs}
              {push}
              <button className="btn go cta" onClick={toggle}>ხაზზე ჩართვა</button>
            </div>
          )}
        </section>
      </div>

      {adding && <AddAddress at={pos} onClose={() => setAdding(false)} />}
      {guide === 'search' && <NavSearch me={pos} onClose={() => setGuide(null)} onPick={setGuide} />}
      {goal && (
        <Navigator config={config} me={pos} target={goal} audio={audio} onClose={() => setGuide(null)}
          title={order ? STEPS[order.status][2] : 'ნავიგაცია'}
          stops={guide === 'order' ? stops : undefined}
          phone={order && guide === 'order' ? order.customer_phone : null}
          action={order && guide === 'order' ? { label: STEPS[order.status][1], onConfirm: step } : null}>
          {offerCard}
        </Navigator>
      )}

      {menu && (
        <div className="drawer" onClick={() => setMenu(false)}>
          <aside onClick={(e) => e.stopPropagation()}>
            <button className="round" onClick={() => setMenu(false)} aria-label="დახურვა"><Icon name="close" /></button>
            <h2>{me.name}{me.vip && <> <span className="tag vip">VIP</span></>}</h2>
            <p className="meta">{me.car} · {me.plate} · {CLASS_NAMES[me.class]}</p>
            <div className="tiles">
              <div><small>დღეს</small><b>{gel(today.sum)}</b></div>
              <div><small>მგზავრობა</small><b>{today.count}</b></div>
              <div><small>რეიტინგი</small><b>{rating?.toFixed(2) ?? '—'}</b></div>
            </div>
            <div className="tiles">
              <div><small>7 დღე</small><b>{gel(today.week)}</b></div>
              <div><small>30 დღე</small><b>{gel(today.month)}</b></div>
              <div><small>ბალანსი</small><b className={balance < 0 ? 'minus' : ''}>{gel(balance)}</b></div>
            </div>
            {balance < 0 && <p className="note">გადასახდელი მოსაკრებელი: <b>{gel(-balance)}</b>
              {overdue > 0 ? ' · ვადა გასულია' : ` · ვადა: ${dueText(payDay, payHour)}`}</p>}
            <details><summary><Icon name="chart" size={20} />ნამუშევარი</summary><Earnings url="/api/driver/earnings" /></details>
            <details onToggle={(e) => setRides(e.target.open)}><summary><Icon name="route" size={20} />ქალაქთაშორისი რეისები</summary>{rides && <DriverRides />}</details>
            <details onToggle={(e) => setHelp(e.target.open)}><summary><Icon name="headset" size={20} />საჩივრები და დისპეტჩერი{data.support > 0 && <em className="badge">{data.support}</em>}</summary>{help && <DriverSupport version={data.support} />}</details>
            <details open={carOpen} onToggle={(e) => setCarOpen(e.target.open)}><summary><Icon name="car" size={20} />ჩემი მანქანა{request?.status === 'pending' && <em className="badge">1</em>}</summary>
              {request?.status === 'pending' && <p className="note">მოთხოვნა განიხილება: <b>{CLASS_NAMES[request.class]}</b>. დადასტურებამდე რჩები კატეგორიაში „{CLASS_NAMES[me.class]}“. ახალი მანქანის ფოტოები „დოკუმენტებში“ ატვირთე.</p>}
              {request?.status === 'rejected' && <p className="note">ბოლო მოთხოვნა არ დადასტურდა: {request.reason}</p>}
              {request?.status !== 'pending' && <details className="inner" open={!me.year || !me.seats}><summary>მანქანის შეცვლა</summary><CarRequest from={me} reload={reload} /></details>}
            </details>
            <details><summary><Icon name="file" size={20} />დოკუმენტები ({kinds.filter((k) => docs.includes(k)).length}/{kinds.length})</summary><DriverDocs docs={docs} kinds={kinds} reload={reload} /></details>
            <details><summary><Icon name="lock" size={20} />პაროლის შეცვლა</summary>
              <form className="box" onSubmit={changePassword}>
                <input type="password" name="old" placeholder="ძველი პაროლი" aria-label="ძველი პაროლი" autoComplete="current-password" required />
                <input type="password" name="password" placeholder="ახალი პაროლი (მინ. 8)" aria-label="ახალი პაროლი" autoComplete="new-password" minLength={8} required />
                <button className="btn">შეცვლა</button>
                {note && <p role="status">{note}</p>}
              </form>
            </details>
            <h3>ბოლო მგზავრობები</h3>
            {trips.length === 0 ? <p className="meta">ჯერ არ არის.</p> : (
              <ul className="trips">{trips.map((t) => (
                <li key={t.id}><div><b>{t.from_label} → {t.to_label}</b><small>{t.at} · ID {t.uid}</small></div><span>{gel(t.price)}</span></li>
              ))}</ul>
            )}
            <AppLink href="/dashtaxi-driver.apk" />
            <button className="btn ghost" onClick={logout} disabled={!!order}><Icon name="logout" size={18} /> ანგარიშიდან გასვლა</button>
          </aside>
        </div>
      )}
      {chat && order && (
        <ChatScreen title={order.customer_name} sub={`ID ${order.uid}`} phone={order.customer_phone} back="უკან" call="დარეკვა" onClose={() => setChat(false)}>
          <Chat url={`/api/driver/orders/${order.id}/messages`} me="driver" placeholder="შეტყობინება" send="გაგზავნა" />
        </ChatScreen>
      )}
    </main>
  );
}
