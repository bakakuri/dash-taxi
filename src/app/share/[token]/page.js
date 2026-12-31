'use client';
import { use } from 'react';
import dynamic from 'next/dynamic';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import { usePoll } from '@/lib/client';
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
  if (!o) return <main className="center"><Logo /><p>{t(error ? error.message : 'იტვირთება…')}</p></main>;
  return (
    <main className="trip">
      <div className="tripmap">
        <Map config={config} from={{ lat: o.from_lat, lon: o.from_lon }} to={o.kind === 'hourly' ? null : { lat: o.to_lat, lon: o.to_lon }} stops={o.stops}
          car={o.driver_lat != null ? { lat: o.driver_lat, lon: o.driver_lon } : null} />
      </div>
      <div className="sheet">
        <div className="row"><Logo /><LangSwitch /></div>
        <h1 role="status">{t(TITLES[o.status])}</h1>
        {o.driver_name && <div className="driver"><div><b>{o.driver_name}</b><span>{o.car} · {o.plate}</span></div></div>}
        <dl><dt>{t('საიდან')}</dt><dd>{o.from_label}</dd><dt>{t('სად')}</dt><dd>{o.to_label}</dd></dl>
      </div>
    </main>
  );
}
