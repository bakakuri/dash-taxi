'use client';
import { useEffect, useMemo, useState } from 'react';
import { gel, stamp, usePoll } from '@/lib/client';
import { DOC_LABELS, docsFor, classChecks } from '@/lib/classes';
import Earnings from '@/components/Earnings';
import { CLASSES, Ico, Tag, Trip, Chips, Tiles, Sheet, Empty, Loading, Money, formData, tetri } from './ui';
import { AdminMap } from './Orders';

const FILTERS = [['', 'ყველა'], ['online', 'ხაზზე'], ['pending', 'დასადასტურებელი'], ['unpaid', 'გადაუხდელი'], ['blocked', 'დაბლოკილი']];

// გადახდის მიღება ან ბალანსის ხელით შეცვლა.
export const pay = (save, id, amount, question) => {
  const v = window.prompt(question, amount);
  if (v) save('/api/admin/manage', { action: 'driver.payment', id, amount: tetri(v.replace(',', '.')) });
};
const approve = (save, d) => (docsFor(d.class).every((k) => d.docs.includes(k)) || confirm('დოკუმენტები არასრულია. მაინც დავადასტუროთ?'))
  && save(`/api/admin/drivers/${d.id}`, { status: 'approved' });

const Avatar = ({ d }) => <span className={`aavatar ${d.status === 'approved' && d.online ? (d.busy ? 'busy' : 'on') : ''}`} aria-hidden="true">{d.name.slice(0, 1)}</span>;

export default function Drivers({ data, admin, save, go, find, setFind, filter, setFilter }) {
  const { drivers, stats } = data;
  return (
    <>
      <input className="asearch" type="search" value={find} onChange={(e) => setFind(e.target.value)}
        placeholder="ძებნა: სახელი, ნომერი, მანქანა, სახ. ნომერი, №" aria-label="ძებნა" />
      <Chips label="ფილტრი" value={filter} onChange={setFilter}
        options={FILTERS.filter(([v]) => admin || v !== 'unpaid').map(([v, l]) => [v, l, v === 'pending' ? stats.pending : v === 'unpaid' ? stats.unpaid : 0])} />
      {admin && <button className="abtn primary" onClick={() => go('drivers/new')}><Ico name="plus" /> მძღოლის დამატება</button>}
      {drivers.length === 0 && <Empty>ვერ მოიძებნა.</Empty>}
      <div className="alist">{drivers.map((d) => (
        <div className="acard" key={d.id}>
          <button className="aplain person" onClick={() => go(`drivers/${d.id}`)}>
            <Avatar d={d} />
            <span>
              <b>{d.name} {d.vip && <span className="tag vip">VIP</span>}</b>
              <small>{d.car} · {d.plate} · {CLASSES[d.class]}{d.rating ? ` · ★${d.rating}` : ''}</small>
              <small>{d.status !== 'approved' ? '' : d.online ? (d.busy ? 'მგზავრობაზეა' : 'ხაზზეა, თავისუფალია') : 'ხაზგარეშე'}</small>
              {d.wants && <small><span className="tag wants">ითხოვს: {CLASSES[d.wants]}</span></small>}
            </span>
            <span className="end">
              {d.status !== 'approved' && <Tag status={d.status} />}
              {admin && d.balance !== 0 && <b><Money value={d.balance} /></b>}
              {d.overdue > 0 && <span className="tag unpaid">გადაუხდელი</span>}
            </span>
          </button>
          <div className="actions">
            <a className="abtn" href={`tel:${d.phone}`}><Ico name="phone" /> {d.phone}</a>
            {admin && d.wants ? <button className="abtn primary" onClick={() => go(`drivers/${d.id}`)}>განხილვა</button>
              : admin && d.status === 'pending' && <button className="abtn primary" onClick={() => approve(save, d)}>დადასტურება</button>}
            {admin && d.overdue > 0 && <button className="abtn primary" onClick={() => pay(save, d.id, (-d.balance / 100).toFixed(2), `${d.name}: მიიღე გადახდა? თანხა ₾`)}>გადახდა</button>}
          </div>
        </div>
      ))}</div>
    </>
  );
}

