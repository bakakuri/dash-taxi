'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import AccountForm from '@/components/AccountForm';
import { useMe } from '@/lib/me';
import { api, gel, stamp, usePoll } from '@/lib/client';
import { useT } from '@/lib/i18n';
import Icon from '@/components/Icon';

const stored = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };

function Book({ ride, t, onFail, account }) {
  const router = useRouter();
  const [me] = useState(() => stored('dt_me', {}));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    setBusy(true); setError('');
    try {
      const { token } = await api('/api/rides', { ...f, ride: ride.id });
      try {
        localStorage.setItem('dt_me', JSON.stringify({ ...me, name: f.name, phone: f.phone }));
        localStorage.setItem('dt_rides', JSON.stringify([{ token, at: ride.departs_at, label: `${ride.from_label} → ${ride.to_label}` },
          ...stored('dt_rides', [])].slice(0, 20)));
      } catch { /* არ არის კრიტიკული */ }
      router.push(`/rides/${token}`);
    } catch (err) { setError(err.message); setBusy(false); onFail(); }
  };
  return (
    <form className="book" onSubmit={submit}>
      <div className="two">
        <input name="name" placeholder={t('სახელი')} aria-label={t('სახელი')} defaultValue={account.name || me.name} required maxLength={40} autoComplete="given-name" />
        <input name="phone" placeholder="5XX XX XX XX" aria-label="mobile" defaultValue={account.phone.replace('+995', '')} required inputMode="tel" autoComplete="tel" />
      </div>
      <label className="labelled">{t('რამდენი ადგილი')}
        <select name="seats">{Array.from({ length: ride.left }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1} · {gel(ride.price * (i + 1))}</option>)}</select>
      </label>
      <input name="pickup" placeholder={t('სად აგიყვანოს (არასავალდებულო)')} aria-label={t('სად აგიყვანოს (არასავალდებულო)')} maxLength={120} />
      {error && <p className="error" role="alert">{t(error)}</p>}
      <button className="btn" disabled={busy}>{t('დაჯავშნა')}</button>
      <p className="meta">{t('გადახდა ნაღდი ანგარიშსწორებით, მძღოლთან.')}</p>
    </form>
  );
}

export default function RidesView() {
  const { t } = useT();
  const { data, error, reload } = usePoll('/api/rides', 15_000);
  const { me, reload: reloadMe } = useMe();
  const [open, setOpen] = useState(null);
  const [mine, setMine] = useState([]);
  const [where, setWhere] = useState('');
  useEffect(() => { setMine(stored('dt_rides', []).filter((r) => new Date(r.at) > Date.now() - 86400_000)); }, []);
  const word = where.trim().toLowerCase();
  const rides = data?.rides.filter((r) => `${r.from_label} ${r.to_label}`.toLowerCase().includes(word));
  return (
    <main className="panel narrow">
      <header><Logo /><LangSwitch /></header>
      <h1>{t('ქალაქთაშორისი ადგილებით')}</h1>
      <p className="meta">{t('მძღოლი აცხადებს გასვლის დროს, შენ ჯავშნი ერთ ან რამდენიმე ადგილს.')}</p>
      {mine.length > 0 && <>
        <h2>{t('ჩემი ჯავშნები')}</h2>
        {mine.map((r) => <a className="job link-card" key={r.token} href={`/rides/${r.token}`}><b>{r.label}</b><p className="meta">{stamp(r.at)}</p></a>)}
      </>}
      <h2>{t('მომავალი რეისები')}</h2>
      {data?.rides.length > 3 && <input className="search" type="search" value={where} onChange={(e) => setWhere(e.target.value)}
        placeholder={t('ძებნა: საიდან ან სად')} aria-label={t('ძებნა: საიდან ან სად')} />}
      {!data && <p>{t(error ? error.message : 'იტვირთება…')}</p>}
      {rides?.length === 0 && <p>{t('ამ დროისთვის რეისი არ არის.')}</p>}
      {rides?.map((r) => (
        <article className="job" key={r.id}>
          <div className="row"><h2>{r.from_label} → {r.to_label}</h2><b className="nowrap">{gel(r.price)}</b></div>
          <p><b><Icon name="clock" size={16} /> {stamp(r.departs_at)}</b></p>
          <p className="meta">{r.driver} · {r.car}{r.rating ? ` · ★${r.rating}` : ''} · {r.left > 0 ? `${t('თავისუფალი ადგილი')}: ${r.left}` : t('ადგილები შევსებულია')}</p>
          {r.comment && <p className="meta"><Icon name="chat" size={15} /> {r.comment}</p>}
          {r.left > 0 && (open === r.id ? (me ? <Book ride={r} t={t} onFail={reload} account={me} /> : me === null && <AccountForm onDone={reloadMe} />)
            : <button type="button" className="btn" onClick={() => setOpen(r.id)}>{t('ადგილის დაჯავშნა')}</button>)}
        </article>
      ))}
      <a className="btn grey" href="/">{t('ტაქსის გამოძახება')}</a>
    </main>
  );
}
