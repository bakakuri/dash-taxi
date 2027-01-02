'use client';
import { useEffect, useState } from 'react';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import AccountForm from '@/components/AccountForm';
import PlaceSheet, { PLACE_KEYS } from '@/components/PlaceSheet';
import { api } from '@/lib/client';
import { useMe } from '@/lib/me';
import { useT } from '@/lib/i18n';
import Icon from '@/components/Icon';

export default function ProfileView() {
  const { t } = useT();
  const { me, reload } = useMe();
  const [error, setError] = useState('');
  const [mine, setMine] = useState(null);
  const [placing, setPlacing] = useState('');
  useEffect(() => { if (me) api('/api/passenger?places=1').then((r) => setMine(r.places)).catch(() => {}); }, [me?.uid]);
  const logout = async () => {
    setError('');
    try { await api('/api/passenger', { action: 'logout' }); await reload(); } catch (e) { setError(e.message); }
  };
  return (
    <main className="panel narrow">
      <header><Logo /><LangSwitch /></header>
      <h1>{t('პროფილი')}</h1>
      {me === undefined && <p className="meta">{t('იტვირთება…')}</p>}
      {me && <>
        <div className="idcard"><b>{me.name}</b><span>{me.phone}</span><strong>ID {me.uid}</strong></div>
        {mine && <div className="myplaces">
          {PLACE_KEYS.map(([k, icon, name]) => (
            <button type="button" key={k} onClick={() => setPlacing(k)}><b className="ih"><Icon name={icon} size={18} />{t(name)}</b><small>{mine[k]?.label ?? `+ ${t('დამატება')}`}</small></button>
          ))}
        </div>}
        <a className="btn" href="/">{t('ახალი შეკვეთა')}</a>
        <a className="btn grey" href="/history">{t('ჩემი შეკვეთები')}</a>
        <button type="button" className="btn ghost" onClick={logout}><Icon name="logout" size={18} />{t('ანგარიშიდან გასვლა')}</button>
        {error && <p className="error" role="alert">{t(error)}</p>}
      </>}
      {me === null && <AccountForm onDone={reload} />}
      {me && placing && <PlaceSheet t={t} which={placing} saved={mine?.[placing]} onClose={() => setPlacing('')}
        onSaved={(places) => { setMine(places); setPlacing(''); }} />}
    </main>
  );
}
