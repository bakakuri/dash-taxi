'use client';
import { useState } from 'react';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import PushButton from '@/components/PushButton';
import { Action, PersonCard, RouteCard } from '@/components/trip';
import { api, gel, stamp, usePoll } from '@/lib/client';
import { useT } from '@/lib/i18n';
import Icon from '@/components/Icon';

const TITLES = { booked: 'ადგილი დაჯავშნილია', cancelled: 'ჯავშანი გაუქმდა', ride_cancelled: 'რეისი გაუქმდა', departed: 'რეისი გავიდა' };

export default function BookingView({ token }) {
  const { t, lang } = useT();
  const { data: b, error, reload } = usePoll(`/api/rides/${token}`, 10_000);
  const [problem, setProblem] = useState('');
  const cancel = async () => {
    if (!confirm(t('გავაუქმოთ ჯავშანი?'))) return;
    setProblem('');
    try { await api(`/api/rides/${token}`, {}); } catch (e) { setProblem(e.message); }
    reload();
  };
  if (!b) return <main className="center"><Logo /><p>{t(error ? error.message : 'იტვირთება…')}</p>{error && <a className="btn box" href="/rides">{t('სხვა რეისები')}</a>}</main>;
  return (
    <main className="panel narrow">
      <header><Logo /><LangSwitch /></header>
      <div className="tsheet tplain">
        <h1 role="status">{t(TITLES[b.state])}</h1>
        <p className="tnote warn"><b><Icon name="clock" size={15} /> {stamp(b.departs_at)}</b></p>
        <RouteCard t={t} from={b.from_label} to={b.to_label}>
          <span>{t('ადგილები')}: {b.seats} · {t('ნაღდი')}</span>
          <b>{gel(b.price * b.seats)}</b>
        </RouteCard>
        {b.pickup && <p className="tnote"><Icon name="pin" size={15} /> {t('ასაყვანი ადგილი')}: {b.pickup}</p>}
        {b.comment && <p className="tnote"><Icon name="chat" size={15} /> {b.comment}</p>}
        <PersonCard name={b.driver} sub={b.car} plate={b.plate} />
        {b.state === 'booked' && <>
          <div className="tactions">
            <Action icon="phone" tone="call" label={t('დარეკვა')} href={`tel:${b.driver_phone}`} />
            <Action icon="close" label={t('ჯავშნის გაუქმება')} onClick={cancel} />
          </div>
          <PushButton target={{ booking: token }} id={`ride_${token}`} lang={lang} t={t} />
        </>}
        <a className="btn grey" href="/rides">{t('სხვა რეისები')}</a>
        {(problem || error) && <p className="error" role="alert">{t(problem || error.message)}</p>}
      </div>
    </main>
  );
}
