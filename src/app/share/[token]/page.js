'use client';
import { use, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import { PersonCard, Progress, RouteCard } from '@/components/trip';
import { api, usePoll } from '@/lib/client';
import { useT } from '@/lib/i18n';

const Map = dynamic(() => import('@/components/Map'), { ssr: false, loading: () => <div className="map" /> });
const TITLES = {
  scheduled: 'წინასწარი შეკვეთა მიღებულია', searching: 'ვეძებთ მძღოლს…', assigned: 'მძღოლი გზაშია', arrived: 'მძღოლი ადგილზეა',
  ongoing: 'მგზავრობა მიმდინარეობს', completed: 'მგზავრობა დასრულდა', cancelled: 'შეკვეთა გაუქმდა', expired: 'მძღოლი ვერ მოიძებნა',
};

export default function SharePage({ params }) {
  const { token } = use(params);
  const { t } = useT();
  const { data: o, error } = usePoll(`/api/share/${token}`, 4000);
  const { data: config } = usePoll('/api/config', 600_000);
  const [path, setPath] = useState(null);
  useEffect(() => { api(`/api/orders/${token}/path`).then((r) => setPath(r.path)).catch(() => {}); }, [token]);
  if (!o) return <main className="center"><Logo /><p>{t(error ? error.message : 'იტვირთება…')}</p></main>;
  return (
    <main className="trip">
      <div className="tripmap">
        <Map config={config} from={{ lat: o.from_lat, lon: o.from_lon }} to={o.kind === 'hourly' ? null : { lat: o.to_lat, lon: o.to_lon }} stops={o.stops}
          car={o.driver_lat != null ? { lat: o.driver_lat, lon: o.driver_lon } : null} path={path?.length ? path : null} plain />
        <div className="tlang"><LangSwitch /></div>
      </div>
      <div className="sheet tsheet">
        <header>
          <h1 role="status">{t(TITLES[o.status])}</h1>
          <Progress status={o.status} />
        </header>
        {o.driver_name && <PersonCard name={o.driver_name} sub={o.car} plate={o.plate} />}
        <RouteCard t={t} from={o.from_label} stops={o.stops} to={o.to_label} />
        <a className="btn" href="/">{t('ტაქსის გამოძახება')}</a>
      </div>
    </main>
  );
}
