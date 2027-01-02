'use client';
import { useEffect, useRef, useState } from 'react';
import Logo from '@/components/Logo';
import AppLink from '@/components/AppLink';
import { api, usePoll } from '@/lib/client';
import './admin.css';
import { Ico, Loading, formData, useRoute } from './ui';
import Dashboard from './Dashboard';
import Orders, { OrderSheet, NewOrder, LiveMap } from './Orders';
import Drivers, { DriverSheet, AddDriver } from './Drivers';
import Passengers, { PassengerSheet } from './Passengers';
import Finance, { Reports } from './Finance';
import Prices from './Prices';
import Fees from './Fees';
import Complaints, { ComplaintSheet } from './Complaints';
import { Places, Promos, Rides, Stats } from './More';
import Settings from './Settings';

const SECTIONS = [['home', 'მთავარი', 'home'], ['orders', 'შეკვეთები', 'orders'], ['new', 'ახალი შეკვეთა', 'plus'], ['map', 'რუკა', 'map'],
  ['drivers', 'მძღოლები', 'car'], ['passengers', 'მგზავრები', 'users'], ['fees', 'მოსაკრებელი', 'coins'], ['finance', 'ფინანსები', 'wallet'], ['prices', 'ფასები', 'tag'], ['complaints', 'საჩივრები', 'chat'],
  ['rides', 'რეისები', 'route'], ['places', 'ადგილები', 'pin'], ['promos', 'პრომო და კომპანიები', 'gift'], ['stats', 'სტატისტიკა', 'chart'],
  ['reports', 'ანგარიშები', 'file'], ['settings', 'პარამეტრები', 'gear']];
const DISPATCHER = ['home', 'orders', 'new', 'map', 'drivers', 'passengers', 'complaints', 'rides'];
const BOTTOM = ['home', 'orders', 'map', 'drivers'];

// ახალი შეკვეთის ხმოვანი სიგნალი ბრაუზერში (აპს საკუთარი შეტყობინებები აქვს).
function useBeep(orders) {
  const [on, setOn] = useState(false);
  const audio = useRef(null), seen = useRef(null);
  useEffect(() => {
    const ids = orders.filter((o) => o.status === 'searching').map((o) => o.id);
    const newest = Math.max(0, ...ids);
    const ctx = audio.current;
    if (on && ctx && seen.current != null && newest > seen.current) {
      [0, 0.25].forEach((at) => {
        const tone = ctx.createOscillator(), gain = ctx.createGain();
        tone.frequency.value = 880;
        gain.gain.value = 0.2;
        tone.connect(gain).connect(ctx.destination);
        tone.start(ctx.currentTime + at);
        tone.stop(ctx.currentTime + at + 0.15);
      });
    }
    seen.current = Math.max(seen.current ?? 0, newest);
  }, [orders, on]);
  const toggle = () => {
    // ბრაუზერი ხმას მხოლოდ დაჭერის შემდეგ უშვებს.
    if (!on) { audio.current ??= new AudioContext(); audio.current.resume(); }
    setOn(!on);
  };
  return { on, toggle };
}

