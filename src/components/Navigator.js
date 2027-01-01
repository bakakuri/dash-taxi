'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import TurnIcon from './TurnIcon';
import Swipe from './Swipe';
import Icon from './Icon';
import { api } from '@/lib/client';
import { snap, prepare, meters, instruction, distanceText, spokenDistance } from '@/lib/nav';
import './navigator.css';

const NavMap = dynamic(() => import('./NavMap'), { ssr: false, loading: () => <div className="nav-map" /> });
const read = (key, fallback) => (typeof localStorage === 'undefined' ? fallback : localStorage.getItem(key) ?? fallback);

// მარშრუტის ნაჭერი [a, b] მეტრებს შორის.
function slice(route, a, b) {
  const { path, sums } = route;
  const at = (d) => {
    let i = 0;
    while (i < path.length - 2 && sums[i + 1] < d) i++;
    const t = Math.max(0, Math.min(1, (d - sums[i]) / (sums[i + 1] - sums[i] || 1)));
    return [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t];
  };
  return [at(a), ...path.filter((_, i) => sums[i] > a && sums[i] < b), at(b)];
}
// დარჩენილი გზა ნაჭრებად: საცობიანი მონაკვეთები ცალკე ფერით.
function pieces(route, from) {
  const out = [];
  let at = from;
  for (const [a, b, level] of route.traffic ?? []) {
    if (b <= at) continue;
    if (a > at) out.push({ level: 0, coords: slice(route, at, a) });
    out.push({ level, coords: slice(route, Math.max(at, a), b) });
    at = b;
  }
  if (at < route.total) out.push({ level: 0, coords: slice(route, at, route.total) });
  return out;
}
const heading = (a, b) => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;

