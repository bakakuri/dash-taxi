'use client';
// ადმინის დაცვა: შესვლა კოდით ტელეფონის აპიდან და შესვლების ჟურნალი.
import { useState } from 'react';
import { api, usePoll } from '@/lib/client';
import { Ico, formData } from './ui';

export default function Security({ notify }) {
  const { data, reload } = usePoll('/api/admin/security', 15_000);
  const [setup, setSetup] = useState(null);
  const [error, setError] = useState('');
  if (!data) return null;
  const send = (action, done) => async (e) => {
    const form = e.target, fields = formData(e);
    setError('');
    try { const r = await api('/api/admin/security', { action, ...fields }); form.reset(); done(r); await reload(); }
    catch (err) { setError(err.message); }
  };
  const code = <input name="code" inputMode="numeric" autoComplete="one-time-code" placeholder="6 ციფრი აპიდან" aria-label="კოდი აპიდან" maxLength={7} required />;
  return (
    <section className="acard aset asec">
      <header><i><Ico name="lock" /></i><div><h3>უსაფრთხოება</h3>
        <p>{data.totp ? '✅ შესვლას პაროლი და ტელეფონის კოდი სჭირდება' : 'ახლა შესვლას მხოლოდ პაროლი სჭირდება'}</p></div></header>
      {data.totp ? (
        <form className="tariffrow" onSubmit={send('off', () => notify('კოდი გამოირთო'))}>{code}<button className="abtn">კოდის გამორთვა</button></form>
      ) : !setup ? (
        <form className="tariffrow" onSubmit={send('start', setSetup)}>
          <input name="password" type="password" placeholder="ადმინის პაროლი" aria-label="ადმინის პაროლი" autoComplete="current-password" required />
          <button className="abtn primary">კოდის ჩართვა</button>
        </form>
      ) : (
        <>
          <p className="ahint">1) დააყენე აპი „Google Authenticator“. 2) დააჭირე „აპში დამატება“. 3) ქვემოთ ჩაწერე აპში გამოსული 6 ციფრი.</p>
          <a className="abtn" href={setup.url}>აპში დამატება</a>
          <p className="ahint">თუ ღილაკმა აპი არ გახსნა, აპში ხელით ჩაწერე გასაღები:<code>{setup.secret.match(/.{4}/g).join(' ')}</code></p>
          <button type="button" className="link" onClick={() => navigator.clipboard.writeText(setup.secret).then(() => notify('დაკოპირდა'))}>გასაღების კოპირება</button>
          <form className="tariffrow" onSubmit={send('confirm', () => { setSetup(null); notify('კოდი ჩაირთო'); })}>{code}<button className="abtn primary">დადასტურება</button></form>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <details>
        <summary>შესვლების ჟურნალი</summary>
        <ul className="alogins">
          {data.logins.map((l) => (
            <li key={l.id} className={l.ok ? '' : 'bad'}>
              <b>{l.ok ? '✓' : '✕'} {l.name || 'ადმინი'}</b><small>{l.at}</small>
              <span>{l.device} · {l.ip}{!l.ok && ` · არასწორი ${l.note}`}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
