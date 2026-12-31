'use client';
import { use, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import Chat from '@/components/Chat';
import { api, gel, usePoll } from '@/lib/client';
import { useT } from '@/lib/i18n';

const Map = dynamic(() => import('@/components/Map'), { ssr: false, loading: () => <div className="map" /> });
const TITLES = {
  scheduled: 'წინასწარი შეკვეთა მიღებულია', searching: 'ვეძებთ მძღოლს…', assigned: 'მძღოლი გზაშია', arrived: 'მძღოლი ადგილზეა',
  ongoing: 'მგზავრობა მიმდინარეობს', completed: 'მგზავრობა დასრულდა', cancelled: 'შეკვეთა გაუქმდა',
  expired: 'მძღოლი ვერ მოიძებნა',
};
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const when = (iso) => new Date(iso).toLocaleString('ka-GE', { timeZone: 'Asia/Tbilisi', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export default function OrderPage({ params }) {
  const { token } = use(params);
  const { t } = useT();
  const { data: o, error, reload } = usePoll(`/api/orders/${token}`);
  const { data: config } = usePoll('/api/config', 600_000);
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState(false);
  const [chat, setChat] = useState(false);
  const [seen, setSeen] = useState(0);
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
  const share = async () => {
    const url = `${window.location.origin}/share/${o.share_token}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Dash Taxi', url });
      else { await navigator.clipboard.writeText(url); setCopied(true); }
    } catch { /* მომხმარებელმა დახურა */ }
  };

  return (
    <main className="trip">
      <div className="tripmap"><Map tiles={config?.tiles} from={from} to={to} stops={o.stops} car={car} /></div>
      <div className="sheet rise" key={o.status}>
        <div className="row"><Logo /><LangSwitch /></div>
        <h1 role="status">{t(TITLES[o.status])}</h1>
        {o.status === 'assigned' && o.queued && <p>{t('მძღოლი ასრულებს წინა მგზავრობას და მოვა შენთან.')}</p>}
        {o.cancelled_by === 'noshow' && <p>{t('მძღოლი მოვიდა, მაგრამ მგზავრი არ გამოცხადდა.')}</p>}
        {o.wait && <p><b>⏱ {mmss(o.wait.waited)}</b> · {t('უფასო ლოდინი')} {o.wait.free} {t('წთ')} · {t('შემდეგ')} {gel(o.wait.perMin)}/{t('წთ')}
          {o.wait.waited > o.wait.free * 60 && <> · <b>+{gel(Math.ceil(o.wait.waited / 60 - o.wait.free) * o.wait.perMin)}</b></>}</p>}
        {o.scheduled_at && <p><b>🕑 {when(o.scheduled_at)}</b></p>}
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
            {o.wait_fee > 0 && <><br />{t('მათ შორის ლოდინი')} {gel(o.wait_fee)}</>}
            {o.debt > 0 && <><br />{t('მათ შორის წინა გაუქმების საფასური')} {gel(o.debt)}</>}</dd>
        </dl>
        {o.driver_phone && <a className="btn dark" href={`tel:${o.driver_phone}`}>{t('დარეკვა')}</a>}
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
        {!['searching', 'assigned', 'arrived', 'ongoing'].includes(o.status)
          ? <a className="btn" href="/">{t('ახალი შეკვეთა')}</a>
          : <a className="link" href="/">+ {t('კიდევ ერთი მანქანის გამოძახება')}</a>}
        {config?.dispatcher && <a className="btn grey" href={`tel:${config.dispatcher}`}>✆ {t('დარეკე დისპეტჩერს')}</a>}
        {(problem || error) && <p className="error" role="alert">{t(problem || error.message)}</p>}
      </div>
    </main>
  );
}
