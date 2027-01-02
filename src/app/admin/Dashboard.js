'use client';
import { gel, usePoll } from '@/lib/client';
import StatChart from '@/components/StatChart';
import { Ico, Tiles, Loading } from './ui';

const GO = { nodriver: (i) => `orders/${i.id}`, driver: (i) => `drivers/${i.id}`, report: (i) => `complaints/${i.id}`, login: () => 'settings' };
const ICON = { nodriver: 'orders', driver: 'car', report: 'chat', login: 'lock' };

export default function Dashboard({ data, admin, go }) {
  const { data: d } = usePoll('/api/admin/dashboard', 15_000);
  if (!d) return <Loading />;
  const { today, yesterday } = d, { stats } = data;
  const was = (v) => `გუშინ ${v}`;
  return (
    <>
      <Tiles items={[
        ['აქტიური შეკვეთები', stats.active, null, () => go('orders')],
        ['მძღოლი ხაზზე', stats.online, null, () => go('map')],
        ['დღეს შესრულდა', today.completed, was(yesterday.completed)],
        ['დღეს გაუქმდა', today.cancelled, was(yesterday.cancelled)],
        admin && ['დღის ბრუნვა', gel(today.turnover), was(gel(yesterday.turnover))],
        admin && ['დღის მოსაკრებელი', gel(today.commission), was(gel(yesterday.commission)), () => go('finance')],
      ]} />
      <h2>ყურადღებას ითხოვს</h2>
      {d.attention.length === 0 && !(admin && stats.owing) ? <p className="acard ok">ყველაფერი წესრიგშია ✓</p> : (
        <div className="alist">
          {admin && stats.owing > 0 && (
            <button className="acard alert" onClick={() => go('fees')}><Ico name="coins" /><span><b>მოსაკრებელი მძღოლებიდან</b>
              <small>{stats.owing} მძღოლი · {gel(stats.owed)}{stats.unpaid > 0 && ` · ვადაგასული: ${stats.unpaid}`}</small></span></button>
          )}
          {d.attention.map((i) => (
            <button className="acard alert" key={i.key} onClick={() => go(GO[i.type](i))}><Ico name={ICON[i.type]} /><span><b>{i.title}</b><small>{i.text}</small></span></button>
          ))}
        </div>
      )}
      <div className="acard"><StatChart title="შეკვეთები ბოლო 14 დღეში" rows={d.series} every={2} /></div>
    </>
  );
}
