'use client';
import { useState } from 'react';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import PushButton from '@/components/PushButton';
import { api, gel, stamp, usePoll } from '@/lib/client';
import { useT } from '@/lib/i18n';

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
  if (!b) return <main className="center"><Logo /><p>{t(error ? error.message : 'იტვირთება…')}</p></main>;
  return (
    <main className="panel narrow">
      <header><Logo /><LangSwitch /></header>
      <h1 role="status">{t(TITLES[b.state])}</h1>
      <dl>
        <dt>{t('მარშრუტი')}</dt><dd><b>{b.from_label} → {b.to_label}</b></dd>
        <dt>{t('გასვლა')}</dt><dd><b>{stamp(b.departs_at)}</b></dd>
        <dt>{t('ადგილები')} · {t('ნაღდი')}</dt><dd><b>{b.seats} · {gel(b.price * b.seats)}</b></dd>
        {b.pickup && <><dt>{t('ასაყვანი ადგილი')}</dt><dd>{b.pickup}</dd></>}
        {b.comment && <><dt>{t('კომენტარი')}</dt><dd>{b.comment}</dd></>}
        <dt>{t('მძღოლი')}</dt><dd>{b.driver} · {b.car} · {b.plate}</dd>
      </dl>
      {b.state === 'booked' && <>
        <a className="btn dark" href={`tel:${b.driver_phone}`}>{t('დარეკვა')}</a>
        <PushButton target={{ booking: token }} id={`ride_${token}`} lang={lang} t={t} />
        <button type="button" className="btn grey" onClick={cancel}>{t('ჯავშნის გაუქმება')}</button>
      </>}
      <a className="btn grey" href="/rides">{t('სხვა რეისები')}</a>
      {(problem || error) && <p className="error" role="alert">{t(problem || error.message)}</p>}
    </main>
  );
}
