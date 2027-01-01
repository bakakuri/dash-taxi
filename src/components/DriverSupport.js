'use client';
import { useState } from 'react';
import Chat from '@/components/Chat';
import { api, usePoll } from '@/lib/client';

const KINDS = { complaint: 'საჩივარი', lost: 'დარჩენილი ნივთი', other: 'სხვა' };

// მძღოლის საუბარი დისპეტჩერთან საჩივარზე. version იცვლება, როცა ახალი პასუხი მოდის.
export default function DriverSupport({ version }) {
  const { data, reload } = usePoll('/api/driver/support', 8000);
  const [open, setOpen] = useState(null);
  const [note, setNote] = useState('');
  if (!data) return <p className="meta">იტვირთება…</p>;
  const send = async (e) => {
    e.preventDefault();
    const form = e.target;
    setNote('');
    try {
      const { id } = await api('/api/driver/support', Object.fromEntries(new FormData(form)));
      form.reset();
      await reload();
      setOpen(id);
    } catch (err) { setNote(err.message); }
  };
  return (
    <>
      {data.threads.map((r) => (
        <div className="thread" key={r.id}>
          <button type="button" className="btn grey" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
            <span>{KINDS[r.kind]} №{r.id} · შეკვეთა №{r.order_id}{r.closed && ' · დახურულია'}</span>
            {r.unread > 0 && open !== r.id && <em className="badge">{r.unread}</em>}
          </button>
          {open === r.id && <>
            <p className="meta">{r.from_label} → {r.to_label}</p>
            {r.body && <p className="note">{r.body}</p>}
            <Chat url={`/api/driver/support/${r.id}`} me="driver" max={1000} placeholder="შეტყობინება" send="გაგზავნა"
              closed={r.closed ? 'საკითხი დახურულია' : ''} version={version} />
          </>}
        </div>
      ))}
      {data.orders.length === 0 ? <p className="meta">საჩივარი შეკვეთაზე იწერება. პირველი შეკვეთის შემდეგ აქედან მისწერ.</p> : (
        <form className="box" onSubmit={send}>
          <b>ახალი საჩივარი</b>
          <select name="order_id" aria-label="შეკვეთა" required>
            {data.orders.map((o) => <option key={o.id} value={o.id}>№{o.id} · {o.at} · {o.from_label} → {o.to_label}</option>)}
          </select>
          <select name="kind" aria-label="ტიპი">
            <option value="complaint">საჩივარი</option>
            <option value="lost">მგზავრს ნივთი დარჩა</option>
            <option value="other">სხვა (ფასი, გადახდა)</option>
          </select>
          <textarea name="body" rows={3} required minLength={5} maxLength={1000} placeholder="რა მოხდა?" aria-label="რა მოხდა?" />
          <button className="btn">გაგზავნა</button>
          {note && <p className="error" role="alert">{note}</p>}
        </form>
      )}
    </>
  );
}