function Panel({ data, run, problem, find, setFind, filter, setFilter, route }) {
  const [priceDraft, setPriceDraft] = useState(null);
  const admin = data.role === 'admin';
  const allowed = SECTIONS.filter(([v]) => admin || DISPATCHER.includes(v));
  const { section, id, go, back, swap } = route;
  const current = allowed.some(([v]) => v === section) ? section : 'home';
  const needsData = ['prices', 'places', 'promos', 'settings'].includes(current);
  const extra = usePoll(admin && needsData ? '/api/admin/data' : null, 10_000);
  const inbox = usePoll(['complaints', 'rides'].includes(current) ? '/api/admin/inbox' : null, 10_000);
  const { data: config } = usePoll('/api/config', 600_000);
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState('');
  const [prefill, setPrefill] = useState(null);
  const [menu, setMenu] = useState(false);
  const [inApp, setInApp] = useState(true);
  const beep = useBeep(data.orders);
  const { stats, tariffs } = data;
  useEffect(() => { setInApp(!!window.DashAdmin); }, []);
  useEffect(() => { setMenu(false); }, [section, id]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(timer);
  }, [toast]);
  // ცვლილების შემდეგ ყველა სია და ღია ბარათი ახლდება.
  const save = async (url, body) => {
    const r = await run(url, body);
    await Promise.all([extra.reload(), inbox.reload()]);
    setVersion((v) => v + 1);
    return r;
  };
  const open = (to) => {
    setMenu(false);
    if (to === 'new') setPrefill(null);
    setFind('');
    setFilter('');
    go(to);
  };
  const newOrder = (values) => { setPrefill({ ...values, key: Date.now() }); go('new'); };
  const repeat = (o) => newOrder({ name: o.customer_name, phone: o.customer_phone, tariff: o.tariff, extras: o.extras,
    from: { lat: o.from_lat, lon: o.from_lon, label: o.from_label },
    ...(o.kind !== 'hourly' && { to: { lat: o.to_lat, lon: o.to_lon, label: o.to_label } }) });

  const badge = { orders: data.orders.filter((o) => o.status === 'searching').length, drivers: admin ? stats.pending : 0,
    fees: admin ? stats.unpaid : 0, complaints: stats.reports };
  const link = ([v, label, icon], short) => (
    <button key={v} aria-current={v === current ? 'page' : undefined} onClick={() => open(v)}>
      <Ico name={icon} /><span>{short && v === 'home' ? 'მთავარი' : label}</span>{badge[v] > 0 && <em>{badge[v]}</em>}
    </button>
  );
  const title = allowed.find(([v]) => v === current)[1];
  const more = allowed.filter(([v]) => !BOTTOM.includes(v));
  const ctx = { data, admin, config, save, go, notify: setToast, version };
  const x = extra.data;
  return (
    <div className="adm">
      <nav className="aside" aria-label="მენიუ">
        <Logo />
        {data.staffName && <p>დისპეტჩერი: {data.staffName}</p>}
        {allowed.map((s) => link(s))}
        <button className="out" onClick={() => run('/api/admin/logout', {})}><Ico name="logout" /><span>გასვლა</span></button>
      </nav>
      <main className="amain">
        <header className="atop">
          <h1>{title}</h1>
          {!inApp && <button className="aicon" aria-pressed={beep.on} onClick={beep.toggle} title="ახალი შეკვეთის ხმა"
            aria-label={beep.on ? 'ხმის გამორთვა' : 'ხმის ჩართვა'}><Ico name={beep.on ? 'bell' : 'mute'} /></button>}
          {['home', 'orders', 'map', 'passengers'].includes(current) && <button className="abtn primary" onClick={() => open('new')}><Ico name="plus" /><span><span className="wideonly">ახალი </span>შეკვეთა</span></button>}
        </header>
        {problem && <p className="error sticky" role="alert">{problem}</p>}
        {priceDraft && current !== 'prices' && <button className="acard aunsaved" onClick={() => open('prices')}>ფასების ცვლილება არ შენახულა: საიტზე ძველი ფასია. გადასვლა →</button>}
        {current === 'home' && <Dashboard data={data} admin={admin} go={open} />}
        {current === 'orders' && <Orders {...ctx} find={find} setFind={setFind} />}
        {current === 'new' && <NewOrder key={prefill?.key ?? 'new'} {...ctx} prefill={prefill} />}
        {current === 'map' && <LiveMap {...ctx} />}
        {current === 'drivers' && <Drivers {...ctx} find={find} setFind={setFind} filter={filter} setFilter={setFilter} />}
        {current === 'passengers' && <Passengers {...ctx} />}
        {current === 'fees' && <Fees {...ctx} />}
        {current === 'finance' && <Finance {...ctx} />}
        {current === 'prices' && <Prices tariffs={tariffs} extra={x} draft={priceDraft} setDraft={setPriceDraft} save={save} notify={setToast} go={open} />}
        {current === 'complaints' && (inbox.data ? <Complaints reports={inbox.data.reports} go={go} /> : <Loading />)}
        {current === 'rides' && (inbox.data ? <Rides rides={inbox.data.rides} run={save} /> : <Loading />)}
        {current === 'places' && (x ? <Places config={config} places={x.places} tariffs={tariffs} run={save} /> : <Loading />)}
        {current === 'promos' && (x ? <Promos promos={x.promos} companies={x.companies} run={save} /> : <Loading />)}
        {current === 'stats' && <Stats />}
        {current === 'reports' && <Reports />}
        {current === 'settings' && (x ? <Settings settings={x.settings} blocked={x.blocked} fees={x.fees} addresses={x.addresses} staff={x.staff} run={save} go={open} notify={setToast} /> : <Loading />)}
      </main>
      <nav className="abottom" aria-label="მთავარი მენიუ">
        {BOTTOM.map((v) => link(allowed.find((s) => s[0] === v), true))}
        <button aria-current={BOTTOM.includes(current) ? undefined : 'page'} aria-expanded={menu} onClick={() => setMenu(!menu)}>
          <Ico name="more" /><span>მეტი</span>{more.some(([v]) => badge[v] > 0) && <em>!</em>}
        </button>
      </nav>
      {menu && (
        <>
          <div className="ashade" onClick={() => setMenu(false)} />
          <div className="amenu">
            {more.map((s) => link(s))}
            <button onClick={() => run('/api/admin/logout', {})}><Ico name="logout" /><span>გასვლა</span></button>
          </div>
        </>
      )}
      {id && current === 'orders' && <OrderSheet key={`o${id}`} id={id} {...ctx} repeat={repeat} close={() => back('orders')} />}
      {id === 'new' && current === 'drivers' && admin && <AddDriver {...ctx} swap={swap} close={() => back('drivers')} />}
      {id && id !== 'new' && current === 'drivers' && <DriverSheet key={`d${id}`} id={id} {...ctx} close={() => back('drivers')} />}
      {id && current === 'passengers' && <PassengerSheet key={`p${id}`} phone={id} {...ctx} newOrder={newOrder} close={() => back('passengers')} />}
      {id && current === 'complaints' && <ComplaintSheet key={`c${id}`} r={inbox.data?.reports.find((x) => String(x.id) === id)} loaded={!!inbox.data} save={save} go={go} close={() => back('complaints')} />}
      {toast && <p className="atoast" role="status">{toast}</p>}
    </div>
  );
}

