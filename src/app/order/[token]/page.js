'use client';
import { use, useState } from 'react';
import dynamic from 'next/dynamic';
import Logo from '@/components/Logo';
import { api, gel, usePoll } from '@/lib/client';

const Map = dynamic(() => import('@/components/Map'), { ssr: false, loading: () => <div className="map" /> });
const TITLES = {
  searching: 'ვეძებთ მძღოლს…', assigned: 'მძღოლი გზაშია', arrived: 'მძღოლი ადგილზეა',
  ongoing: 'მგზავრობა მიმდინარეობს', completed: 'მგზავრობა დასრულდა', cancelled: 'შეკვეთა გაუქმდა',
  expired: 'მძღოლი ვერ მოიძებნა',
};

export default function OrderPage({ params }) {
  const { token } = use(params);
  const { data: o, error, reload } = usePoll(`/api/orders/${token}`);
  const { data: config } = usePoll('/api/config', 600_000);
  const [problem, setProblem] = useState('');
  const act = async (action, body = {}) => {
    setProblem('');
    try { await api(`/api/orders/${token}/${action}`, body); } catch (e) { setProblem(e.message); }
    reload();
  };
  if (!o) return <main className="center"><Logo /><p>{error ? error.message : 'იტვირთება…'}</p></main>;

  const from = { lat: o.from_lat, lon: o.from_lon }, to = { lat: o.to_lat, lon: o.to_lon };
  const car = o.driver_lat != null ? { lat: o.driver_lat, lon: o.driver_lon } : null;
  return (
    <main className="trip">
      <div className="tripmap"><Map tiles={config?.tiles} from={from} to={to} car={car} /></div>
      <div className="sheet rise" key={o.status}>
        <Logo />
        <h1 role="status">{TITLES[o.status]}</h1>
        {o.status === 'searching' && <div className="radar" aria-hidden="true"><img src="/img/eco.webp" alt="" /></div>}
        {o.driver_name && !['cancelled', 'expired'].includes(o.status) && (
          <div className="driver">
            <img src={`/img/${o.tariff}.webp`} alt="" />
            <div><b>{o.driver_name}</b><span>{o.car} · {o.plate}</span></div>
          </div>
        )}
        <dl>
          <dt>საიდან</dt><dd>{o.from_label}</dd>
          <dt>სად</dt><dd>{o.to_label}</dd>
          <dt>{o.tariff_name} · ნაღდი</dt><dd><b>{gel(o.price)}</b></dd>
        </dl>
        {o.driver_phone && <a className="btn dark" href={`tel:${o.driver_phone}`}>დარეკვა</a>}
        {['searching', 'assigned', 'arrived'].includes(o.status) && (
          <button className="btn grey" onClick={() => confirm('გავაუქმოთ შეკვეთა?') && act('cancel')}>გაუქმება</button>
        )}
        {o.status === 'completed' && (o.rating
          ? <p>მადლობა შეფასებისთვის: {'★'.repeat(o.rating)}</p>
          : <div className="stars" role="group" aria-label="შეაფასე მძღოლი">
              {[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => act('rate', { stars: n })} aria-label={`${n} ვარსკვლავი`}>★</button>)}
            </div>)}
        {['completed', 'cancelled', 'expired'].includes(o.status) && <a className="btn" href="/">ახალი შეკვეთა</a>}
        {(problem || error) && <p className="error" role="alert">{problem || error.message}</p>}
      </div>
    </main>
  );
}