export default function Navigator({ config, me, target, stops, title, action, phone, onClose, audio, children }) {
  const [route, setRoute] = useState(null);
  const [problem, setProblem] = useState('');
  const [follow, setFollow] = useState(true);
  const [night, setNight] = useState(() => read('dtNight', '0') === '1');
  const [mute, setMute] = useState(() => read('dtMute', '0') === '1');
  const [voice, setVoice] = useState(null);
  const [height, setHeight] = useState(150);
  const [again, setAgain] = useState(0);
  const panel = useRef(null), segment = useRef(0), off = useRef(0), asked = useRef(0), said = useRef(new Set()), passed = useRef(new Set());

  const stopKey = JSON.stringify(stops ?? []);
  const key = `${target.lat},${target.lon},${stopKey}`;
  useEffect(() => { passed.current = new Set(); said.current = new Set(); }, [key]);

  // საცობები იცვლება: მარშრუტი რამდენიმე წუთში ერთხელ ახლდება.
  useEffect(() => { const t = setInterval(() => setAgain((n) => n + 1), 150_000); return () => clearInterval(t); }, [key]);

  // მარშრუტი: ახალ მიზანზე და გზიდან გადახვევისას.
  const hasPos = !!me;
  useEffect(() => {
    if (!me) return;
    let live = true, retry;
    const via = (stops ?? []).filter((_, i) => !passed.current.has(i));
    const points = [me, ...via, target].map((p) => `${p.lat},${p.lon}`).join(';');
    asked.current = Date.now();
    api(`/api/driver/route?p=${points}`).then((r) => {
      if (!live) return;
      segment.current = 0;
      off.current = 0;
      setRoute({ ...prepare(r), key, id: Date.now() });
      setProblem(r.estimated ? 'მარშრუტის სერვისი არ პასუხობს: ჩანს მხოლოდ მიმართულება' : '');
      if (r.estimated) retry = setTimeout(() => setAgain((n) => n + 1), 20_000);
    }).catch((e) => { if (live) { setProblem(e.message); retry = setTimeout(() => setAgain((n) => n + 1), 8000); } });
    return () => { live = false; clearTimeout(retry); };
  }, [key, hasPos, again]);
  const current = route?.key === key ? route : null;

  const here = useMemo(() => {
    if (!current || !me || current.path.length < 2) return null;
    const s = snap(current.path, current.sums, [me.lon, me.lat], segment.current);
    segment.current = s.index;
    return s;
  }, [current, me]);

  useEffect(() => {
    (stops ?? []).forEach((s, i) => { if (me && meters([me.lon, me.lat], [s.lon, s.lat]) < 70) passed.current.add(i); });
    if (!here || current.estimated) return;
    off.current = here.off > Math.max(50, me.accuracy ?? 0) ? off.current + 1 : 0;
    if (off.current >= 3 && Date.now() - asked.current > 8000) { off.current = 0; setAgain((n) => n + 1); }
  }, [here]);

  const onRoute = here && here.off < 35 && !current.estimated;
  const car = me && {
    lon: onRoute ? here.point[0] : me.lon,
    lat: onRoute ? here.point[1] : me.lat,
    heading: onRoute ? heading(current.path[here.index], current.path[here.index + 1]) : me.heading || 0,
    speed: me.speed || 0,
  };
  const along = here?.along ?? 0;
  const index = current ? current.turns.findIndex((t) => t.at > along + 8) : -1;
  const next = index >= 0 ? current.turns[index] : null;
  const then = next && current.turns[index + 1]?.at - next.at < 220 ? current.turns[index + 1] : null;
  const toTurn = next ? next.at - along : 0;
  const left = current ? Math.max(0, current.total - along) : 0;
  const seconds = current ? (current.durationS * left) / current.total : 0;
  const arrived = me && meters([me.lon, me.lat], [target.lon, target.lat]) < 35;

  const done = useMemo(() => (current && here ? slice(current, 0, along) : null), [current, along]);
  const ahead = useMemo(() => (current && current.path.length > 1 ? pieces(current, along) : null), [current, along]);
  const turn = useMemo(() => (next && toTurn < 600 && next.type !== 'arrive' ? slice(current, Math.max(0, next.at - 25), Math.min(current.total, next.at + 30)) : null), [current, next?.at, toTurn < 600]);
  const pins = [{ ...target, kind: 'to' }, ...(stops ?? []).map((s) => ({ ...s, kind: 'stop' }))].map(({ lat, lon, kind }) => ({ lat, lon, kind }));

  // ხმა: ქართული ხმა თუ ტელეფონს აქვს, ვკითხულობთ; თუ არა, მანევრის წინ მოკლე სიგნალი.
  useEffect(() => {
    if (!window.speechSynthesis) return;
    const find = () => setVoice(speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('ka')) ?? null);
    find();
    speechSynthesis.addEventListener?.('voiceschanged', find);
    return () => { speechSynthesis.removeEventListener?.('voiceschanged', find); speechSynthesis.cancel(); };
  }, []);
  const speak = (text) => {
    if (mute) return;
    // Android აპში ბრაუზერის ხმა არ არის; ტელეფონს ქართული ხმა თუ აქვს, აპი წაიკითხავს.
    if (window.DashDriver?.hasVoice()) return window.DashDriver.speak(text);
    if (voice) {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
      return;
    }
    const a = audio?.current;
    if (!a || a.state !== 'running') return;
    const o = a.createOscillator(), g = a.createGain();
    o.frequency.value = 660;
    g.gain.setValueAtTime(0.3, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.3);
    o.connect(g).connect(a.destination);
    o.start();
    o.stop(a.currentTime + 0.31);
  };
  useEffect(() => {
    if (!next) return;
    const band = toTurn < 70 ? 'now' : toTurn < 450 ? 'soon' : null;
    const spot = slice(current, next.at, next.at)[0].map((v) => v.toFixed(3)).join();
    if (!band || said.current.has(`${spot}:${band}`)) return;
    said.current.add(`${spot}:${band}`);
    if (band === 'now') said.current.add(`${spot}:soon`);
    speak(band === 'now' ? instruction(next) : `${spokenDistance(toTurn)} ${instruction(next)}`);
  }, [next?.at, toTurn < 70, toTurn < 450]);
  useEffect(() => { if (arrived) speak('დანიშნულების ადგილზე ხართ'); }, [!!arrived]);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setHeight(Math.round(e.target.offsetHeight)));
    ro.observe(panel.current);
    return () => ro.disconnect();
  }, []);

  const toggleNight = () => { localStorage.setItem('dtNight', night ? '0' : '1'); setNight(!night); };
  const toggleMute = () => { localStorage.setItem('dtMute', mute ? '0' : '1'); setMute(!mute); window.speechSynthesis?.cancel(); window.DashDriver?.stopSpeaking(); };
  const lanes = next && toTurn < 400 && next.lanes?.some((l) => !l.valid) ? next.lanes : null;
  const eta = new Date(Date.now() + seconds * 1000).toLocaleTimeString('ka-GE', { timeZone: 'Asia/Tbilisi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

  return (
    <div className={`navi ${night ? 'night' : ''}`}>
      {config && <NavMap config={config} night={night} car={car} done={done} ahead={ahead} turn={turn} pins={pins}
        follow={follow} onDrag={() => setFollow(false)} inset={height} />}

      <div className="nav-head" role="status">
        {arrived ? (
          <div className="nav-banner arrived"><i className="nav-turn"><TurnIcon size={40} step={{ type: 'arrive' }} /></i>
            <div className="nav-text"><b>ადგილზე ხარ</b><small>{target.label}</small></div></div>
        ) : next ? (
          <div className="nav-banner"><i className="nav-turn"><TurnIcon size={40} step={next} /></i>
            <div className="nav-text"><b>{distanceText(toTurn)}</b><span className="what">{instruction(next)}</span>{next.name && <small>{next.name}</small>}</div></div>
        ) : (
          <div className="nav-banner"><i className="nav-turn"><TurnIcon size={40} step={{ type: 'depart' }} /></i>
            <div className="nav-text"><b>{current ? distanceText(left) : '…'}</b><span className="what">{current ? title : me ? 'მარშრუტს ვადგენ' : 'ველოდები GPS-ს'}</span><small>{target.label}</small></div></div>
        )}
        {lanes && <div className="nav-lanes">{lanes.map((l, i) => (
          <span key={i} className={l.valid ? 'on' : ''}><TurnIcon size={30} step={{ type: 'turn', modifier: l.turns?.[0] === 'none' ? 'straight' : l.turns?.[0] }} /></span>
        ))}</div>}
        {then && !arrived && <div className="nav-then">შემდეგ <TurnIcon size={24} step={then} /></div>}
        {problem && <p className="nav-problem">{problem}</p>}
      </div>

      <div className="nav-bottom">
        <div className="nav-tools">
          <span className="nav-speed"><b>{Math.round(me?.speed || 0)}</b><small>კმ/სთ</small></span>
          <span className="nav-buttons">
            <button onClick={toggleMute} aria-label="ხმა" aria-pressed={!mute}><Icon name={mute ? 'mute' : 'sound'} /></button>
            <button onClick={toggleNight} aria-label="ღამის რეჟიმი" aria-pressed={night}><Icon name={night ? 'sun' : 'moon'} /></button>
            <button onClick={() => setFollow(follow === 'overview' ? true : 'overview')} aria-label="მთელი მარშრუტი"><Icon name="overview" /></button>
            {follow !== true && <button className="recenter" onClick={() => setFollow(true)} aria-label="ჩემი მდებარეობა"><Icon name="locate" /></button>}
          </span>
        </div>
        <section className="nav-panel" ref={panel}>
          {children}
          <div className="nav-summary">
            <button onClick={onClose} aria-label="ნავიგაციის დახურვა"><Icon name="close" /></button>
            <div>
              <b>{current ? <em>{Math.max(1, Math.round(seconds / 60))} წთ</em> : '…'}
                {current?.delayS >= 60 && <span className="late">საცობი +{Math.round(current.delayS / 60)} წთ</span>}</b>
              <small>{current ? `${distanceText(left)} · მისვლა ${eta}` : title}</small>
            </div>
            {phone ? <a href={`tel:${phone}`} aria-label="დარეკვა"><Icon name="phone" /></a> : <span />}
          </div>
          {action && <Swipe key={action.label} label={action.label} onConfirm={action.onConfirm} />}
          <p className="nav-credit">© OpenStreetMap · OpenMapTiles{config?.vectorTiles?.includes('openfreemap') && ' · OpenFreeMap'}</p>
        </section>
      </div>
    </div>
  );
}