export default function AdminPage() {
  const [find, setFind] = useState('');
  const [filter, setFilter] = useState('');
  const route = useRoute();
  // ძებნა მძღოლების გვერდზე მძღოლებს ფილტრავს, სხვაგან შეკვეთებს.
  const { data, error, reload } = usePoll(`/api/admin/overview?q=${encodeURIComponent(find)}&f=${route.section === 'drivers' ? filter : ''}&t=${route.section === 'drivers' ? 'drivers' : 'orders'}`, 5000);
  const [problem, setProblem] = useState('');
  const [needCode, setNeedCode] = useState(false);
  const login = async (e) => {
    const f = formData(e);
    setProblem('');
    try { await api('/api/admin/login', f); setNeedCode(false); await reload(); }
    catch (err) { if (err.data?.needCode) setNeedCode(true); setProblem(err.message); }
  };
  const run = async (url, body) => {
    setProblem('');
    try { const r = await api(url, body); await reload(); return r ?? {}; } catch (e) { setProblem(e.message); reload(); return null; }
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
        <form className="box" onSubmit={login}>
          <h1>ადმინ პანელი</h1>
          <input name="name" placeholder="სახელი (დისპეტჩერისთვის)" aria-label="სახელი" autoComplete="username" maxLength={40} />
          <input name="password" id="password" type="password" placeholder="პაროლი" aria-label="პაროლი" autoComplete="current-password" required />
          {needCode && <input name="code" inputMode="numeric" autoComplete="one-time-code" placeholder="კოდი ტელეფონის აპიდან" aria-label="კოდი" maxLength={7} autoFocus required />}
          {problem && <p className="error" role="alert">{problem}</p>}
          <button className="btn">შესვლა</button>
        </form>
        <AppLink href="/dashtaxi-admin.apk" />
      </main>
    );
  }
  return <Panel data={data} run={run} problem={problem} find={find} setFind={setFind} filter={filter} setFilter={setFilter} route={route} />;
}
