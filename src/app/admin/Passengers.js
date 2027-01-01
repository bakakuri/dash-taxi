'use client';
import { useEffect, useState } from 'react';
import { api, gel, stamp, usePoll } from '@/lib/client';
import { Ico, Tag, Trip, Tiles, Sheet, Empty, Loading } from './ui';

export default function Passengers({ go, version }) {
  const [find, setFind] = useState('');
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => api(`/api/admin/passengers?q=${encodeURIComponent(find)}`)
      .then((d) => { if (!stale) { setList(d.passengers); setError(''); } }).catch((e) => !stale && setError(e.message)), 300);
    return () => { stale = true; clearTimeout(timer); };
  }, [find, version]);
  return (
    <>
      <input className="asearch" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="ძებნა: სახელი, ნომერი ან ID" aria-label="ძებნა" />
      {error && <p className="error">{error}</p>}
      {!list ? <Loading /> : list.length === 0 && <Empty>ვერ მოიძებნა.</Empty>}
      <div className="alist">{list?.map((p) => (
        <button className="acard aplain person" key={p.phone} onClick={() => go(`passengers/${p.phone}`)}>
          <span className="aavatar" aria-hidden="true">{(p.name || '?').slice(0, 1)}</span>
          <span>
            <b>{p.name}</b>
            <small>ID {p.uid} · {p.phone}{p.registered && ' · რეგისტრირებული'}</small>
            <small>{p.orders} შეკვეთა · {p.completed} შესრულდა{p.cancelled > 0 && ` · ${p.cancelled} გააუქმა`}</small>
          </span>
          <span className="end"><b>{p.spent > 0 ? gel(p.spent) : '—'}</b>{p.blocked && <span className="tag unpaid">დაბლოკილი</span>}<small>{stamp(p.last_at).slice(0, 5)}</small></span>
        </button>
      ))}</div>
    </>
  );
}

export function PassengerSheet({ phone, admin, save, go, close, notify, newOrder, version }) {
  const { data: p, error, reload } = usePoll(`/api/admin/passengers?phone=${encodeURIComponent(phone)}`, 30_000);
  useEffect(() => { reload(); }, [version]);
  if (!p) return <Sheet title="მგზავრი" onClose={close}>{error ? <p className="error">{error.message}</p> : <Loading />}</Sheet>;
  const note = async (e) => {
    e.preventDefault();
    if (await save('/api/admin/manage', { action: 'passenger.note', phone: p.phone, note: e.target.note.value })) notify('შენახულია');
  };
  const block = () => {
    const reason = window.prompt(`დავბლოკოთ ნომერი ${p.phone}? მიზეზი (არასავალდებულო):`, '');
    if (reason !== null) save('/api/admin/manage', { action: 'block.add', phone: p.phone, reason });
  };
  return (
    <Sheet title={p.name || p.phone} onClose={close}>
      <div className="actions">
        <a className="abtn" href={`tel:${p.phone}`}><Ico name="phone" /> {p.phone}</a>
        {!p.blocked && <button className="abtn primary" onClick={() => newOrder({ name: p.name, phone: p.phone })}>ახალი შეკვეთა</button>}
      </div>
      {p.uid && <p className="meta"><b>ID {p.uid}</b> · {p.registered ? 'რეგისტრირებულია' : 'რეგისტრაცია არ გაუვლია'}</p>}
      {p.blocked && <p className="error">ნომერი დაბლოკილია{typeof p.blocked === 'string' && `: ${p.blocked}`}</p>}
      <Tiles items={[['შეკვეთები', p.orders], ['შესრულდა', p.completed], ['გააუქმა', p.cancelled], ['დახარჯა', gel(p.spent)],
        ['შეფასება მძღოლებისგან', p.rating ? `★ ${p.rating}` : '—']]} />
      <form className="acard aform" onSubmit={note}>
        <textarea name="note" key={p.note} defaultValue={p.note} rows={2} maxLength={500} placeholder="შენიშვნა (მაგ.: მუდმივი კლიენტი)" aria-label="შენიშვნა" />
        <button className="abtn">შენიშვნის შენახვა</button>
      </form>
      <div className="acard">
        <h3>შეკვეთები</h3>
        {p.list.map((o) => (
          <button className="aplain line" key={o.id} onClick={() => go(`orders/${o.id}`)}>
            <span className="row"><small>№{o.id} · {stamp(o.created_at)} · {gel(o.price)}</small><Tag status={o.status} /></span>
            <Trip from={o.from_label} to={o.to_label} />
          </button>
        ))}
      </div>
      <div className="actions">
        {admin && p.registered && <button className="abtn" onClick={() => confirm('კოდი წაიშალოს? მგზავრი თავიდან დარეგისტრირდება ახალი კოდით, ID იგივე დარჩება.')
          && save('/api/admin/manage', { action: 'passenger.reset', phone: p.phone })}>კოდის განულება</button>}
        {!p.blocked ? <button className="abtn danger" onClick={block}>ნომრის დაბლოკვა</button>
          : admin && <button className="abtn" onClick={() => save('/api/admin/manage', { action: 'block.remove', phone: p.phone })}>განბლოკვა</button>}
      </div>
    </Sheet>
  );
}
