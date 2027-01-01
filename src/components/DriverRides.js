'use client';
import { useState } from 'react';
import { api, gel, stamp, usePoll } from '@/lib/client';

const STATUS = { open: '', done: 'დასრულდა', cancelled: 'გაუქმდა' };
// datetime-local-ის მნიშვნელობა ტელეფონის დროით.
const local = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export default function DriverRides() {
  const { data, error, reload } = usePoll('/api/driver/rides', 10_000);
  const [note, setNote] = useState('');
  const send = async (body) => {
    setNote('');
    try { await api('/api/driver/rides', body); reload(); return true; } catch (e) { setNote(e.message); reload(); return false; }
  };
  const create = async (e) => {
    e.preventDefault();
    const form = e.target, f = Object.fromEntries(new FormData(form));
    if (await send({ ...f, action: 'create', price: Math.round(Number(f.price.replace(',', '.')) * 100), departsAt: new Date(f.departs).toISOString() })) {
      form.reset();
      setNote('რეისი გამოქვეყნდა');
    }
  };
  return (
    <div>
      {!data && <p className="meta">{error ? error.message : 'იტვირთება…'}</p>}
      {data?.rides.map((r) => {
        const taken = r.bookings.reduce((n, b) => n + b.seats, 0);
        return (
          <div className="job" key={r.id}>
            <b>{r.from_label} → {r.to_label}</b>
            <p className="meta">{stamp(r.departs_at)} · {gel(r.price)} · დაჯავშნილი {taken}/{r.seats} {STATUS[r.status] && `· ${STATUS[r.status]}`}</p>
            {r.bookings.map((b, i) => (
              <p key={i} className="meta">{b.seats}× {b.name} · ID {b.uid} · <a href={`tel:${b.phone}`}>{b.phone}</a>{b.pickup && ` · ${b.pickup}`}</p>
            ))}
            {r.status === 'open' && new Date(r.departs_at) > Date.now() && <button type="button" className="link"
              onClick={() => confirm(taken ? `რეისზე ${taken} ადგილია დაჯავშნილი. გავაუქმოთ?` : 'გავაუქმოთ რეისი?') && send({ action: 'cancel', id: r.id })}>რეისის გაუქმება</button>}
          </div>
        );
      })}
      <form className="box" onSubmit={create}>
        <h3>ახალი რეისი</h3>
        <input name="from" placeholder="საიდან (მაგ. წალკა)" aria-label="საიდან" required maxLength={60} />
        <input name="to" placeholder="სად (მაგ. თბილისი, დიდუბე)" aria-label="სად" required maxLength={60} />
        <label className="labelled">გასვლის დრო<input type="datetime-local" name="departs" required min={local(Date.now() + 20 * 60_000)} /></label>
        <label className="labelled">თავისუფალი ადგილები
          <select name="seats" defaultValue="4">{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}</select>
        </label>
        <input name="price" placeholder="ერთი ადგილის ფასი, ₾" aria-label="ფასი" required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" />
        <input name="comment" placeholder="კომენტარი (არასავალდებულო)" aria-label="კომენტარი" maxLength={200} />
        <button className="btn">გამოქვეყნება</button>
        {data?.commission > 0 && <p className="meta">მოსაკრებელი: {data.commission}% დაჯავშნილი ადგილებიდან, გასვლის შემდეგ.</p>}
        {note && <p role="status" className="note">{note}</p>}
      </form>
    </div>
  );
}
