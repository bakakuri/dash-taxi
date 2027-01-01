'use client';
import { useState } from 'react';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import { api } from '@/lib/client';
import { useMe } from '@/lib/me';
import { useT } from '@/lib/i18n';

export default function ProfileView() {
  const { t } = useT();
  const { me, reload } = useMe();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (body) => {
    setBusy(true); setError('');
    try { await api('/api/passenger', body); await reload(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const submit = (e) => { e.preventDefault(); send(Object.fromEntries(new FormData(e.target))); };
  return (
    <main className="panel narrow">
      <header><Logo /><LangSwitch /></header>
      <h1>{t('პროფილი')}</h1>
      {me === undefined && <p className="meta">{t('იტვირთება…')}</p>}
      {me && <>
        <div className="idcard"><b>{me.name}</b><span>{me.phone}</span><strong>ID {me.uid}</strong></div>
        <a className="btn" href="/">{t('ახალი შეკვეთა')}</a>
        <a className="btn grey" href="/history">{t('ჩემი შეკვეთები')}</a>
        <button type="button" className="link" disabled={busy} onClick={() => send({ action: 'logout' })}>{t('ანგარიშიდან გასვლა')}</button>
      </>}
      {me === null && (
        <form className="box" onSubmit={submit}>
          <input name="name" placeholder={t('სახელი')} aria-label={t('სახელი')} maxLength={40} autoComplete="given-name" />
          <input name="phone" placeholder="5XX XX XX XX" aria-label="mobile" required inputMode="tel" autoComplete="tel" />
          <input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4,6}" maxLength={6} required
            placeholder={t('კოდი (4 ციფრი)')} aria-label={t('კოდი (4 ციფრი)')} autoComplete="off" />
          {error && <p className="error" role="alert">{t(error)}</p>}
          <button className="btn" disabled={busy}>{t('რეგისტრაცია / შესვლა')}</button>
          <p className="meta">{t('პირველად ხარ? მოიფიქრე კოდი. უკვე გაქვს ანგარიში? ჩაწერე შენი კოდი.')}</p>
        </form>
      )}
    </main>
  );
}
