'use client';
// მძღოლის რეგისტრაცია ორ ნაბიჯად, და მანქანის შეცვლის მოთხოვნა.
import { useEffect, useState } from 'react';
import CarClass, { emptyCar } from '@/components/CarClass';
import { api, usePoll } from '@/lib/client';
import { carModel, carTitle, findCar, OTHER } from '@/lib/classes';

export default function DriverRegister({ onDone, onLogin }) {
  const { data: rules } = usePoll('/api/driver/rules', 600_000);
  const [step, setStep] = useState(1);
  const [me, setMe] = useState({ name: '', phone: '', password: '' });
  const [car, setCar] = useState(emptyCar);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setMe({ ...me, [key]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (step === 1) { setStep(2); return; }
    setBusy(true);
    try {
      await api('/api/driver/register', { ...me, ...car });
      // პირდაპირ კაბინეტში, სადაც ფოტოები უნდა ატვირთოს.
      await api('/api/driver/login', { phone: me.phone, password: me.password }).then(onDone, () => onLogin('განაცხადი მიღებულია. შედი და ატვირთე ფოტოები.'));
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <form className="box" onSubmit={submit}>
      <h1>მძღოლის რეგისტრაცია</h1>
      <p className="meta">ნაბიჯი {step}/2: {step === 1 ? 'შენ შესახებ' : 'მანქანა'}</p>
      {step === 1 ? (
        <>
          <input value={me.name} onChange={set('name')} placeholder="სახელი და გვარი" aria-label="სახელი და გვარი" autoComplete="name" minLength={2} required />
          <input value={me.phone} onChange={set('phone')} placeholder="5XX XX XX XX" aria-label="მობილური" inputMode="tel" autoComplete="tel" required />
          <input value={me.password} onChange={set('password')} type="password" placeholder="პაროლი (მინ. 8)" aria-label="პაროლი" autoComplete="new-password" minLength={8} required />
        </>
      ) : <CarClass value={car} onChange={setCar} rules={rules} />}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{step === 1 ? 'შემდეგი' : 'განაცხადის გაგზავნა'}</button>
      {step === 2 && <button type="button" className="link" onClick={() => { setStep(1); setError(''); }}>უკან</button>}
    </form>
  );
}

// კაბინეტიდან: ახალი მანქანა ან შესწორებული მონაცემები. from: წინა მონაცემები ფორმის შესავსებად.
export function CarRequest({ from, reload }) {
  const { data: rules } = usePoll('/api/driver/rules', 600_000);
  const [car, setCar] = useState(() => ({
    brand: '', model: '', plate: from.plate ?? '', color: from.color ?? '',
    year: String(from.year ?? ''), seats: String(from.seats ?? ''), ac: !!from.ac,
  }));
  // ახლანდელი მანქანა სიაში: ძველად ხელით ჩაწერილს მარკა მაინც ეპოვება.
  useEffect(() => {
    const name = carModel(from.car ?? '', from.color), found = rules && findCar(name, rules.brands);
    if (!found) return;
    const model = found.model !== OTHER || name === carTitle(found.brand, OTHER) ? found.model : '';
    setCar((c) => (c.brand ? c : { ...c, brand: found.brand, model }));
  }, [rules]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api('/api/driver/class', car); await reload(); }
    catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <form className="box" onSubmit={submit}>
      <CarClass value={car} onChange={setCar} rules={rules} />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>მოთხოვნის გაგზავნა</button>
    </form>
  );
}