// მძღოლის მოთხოვნა: პირობები, ფოტოები და გადაწყვეტილება.
function RequestCard({ d, request, rules, docDates, save, notify }) {
  const [cls, setCls] = useState(request.class);
  useEffect(() => setCls(request.class), [request.id, request.class]);
  const checks = classChecks(cls, request, rules), kinds = docsFor(cls);
  const ready = kinds.filter((k) => d.docs.includes(k)).length;
  const decide = async (body, done) => {
    if (await save('/api/admin/manage', { action: 'class.decide', request: request.id, ...body })) notify(done);
  };
  const accept = () => {
    const short = ready < kinds.length || checks.some(([ok]) => ok === false);
    if (confirm(short ? `პირობები ან ფოტოები სრული არ არის. მაინც დავადასტუროთ (${CLASSES[cls]})?` : `დავადასტუროთ: ${d.name}, ${CLASSES[cls]}?`)) decide({ approve: true, class: cls }, 'დადასტურდა');
  };
  const reject = () => {
    const reason = window.prompt('უარის მიზეზი (მძღოლი დაინახავს):');
    if (reason?.trim()) decide({ approve: false, reason }, 'უარი გაიგზავნა');
  };
  return (
    <div className="acard areq">
      <h3>კლასის მოთხოვნა: {CLASSES[request.class]}</h3>
      <p className="who"><b>{request.car}</b>, {request.color} · {request.plate}</p>
      <p className="meta">{request.year} წელი · {request.seats} ადგილი · {request.ac ? 'კონდიციონერი აქვს' : 'კონდიციონერი არ აქვს'} · {stamp(request.created_at)}</p>
      <label className="meta">რომელი კლასით დავადასტუროთ
        <ClassSelect value={cls} key={cls} onChange={(e) => setCls(e.target.value)} />
      </label>
      <ul className="achecks">
        {checks.map(([ok, label]) => (
          <li key={label} className={ok === false ? 'no' : ok ? 'yes' : 'see'}><Ico name={ok === false ? 'x' : ok ? 'check' : 'eye'} size={18} /> {label}{ok === null && ' (ნახე ფოტოზე)'}</li>
        ))}
        <li className={ready < kinds.length ? 'no' : 'yes'}><Ico name={ready < kinds.length ? 'x' : 'check'} size={18} /> ფოტოები {ready}/{kinds.length}</li>
      </ul>
      <Photos d={d} kinds={kinds} docDates={docDates} />
      <div className="actions">
        <button className="abtn primary" onClick={accept}>დადასტურება: {CLASSES[cls]}</button>
        <button className="abtn danger" onClick={reject}>უარი მიზეზით</button>
      </div>
    </div>
  );
}

const Photos = ({ d, kinds, docDates }) => (
  <div className="adocs">{kinds.map((k) => (d.docs.includes(k)
    ? (
      <a key={k} href={`/api/admin/drivers/${d.id}/docs/${k}`} target="_blank" rel="noreferrer">
        <img src={`/api/admin/drivers/${d.id}/docs/${k}?v=${encodeURIComponent(docDates[k] ?? '')}`} alt="" loading="lazy" />{DOC_LABELS[k]}
        {docDates[k] && <small>{stamp(docDates[k]).slice(0, 10)}</small>}
      </a>
    ) : <span key={k}>— {DOC_LABELS[k]}</span>))}</div>
);

