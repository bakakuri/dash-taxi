'use client';
// საჩივრები: სია და თითო საჩივრის გვერდი ცოცხალი ჩათით.
import { useState } from 'react';
import Chat from '@/components/Chat';
import { gel, stamp } from '@/lib/client';
import { Chips, Empty, Kv, Sheet, Tag, Loading } from './ui';

const KINDS = { lost: 'დარჩენილი ნივთი', complaint: 'საჩივარი', other: 'სხვა' };
const unread = (r) => r.unread_passenger + r.unread_driver;
const State = ({ r }) => <span className={`tag ${r.resolved_at ? 'completed' : 'pending'}`}>{r.resolved_at ? 'მოგვარებული' : 'ღია'}</span>;

export default function Complaints({ reports, go }) {
  const [filter, setFilter] = useState('open');
  const open = reports.filter((r) => !r.resolved_at);
  const list = filter === 'open' ? open : filter === 'done' ? reports.filter((r) => r.resolved_at) : reports;
  return (
    <>
      <Chips label="ფილტრი" value={filter} onChange={setFilter} options={[['open', 'ღია', open.length], ['done', 'მოგვარებული'], ['all', 'ყველა']]} />
      {list.length === 0 && <div className="acard"><Empty>{filter === 'open' ? 'ღია საჩივარი არ არის.' : 'აქ ცარიელია.'}</Empty>
        <p className="ahint">მგზავრი წერს თავისი შეკვეთის გვერდიდან („საჩივარი ან დარჩენილი ნივთი“), მძღოლი კი კაბინეტის მენიუდან. შეტყობინება აქ გამოჩნდება.</p></div>}
      <div className="alist">{list.map((r) => (
        <button className={`acard acomplaint ${unread(r) ? 'new' : ''}`} key={r.id} onClick={() => go(`complaints/${r.id}`)}>
          <span className="row"><b>{KINDS[r.kind]} №{r.id}</b>{unread(r) > 0 ? <em className="badge">{unread(r)} ახალი</em> : <State r={r} />}</span>
          <span className="body">{r.body}</span>
          <small><b>{r.author === 'driver' ? 'წერს მძღოლი' : 'წერს მგზავრი'}</b> · შეკვეთა №{r.order_id} · {stamp(r.created_at)}</small>
          <small>👤 {r.customer_name} · ID {r.uid} · {r.customer_phone}</small>
          <small>🚕 {r.driver ? `${r.driver} · ${r.car} · ${r.plate}` : 'მძღოლი არ ჰყოლია'}</small>
        </button>
      ))}</div>
    </>
  );
}

export function ComplaintSheet({ r, loaded, save, go, close }) {
  const [side, setSide] = useState(null);
  if (!r) return <Sheet title="საჩივარი" onClose={close}>{loaded ? <Empty>ვერ მოიძებნა.</Empty> : <Loading />}</Sheet>;
  const current = side ?? r.author;
  const who = (key, label, count) => (
    <button key={key} aria-pressed={current === key} onClick={() => setSide(key)}>{label}{count > 0 && key !== current && <em className="badge">{count}</em>}</button>
  );
  return (
    <Sheet title={`${KINDS[r.kind]} №${r.id}`} onClose={close}>
      <div className="acard">
        <div className="row"><b>{r.author === 'driver' ? 'წერს მძღოლი' : 'წერს მგზავრი'}</b><State r={r} /></div>
        <p className="anote">{r.body}</p>
        <p className="meta">{stamp(r.created_at)}</p>
      </div>
      <div className="acard">
        <Kv k="მგზავრი">{r.customer_name} · ID {r.uid}<br /><a href={`tel:${r.customer_phone}`}>{r.customer_phone}</a></Kv>
        <Kv k="მძღოლი">{r.driver ? <>{r.driver}<br /><a href={`tel:${r.driver_phone}`}>{r.driver_phone}</a></> : '—'}</Kv>
        <Kv k="მანქანა">{r.car ? `${r.car} · ${r.plate}` : '—'}</Kv>
        <Kv k={`შეკვეთა №${r.order_id}`}><Tag status={r.order_status} /> {gel(r.price)}</Kv>
        <Kv k="მარშრუტი">{r.from_label} → {r.to_label}</Kv>
        <div className="actions">
          <button className="abtn" onClick={() => go(`orders/${r.order_id}`)}>შეკვეთის ნახვა</button>
          {r.driver_id && <button className="abtn" onClick={() => go(`drivers/${r.driver_id}`)}>მძღოლის ბარათი</button>}
        </div>
      </div>
      <div className="acard">
        <h3>ჩათი</h3>
        <div className="atabs" role="group" aria-label="ვის წერ">{who('passenger', 'მგზავრთან', r.unread_passenger)}{who('driver', 'მძღოლთან', r.unread_driver)}</div>
        <p className="ahint">ორი ცალკე საუბარია: მგზავრი და მძღოლი ერთმანეთის ნაწერს ვერ ხედავენ.</p>
        {current === 'driver' && !r.driver_id ? <Empty>ამ შეკვეთას მძღოლი არ ჰყოლია.</Empty> : (
          <Chat key={current} url={`/api/admin/support/${r.id}?side=${current}`} me="staff" max={1000} placeholder="პასუხი…" send="გაგზავნა"
            closed={r.resolved_at ? 'საკითხი დახურულია. მისაწერად ხელახლა გახსენი.' : ''} />
        )}
      </div>
      {r.resolved_at
        ? <button className="abtn wide" onClick={() => save('/api/admin/manage', { action: 'report.reopen', id: r.id })}>ხელახლა გახსნა</button>
        : <button className="abtn dark wide" onClick={() => confirm('მოგვარდა? ჩათი დაიხურება.') && save('/api/admin/manage', { action: 'report.resolve', id: r.id })}>✓ მოგვარებულია</button>}
    </Sheet>
  );
}
