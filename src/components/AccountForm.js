'use client';
// რეგისტრაცია და შესვლა ერთი ფორმით: სახელი, ნომერი, კოდი.
import { useState } from 'react';
import { api } from '@/lib/client';
import { useT } from '@/lib/i18n';

export default function AccountForm({ onDone }) {
  const { t } = useT();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    setBusy(true); setError('');
    try { await api('/api/passenger', body); await onDone(); } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <form className="box" onSubmit={submit}>
      <input name="name" placeholder={t('სახელი')} aria-label={t('სახელი')} maxLength={40} autoComplete="given-name" />
      <input name="phone" placeholder="5XX XX XX XX" aria-label="mobile" required inputMode="tel" autoComplete="tel" />
      <input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4,6}" maxLength={6} required
        placeholder={t('კოდი (4 ციფრი)')} aria-label={t('კოდი (4 ციფრი)')} autoComplete="off" />
      {error && <p className="error" role="alert">{t(error)}</p>}
      <button className="btn" disabled={busy}>{t('რეგისტრაცია / შესვლა')}</button>
      <p className="meta">{t('პირველად ხარ? მოიფიქრე კოდი. უკვე გაქვს ანგარიში? ჩაწერე შენი კოდი.')}</p>
    </form>
  );
}
