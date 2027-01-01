'use client';
import { use, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import Chat from '@/components/Chat';
import PushButton from '@/components/PushButton';
import { api, gel, usePoll, stamp } from '@/lib/client';
import { useT } from '@/lib/i18n';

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
  const help = useRef(null);
  const [inApp, setInApp] = useState(false);
  useEffect(() => setInApp(!!window.DashClient), []);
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
  if (!o) return <main className="center"><Logo /><p>{t(error ? error.message : 'იტვირთება…')}</p></main>;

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

  return (
    <main className={`trip${inApp ? ' inapp' : ''}`}>
      <div className="tripmap"><Map config={config} from={from} to={to} stops={o.stops} car={car} /></div>
      <div className="sheet rise" key={o.status}>
        <div className="row"><Logo /><LangSwitch /></div>
        <h1 role="status">{t(TITLES[o.status])}</h1>
        {answers > 0 && <button type="button" className="btn" onClick={() => {
          setThread(o.support.find((r) => r.unread).id);
          help.current.open = true;
          help.current.scrollIntoView({ behavior: 'smooth' });
        }}>✉ {t('დისპეტჩერმა გიპასუხა')}</button>}
        {o.status === 'assigned' && o.queued && <p>{t('მძღოლი ასრულებს წინა მგზავრობას და მოვა შენთან.')}</p>}
        {o.cancelled_by === 'noshow' && <p>{t('მძღოლი მოვიდა, მაგრამ მგზავრი არ გამოცხადდა.')}</p>}
        {o.wait && <p><b>⏱ {mmss(o.wait.waited)}</b> · {t('უფასო ლოდინი')} {o.wait.free} {t('წთ')} · {t('შემდეგ')} {gel(o.wait.perMin)}/{t('წთ')}
          {o.wait.waited > o.wait.free * 60 && <> · <b>+{gel(Math.ceil(o.wait.waited / 60 - o.wait.free) * o.wait.perMin)}</b></>}</p>}
        {o.scheduled_at && <p><b>🕑 {stamp(o.scheduled_at)}</b></p>}
        {o.status === 'searching' && <div className="radar" aria-hidden="true"><img src="/img/eco.webp" alt="" /></div>}
        {o.driver_name && !['cancelled', 'expired'].includes(o.status) && (
          <div className="driver">
            <img src={`/img/${o.tariff}.webp`} alt="" />
            <div><b>{o.driver_name}</b><span>{o.car} · {o.plate}</span></div>
          </div>
        )}
        <dl>
          <dt>{t('საიდან')}</dt><dd>{o.from_label}</dd>
          {o.stops.map((s, i) => <div key={i}><dt>{t('გაჩერება')} {i + 1}</dt><dd>{s.label}</dd></div>)}
          <dt>{t('სად')}</dt><dd>{o.to_label}</dd>
          {o.comment && <><dt>{t('კომენტარი მძღოლს')}</dt><dd>{o.comment}</dd></>}
          <dt>{t(o.tariff_name)} · {t(o.invoice ? 'ინვოისით' : 'ნაღდი')}</dt>
          <dd><b>{gel(o.price)}</b>{o.discount > 0 && ` (${t('ფასდაკლება')} ${gel(o.discount)})`}
            {o.surge > 1 && <><br />{t('პიკის საათი')} ×{Number(o.surge.toFixed(2))}</>}
            {o.night > 0 && <><br />{t('მათ შორის ღამის ნამატი')} {gel(o.night)}</>}
            {o.wait_fee > 0 && <><br />{t('მათ შორის ლოდინი')} {gel(o.wait_fee)}</>}
            {o.debt > 0 && <><br />{t('მათ შორის წინა გაუქმების საფასური')} {gel(o.debt)}</>}</dd>
        </dl>
        {o.driver_phone && <a className="btn dark" href={`tel:${o.driver_phone}`}>{t('დარეკვა')}</a>}
        {['scheduled', 'searching', 'assigned', 'arrived'].includes(o.status) && <PushButton target={{ order: token }} id={`order_${token}`} lang={lang} t={t} />}
        {live && <div className="chatbox">
          <button type="button" className="btn grey" aria-expanded={chat} onClick={() => setChat(!chat)}>
            ✉ {t('ჩატი მძღოლთან')}{unread > 0 && !chat && <em className="badge">{unread}</em>}
          </button>
          {chat && <Chat url={`/api/orders/${token}/messages`} me="passenger" placeholder={t('შეტყობინება')} send={t('გაგზავნა')} />}
        </div>}
        {live && o.share_token && <div className="two">
          <button className="btn grey" onClick={share}>{t(copied ? 'ბმული დაკოპირდა' : 'მარშრუტის გაზიარება')}</button>
          <a className="btn sos" href="tel:112">SOS · 112</a>
        </div>}
        {['scheduled', 'searching', 'assigned', 'arrived'].includes(o.status) && (
          <button className="btn grey" onClick={() => confirm(o.cancel_fee ? `${t('გაუქმების საფასური')}: ${gel(o.cancel_fee)}. ${t('დაემატება შემდეგ შეკვეთას.')} ${t('გავაუქმოთ შეკვეთა?')}` : t('გავაუქმოთ შეკვეთა?')) && act('cancel')}>{t('გაუქმება')}</button>
        )}
        {o.status === 'completed' && (o.rating
          ? <p>{t('მადლობა შეფასებისთვის')}: {'★'.repeat(o.rating)}</p>
          : <div className="stars" role="group" aria-label={t('შეაფასე მძღოლი')}>
              {[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => act('rate', { stars: n })} aria-label={`${n}★`}>★</button>)}
            </div>)}
        {['completed', 'cancelled', 'expired'].includes(o.status) && <a className="btn" href={`/?repeat=${token}#order`}>↻ {t('გაიმეორე შეკვეთა')}</a>}
        {(o.driver_name || o.support.length > 0 || ['cancelled', 'expired'].includes(o.status)) && <details className="report" ref={help}>
          <summary>{t('საჩივარი ან დარჩენილი ნივთი')}{answers > 0 && <em className="badge">{answers}</em>}</summary>
          {o.support.map((r) => (
            <div className="thread" key={r.id}>
              <button type="button" className="btn grey" aria-expanded={thread === r.id} onClick={() => setThread(thread === r.id ? null : r.id)}>
                <span>{t(REPORTS[r.kind])} №{r.id}{r.closed && ` · ${t('დახურულია')}`}</span>
                {r.unread > 0 && thread !== r.id && <em className="badge">{r.unread}</em>}
              </button>
              {thread === r.id && <>
                {r.body && <p className="note">{r.body}</p>}
                <Chat url={`/api/orders/${token}/support/${r.id}`} me="passenger" max={1000} placeholder={t('შეტყობინება')} send={t('გაგზავნა')}
                  closed={r.closed ? t('საკითხი დახურულია') : ''} />
              </>}
            </div>
          ))}
          {o.reports < 3 && <form onSubmit={sendReport}>
            <select name="kind" aria-label={t('ტიპი')}>
              <option value="lost">{t('მანქანაში ნივთი დამრჩა')}</option>
              <option value="complaint">{t('საჩივარი')}</option>
              <option value="other">{t('სხვა')}</option>
            </select>
            <textarea name="body" rows={3} required minLength={5} maxLength={1000} placeholder={t('რა მოხდა?')} aria-label={t('რა მოხდა?')} />
            <button className="btn grey">{t('გაგზავნა')}</button>
          </form>}
          {report && <p role="status" className="meta">{t(report)}</p>}
        </details>}
        {!['searching', 'assigned', 'arrived', 'ongoing'].includes(o.status)
          ? <a className={['completed', 'cancelled', 'expired'].includes(o.status) ? 'btn grey' : 'btn'} href="/">{t('ახალი შეკვეთა')}</a>
          : <a className="link" href="/">+ {t('კიდევ ერთი მანქანის გამოძახება')}</a>}
        {config?.dispatcher && <a className="btn grey" href={`tel:${config.dispatcher}`}>✆ {t('დარეკე დისპეტჩერს')}</a>}
        {(problem || error) && <p className="error" role="alert">{t(problem || error.message)}</p>}
      </div>
    </main>
  );
}