function ClassSelect({ value, ...rest }) {
  return <select name="class" defaultValue={value} aria-label="მანქანის კლასი" {...rest}>{Object.entries(CLASSES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
}

export function AddDriver({ save, close, swap }) {
  const submit = async (e) => {
    const f = formData(e);
    const r = await save('/api/admin/manage', { action: 'driver.add', ...f });
    if (!r) return;
    window.prompt('მძღოლი დაემატა. დროებითი პაროლი (გადაეცი მძღოლს):', r.password);
    swap(`drivers/${r.id}`);
  };
  return (
    <Sheet title="ახალი მძღოლი" onClose={close}>
      <form className="acard aform" onSubmit={submit}>
        <input name="name" placeholder="სახელი და გვარი" aria-label="სახელი" required />
        <input name="phone" placeholder="5XX XX XX XX" aria-label="ნომერი" inputMode="tel" required />
        <input name="car" placeholder="მანქანა, მაგ.: Toyota Prius" aria-label="მანქანა" required />
        <input name="plate" placeholder="სახელმწიფო ნომერი" aria-label="სახელმწიფო ნომერი" required />
        <ClassSelect value="eco" />
        <p className="meta">მძღოლი დაემატება დადასტურებულად. შევა ამ ნომრით და მიღებული პაროლით.</p>
        <button className="btn">დამატება</button>
      </form>
    </Sheet>
  );
}

export function DriverSheet({ id, config, admin, save, go, close, notify, version }) {
  const { data, error, reload } = usePoll(`/api/admin/drivers/${id}`, 10_000);
  useEffect(() => { reload(); }, [version]);
  const [edit, setEdit] = useState(false);
  const d = data?.driver;
  const car = useMemo(() => (d?.online && d.fresh && d.lat != null ? [{ name: d.name, plate: d.plate, lat: d.lat, lon: d.lon }] : []),
    [d?.online, d?.fresh, d?.lat, d?.lon]);
  if (!d) return <Sheet title="მძღოლი" onClose={close}>{error ? <p className="error">{error.message}</p> : <Loading />}</Sheet>;
  const s = data.stats;
  const request = admin ? data.request : null;
  // საჭირო ფოტოები კლასის მიხედვით და რაც ზედმეტად ატვირთულია.
  const kinds = [...new Set([...docsFor(d.class), ...d.docs])];
  const act = (question, url, body) => confirm(question) && save(url, body);
  const manage = (question, body) => act(question, '/api/admin/manage', { id: d.id, ...body });
  const status = (question, value) => act(question, `/api/admin/drivers/${d.id}`, { status: value });
  const reset = async () => {
    if (!confirm(`შევუცვალოთ პაროლი: ${d.name}?`)) return;
    const r = await save('/api/admin/manage', { action: 'driver.reset', id: d.id });
    if (r) window.prompt('დროებითი პაროლი (გადაეცი მძღოლს):', r.password);
  };
  const submit = async (e) => {
    const f = formData(e);
    if (f.class !== d.class && !(await save('/api/admin/manage', { action: 'driver.class', id: d.id, class: f.class }))) return;
    if (await save('/api/admin/manage', { action: 'driver.save', id: d.id, ...f })) { setEdit(false); notify('შენახულია'); }
  };
  return (
    <Sheet title={d.name} onClose={close}>
      <div className="row">
        <span><Tag status={d.status} /> {d.vip && <span className="tag vip">VIP</span>}</span>
        <span className="meta">{d.online ? <><span className="live" />ხაზზეა</> : d.seen_at ? `ბოლოს: ${stamp(d.seen_at)}` : 'ხაზზე არ ყოფილა'}</span>
      </div>
      <div className="acard">
        <p className="who"><b>{d.car}</b> {d.plate} · {CLASSES[d.class]}</p>
        <p className="meta">№{d.id} · დარეგისტრირდა {stamp(d.created_at).slice(0, 10)}{d.year ? ` · ${d.year} წელი · ${d.seats} ადგილი${d.ac ? ' · კონდიციონერი' : ''}` : ''}</p>
        {d.note && <p className="anote">{d.note}</p>}
        <div className="actions">
          <a className="abtn" href={`tel:${d.phone}`}><Ico name="phone" /> {d.phone}</a>
          {d.online && <button className="abtn" onClick={() => manage(`გამოვიყვანოთ ხაზიდან ${d.name}?`, { action: 'driver.offline' })}>ხაზიდან გამოყვანა</button>}
          {admin && <button className="abtn" aria-expanded={edit} onClick={() => setEdit(!edit)}>რედაქტირება</button>}
        </div>
      </div>
      {request && <RequestCard d={d} request={request} rules={data.rules} docDates={data.docDates} save={save} notify={notify} />}
      {edit && (
        <form className="acard aform" onSubmit={submit}>
          <input name="name" defaultValue={d.name} aria-label="სახელი" required />
          <input name="phone" defaultValue={d.phone} aria-label="ნომერი" inputMode="tel" required />
          <input name="car" defaultValue={d.car} aria-label="მანქანა" required />
          <input name="plate" defaultValue={d.plate} aria-label="სახელმწიფო ნომერი" required />
          <ClassSelect value={d.class} />
          <textarea name="note" defaultValue={d.note} rows={3} maxLength={500} placeholder="შენიშვნა (მხოლოდ შენ ხედავ)" aria-label="შენიშვნა" />
          <button className="btn">შენახვა</button>
        </form>
      )}
      {car.length > 0 && <div className="amap"><AdminMap config={config} drivers={car} fit={`d${d.id}`} /></div>}
      <Tiles items={[['შესრულებული სულ', s.completed], ['ბოლო 30 დღე', s.completed_30],
        admin && ['ბრუნვა 30 დღე', gel(s.turnover_30)], ['რეიტინგი', s.rating ? `★ ${s.rating}` : '—', s.ratings ? `${s.ratings} შეფასება` : null]]} />
      {admin && (
        <div className="acard">
          <h3>ბალანსი</h3>
          <div className="row"><b className="abig"><Money value={d.balance} /></b>{d.overdue > 0 && <span className="tag unpaid">გადაუხდელი {gel(d.overdue)}</span>}</div>
          <div className="actions">
            {d.balance < 0 && <button className="abtn primary" onClick={() => pay(save, d.id, (-d.balance / 100).toFixed(2), `${d.name}: მიიღე გადახდა? თანხა ₾`)}>გადახდის დადასტურება</button>}
            <button className="abtn" onClick={() => pay(save, d.id, '', `${d.name}: ბალანსის ცვლილება ₾ (მინუსით ჩამოწერა)`)}>ბალანსის შეცვლა</button>
          </div>
        </div>
      )}
      {admin && !request && (
        <div className="acard">
          <h3>დოკუმენტები</h3>
          <Photos d={d} kinds={kinds} docDates={data.docDates} />
        </div>
      )}
      {admin && <div className="acard"><h3>ნამუშევარი</h3><Earnings url={`/api/admin/drivers/${d.id}/earnings`} /></div>}
      <div className="acard">
        <h3>ბოლო შეკვეთები</h3>
        {data.orders.length === 0 && <Empty>შეკვეთა არ ჰქონია.</Empty>}
        {data.orders.map((o) => (
          <button className="aplain line" key={o.id} onClick={() => go(`orders/${o.id}`)}>
            <span className="row"><small>№{o.id} · {stamp(o.created_at)}{o.rating ? ` · ★${o.rating}` : ''}</small><Tag status={o.status} /></span>
            <Trip from={o.from_label} to={o.to_label} />
          </button>
        ))}
      </div>
      {admin && (
        <div className="actions">
          {d.status === 'approved'
            ? <button className="abtn danger" onClick={() => status(`დავბლოკოთ ${d.name}?`, 'blocked')}>დაბლოკვა</button>
            : !request && <button className="abtn primary" onClick={() => approve(save, d)}>დადასტურება</button>}
          {d.status === 'pending' && <button className="abtn danger" onClick={() => status(`დავბლოკოთ ${d.name}? განაცხადი დაიხურება.`, 'blocked')}>დაბლოკვა</button>}
          <button className="abtn" onClick={() => manage(d.vip ? `მოვხსნათ VIP: ${d.name}?` : `მივანიჭოთ VIP: ${d.name}?`, { action: 'driver.vip', vip: !d.vip })}>{d.vip ? 'VIP მოხსნა' : 'VIP მინიჭება'}</button>
          <button className="abtn" onClick={reset}>ახალი პაროლი</button>
        </div>
      )}
    </Sheet>
  );
}
