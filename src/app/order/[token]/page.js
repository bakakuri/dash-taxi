'use client';
import { use, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Logo from '@/components/Logo';
import Icon from '@/components/Icon';
import { Action, ChatScreen, PersonCard, Progress, RouteCard } from '@/components/trip';
import Chat from '@/components/Chat';
import PushButton from '@/components/PushButton';
import { api, gel, usePoll, stamp } from '@/lib/client';
import { useT } from '@/lib/i18n';
import Extras from '@/components/Extras';

const Map = dynamic(() => import('@/components/Map'), { ssr: false, loading: () => <div className="map" /> });
const TITLES = {
  scheduled: 'წინასწარი შეკვეთა მიღებულია', searching: 'ვეძებთ მძღოლს…', assigned: 'მძღოლი გზაშია', arrived: 'მძღოლი ადგილზეა',
  ongoing: 'მგზავრობა მიმდინარეობს', completed: 'მგზავრობა დასრულდა', cancelled: 'შეკვეთა გაუქმდა',
  expired: 'მძღოლი ვერ მოიძებნა',
};
const REPORTS = { lost: 'დარჩენილი ნივთი', complaint: 'საჩივარი', other: 'სხვა' };
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function OrderPage({ params }) {
  const { token } = use(params);
  const { t, lang } = useT();
  const { data: o, error, reload } = usePoll(`/api/orders/${token}`);
  const { data: config } = usePoll('/api/config', 600_000);
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState(false);
  const [chat, setChat] = useState(false);
  const [seen, setSeen] = useState(0);
  const [report, setReport] = useState('');
  const [thread, setThread] = useState(null);
  const [help, setHelp] = useState(false);
  const [path, setPath] = useState(null);
  useEffect(() => { api(`/api/orders/${token}/path`).then((r) => setPath(r.path)).catch(() => {}); }, [token]);
  const answers = (o?.support ?? []).reduce((n, r) => n + r.unread, 0);
  useEffect(() => { if (answers) navigator.vibrate?.(200); }, [answers]);
  // Android აპში: ფონური შეტყობინებებისთვის ვეუბნებით, რომელ შეკვეთას უყუროს.
  useEffect(() => { if (o) window.DashClient?.watch(token, lang); }, [token, lang, o?.status, o?.support.length]);
  const unread = Math.max(0, (o?.messages ?? 0) - seen);
  useEffect(() => { if (chat) setSeen(o?.messages ?? 0); }, [chat, o?.messages]);
  useEffect(() => { if (o?.messages > seen && !chat) navigator.vibrate?.(200); }, [o?.messages]);
  const act = async (action, body = {}) => {
    setProblem('');
    try { await api(`/api/orders/${token}/${action}`, body); } catch (e) { setProblem(e.message); }
    reload();
  };
  if (!o) return <main className="center"><Logo /><p>{t(error ? error.message : 'იტვირთება…')}</p>{error && <a className="btn box" href="/">{t('მთავარ გვერდზე')}</a>}</main>;

  const hourly = o.kind === 'hourly';
  const from = { lat: o.from_lat, lon: o.from_lon }, to = hourly ? null : { lat: o.to_lat, lon: o.to_lon };
  const car = o.driver_lat != null ? { lat: o.driver_lat, lon: o.driver_lon } : null;
  const live = ['assigned', 'arrived', 'ongoing'].includes(o.status);
  const sendReport = async (e) => {
    e.preventDefault();
    const form = e.target;
    setReport('');
    try {
      await api(`/api/orders/${token}/report`, Object.fromEntries(new FormData(form)));
      form.reset();
      setReport('შეტყობინება გაიგზავნა. პასუხი აქვე მოგივა.');
    } catch (err) { setReport(err.message); }
    reload();
  };
  const share = async () => {
    const url = `${window.location.origin}/share/${o.share_token}`;
    if (window.DashClient) return window.DashClient.share(url);
    try {
      if (navigator.share) await navigator.share({ title: 'Dash Taxi', url });
      else { await navigator.clipboard.writeText(url); setCopied(true); }
    } catch { /* მომხმარებელმა დახურა */ }
  };

  const done = ['completed', 'cancelled', 'expired'].includes(o.status);
  const cancellable = ['scheduled', 'searching', 'assigned', 'arrived'].includes(o.status);
  const canHelp = o.driver_name || o.support.length > 0 || ['cancelled', 'expired'].includes(o.status);
  const ticket = o.support.find((r) => r.id === thread);
  const cancel = () => confirm(o.cancel_fee ? `${t('გაუქმების საფასური')}: ${gel(o.cancel_fee)}. ${t('დაემატება შემდეგ შეკვეთას.')} ${t('გავაუქმოთ შეკვეთა?')}` : t('გავაუქმოთ შეკვეთა?')) && act('cancel');
  const extra = <>
    {o.discount > 0 && <p className="textra">{t('ფასდაკლება')} {gel(o.discount)}</p>}
    {o.surge > 1 && <p className="textra">{t('პიკის საათი')} ×{Number(o.surge.toFixed(2))}</p>}
    {o.night > 0 && <p className="textra">{t('მათ შორის ღამის ნამატი')} {gel(o.night)}</p>}
    {o.wait_fee > 0 && <p className="textra">{t('მათ შორის ლოდინი')} {gel(o.wait_fee)}</p>}
    {o.debt > 0 && <p className="textra">{t('მათ შორის წინა გაუქმების საფასური')} {gel(o.debt)}</p>}
  </>;

  return (
    <main className="trip">
      <div className="tripmap">
        <Map config={config} from={from} to={to} stops={o.stops} car={car} path={path?.length ? path : null} plain />
        <a className="burger" href="/" aria-label={t('უკან')}><Icon name="back" /></a>
      </div>
      <div className="sheet tsheet rise" key={o.status}>
        <header>
          <h1 role="status">{o.eta ? t('მძღოლი მოვა ~{n} წუთში').replace('{n}', o.eta) : t(TITLES[o.status])}</h1>
          <Progress status={o.status} />
        </header>
        {answers > 0 && <button type="button" className="btn" onClick={() => setThread(o.support.find((r) => r.unread).id)}><Icon name="mail" size={18} /> {t('დისპეტჩერმა გიპასუხა')}</button>}
        {o.status === 'assigned' && o.queued && <p className="tnote">{t('მძღოლი ასრულებს წინა მგზავრობას და მოვა შენთან.')}</p>}
        {o.cancelled_by === 'noshow' && <p className="tnote">{t('მძღოლი მოვიდა, მაგრამ მგზავრი არ გამოცხადდა.')}</p>}
        {o.wait && <p className="tnote warn"><b><Icon name="timer" size={15} /> {mmss(o.wait.waited)}</b> · {t('უფასო ლოდინი')} {o.wait.free} {t('წთ')} · {t('შემდეგ')} {gel(o.wait.perMin)}/{t('წთ')}
          {o.wait.waited > o.wait.free * 60 && <> · <b>+{gel(Math.ceil(o.wait.waited / 60 - o.wait.free) * o.wait.perMin)}</b></>}</p>}
        {o.scheduled_at && !done && <p className="tnote"><b><Icon name="clock" size={15} /> {stamp(o.scheduled_at)}</b></p>}
        {o.status === 'searching' && <div className="radar" aria-hidden="true"><img src="/img/eco.webp" alt="" /></div>}
        {o.status === 'completed' && <p className="tfare">{gel(o.price)}</p>}
        {o.driver_name && !['cancelled', 'expired'].includes(o.status) && (
          <PersonCard small={done} name={o.driver_name} note={o.driver_rating ? `★ ${o.driver_rating}` : ''}
            sub={done ? `${o.car} · ${o.plate}` : o.car} plate={done ? '' : o.plate} image={done ? '' : `/img/${o.tariff}.webp`} />
        )}
        {live && <div className="tactions">
          <Action icon="phone" tone="call" label={t('დარეკვა')} href={`tel:${o.driver_phone}`} />
          <Action icon="chat" label={t('ჩატი')} badge={chat ? 0 : unread} onClick={() => setChat(true)} />
          {o.share_token && <Action icon="share" label={t(copied ? 'ბმული დაკოპირდა' : 'გაზიარება')} onClick={share} />}
          <Action icon="shield" tone="sos" label="SOS · 112" href="tel:112" />
        </div>}
        {o.status === 'completed' && (o.rating
          ? <div className="trate"><p>{t('მადლობა შეფასებისთვის')}: {'★'.repeat(o.rating)}</p></div>
          : <div className="trate">
              <p>{t('შეაფასე მძღოლი')}</p>
              <div className="stars" role="group" aria-label={t('შეაფასე მძღოლი')}>
                {[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => act('rate', { stars: n })} aria-label={`${n}★`}>★</button>)}
              </div>
            </div>)}
        <RouteCard t={t} from={o.from_label} stops={o.stops} to={o.to_label} extra={extra}>
          <span>{t(o.tariff_name)} · {t(o.invoice ? 'ინვოისით' : 'ნაღდი')}</span>
          <b>{gel(o.price)}</b>
        </RouteCard>
        {o.extras?.length > 0 && !done && <p className="tnote"><Extras list={o.extras} t={t} /></p>}
        {o.comment && !done && <p className="tnote"><Icon name="chat" size={15} /> {o.comment}</p>}
        {cancellable && <PushButton target={{ order: token }} id={`order_${token}`} lang={lang} t={t} />}
        {done && <div className="two">
          <a className="btn" href={`/?repeat=${token}#order`}><Icon name="repeat" size={18} />{t('გამეორება')}</a>
          <a className="btn grey" href="/">{t('ახალი შეკვეთა')}</a>
        </div>}
        <div className="tpills">
          {canHelp && <button type="button" onClick={() => { setReport(''); setHelp(true); }}><Icon name="help" size={18} />{t('საჩივარი / ნივთი')}{answers > 0 && <em className="badge">{answers}</em>}</button>}
          {config?.dispatcher && <a href={`tel:${config.dispatcher}`}><Icon name="headset" size={18} />{t('დისპეტჩერი')}</a>}
          {['searching', 'assigned', 'arrived', 'ongoing'].includes(o.status) && <a href="/"><Icon name="plus" size={18} />{t('კიდევ ერთი მანქანა')}</a>}
          {cancellable && <button type="button" className="danger" onClick={cancel}><Icon name="close" size={18} />{t('გაუქმება')}</button>}
        </div>
        {(problem || error) && <p className="error" role="alert">{t(problem || error.message)}</p>}
      </div>

      {chat && live && (
        <ChatScreen title={o.driver_name} sub={`${o.car} · ${o.plate}`} phone={o.driver_phone} back={t('უკან')} call={t('დარეკვა')} onClose={() => setChat(false)}>
          <Chat url={`/api/orders/${token}/messages`} me="passenger" placeholder={t('შეტყობინება')} send={t('გაგზავნა')} />
        </ChatScreen>
      )}
      {help && (
        <div className="optsheet" onClick={(e) => e.target === e.currentTarget && setHelp(false)}>
          <div>
            <h3>{t('საჩივარი ან დარჩენილი ნივთი')}</h3>
            {o.support.map((r) => (
              <button type="button" className="btn grey" key={r.id} onClick={() => { setHelp(false); setThread(r.id); }}>
                {t(REPORTS[r.kind])} №{r.id}{r.closed && ` · ${t('დახურულია')}`}{r.unread > 0 && <em className="badge">{r.unread}</em>}
              </button>
            ))}
            {o.reports < 3 && <form className="tform" onSubmit={sendReport}>
              <select name="kind" aria-label={t('ტიპი')}>
                <option value="lost">{t('მანქანაში ნივთი დამრჩა')}</option>
                <option value="complaint">{t('საჩივარი')}</option>
                <option value="other">{t('სხვა')}</option>
              </select>
              <textarea name="body" rows={3} required minLength={5} maxLength={1000} placeholder={t('რა მოხდა?')} aria-label={t('რა მოხდა?')} />
              <button className="btn">{t('გაგზავნა')}</button>
            </form>}
            {report && <p role="status" className="meta">{t(report)}</p>}
            <button type="button" className="btn grey" onClick={() => setHelp(false)}>{t('დახურვა')}</button>
          </div>
        </div>
      )}
      {ticket && (
        <ChatScreen title={`${t(REPORTS[ticket.kind])} №${ticket.id}`} sub={ticket.closed ? t('დახურულია') : t('დისპეტჩერი')} back={t('უკან')} onClose={() => setThread(null)}>
          {ticket.body && <p className="tnote">{ticket.body}</p>}
          <Chat url={`/api/orders/${token}/support/${ticket.id}`} me="passenger" max={1000} placeholder={t('შეტყობინება')} send={t('გაგზავნა')}
            closed={ticket.closed ? t('საკითხი დახურულია') : ''} />
        </ChatScreen>
      )}
    </main>
  );
}
