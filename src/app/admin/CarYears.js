'use client';
// რომელი მოდელი რომელი წლიდან გადის კომფორტში და ბიზნესში: მარკა სიიდან, წლები ცხრილში.
import { useState } from 'react';
import { usePoll } from '@/lib/client';
import { OTHER_BRAND } from '@/lib/classes';

export default function CarYears({ run, notify }) {
  const { data: rules, reload } = usePoll('/api/driver/rules', 600_000);
  const [brand, setBrand] = useState('');
  const [draft, setDraft] = useState({});
  const [add, setAdd] = useState(['', '', '']);
  const [all, setAll] = useState(false);
  if (!rules) return <p className="meta">იტვირთება…</p>;
  const models = rules.brands[brand] ?? [];
  const classed = models.filter(([, c, b]) => c || b);
  const shown = all || !classed.length ? models : classed;
  const pick = (v) => { setBrand(v); setDraft({}); setAdd(['', '', '']); setAll(false); };
  const value = (m, i) => draft[m[0]]?.[i - 1] ?? (m[i] || '');
  const set = (m, i, v) => setDraft((d) => ({ ...d, [m[0]]: i === 1 ? [v, value(m, 2)] : [value(m, 1), v] }));
  const dirty = Object.keys(draft).length > 0 || add[0].trim() !== '';
  const save = async (e) => {
    e.preventDefault();
    const rows = Object.entries(draft).map(([m, [c, b]]) => [m, c, b]);
    if (add[0].trim()) rows.push(add);
    const r = await run('/api/admin/manage', { action: 'cars.set', brand, rows });
    if (!r) return;
    await reload();
    setDraft({}); setAdd(['', '', '']);
    notify(`შენახულია. კატეგორია შეეცვალა ${r.changed} მძღოლს`);
  };
  const year = (v, onChange, label) => (
    <input value={v} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="—" aria-label={label} inputMode="numeric" />
  );
  return (
    <form className="acars" onSubmit={save}>
      <p className="meta">ჩაწერე, რომელი წლიდან გადის. ცარიელი = არ გადის; ორივე ცარიელი = ეკონომი. ბიზნესს მუქი ფერიც სჭირდება.</p>
      <select value={brand} onChange={(e) => pick(e.target.value)} aria-label="მარკა">
        <option value="">აირჩიე მარკა</option>
        {Object.keys(rules.brands).filter((b) => b !== OTHER_BRAND).map((b) => <option key={b}>{b}</option>)}
      </select>
      {brand && (
        <>
          <div className="acars-row head"><span>მოდელი</span><span>კომფორტი</span><span>ბიზნესი</span></div>
          {shown.map((m) => (
            <div className="acars-row" key={m[0]}>
              <b>{m[0]}</b>
              {year(value(m, 1), (v) => set(m, 1, v), `${m[0]}: კომფორტის წელი`)}
              {year(value(m, 2), (v) => set(m, 2, v), `${m[0]}: ბიზნესის წელი`)}
            </div>
          ))}
          {classed.length > 0 && classed.length < models.length && (
            <button type="button" className="link" onClick={() => setAll(!all)}>{all ? 'მხოლოდ კომფორტი და ბიზნესი' : `ყველა მოდელი (${models.length})`}</button>
          )}
          <div className="acars-row">
            <input value={add[0]} onChange={(e) => setAdd([e.target.value, add[1], add[2]])} placeholder="+ მოდელი" aria-label="ახალი მოდელი" maxLength={30} />
            {year(add[1], (v) => setAdd([add[0], v, add[2]]), 'ახალი მოდელი: კომფორტის წელი')}
            {year(add[2], (v) => setAdd([add[0], add[1], v]), 'ახალი მოდელი: ბიზნესის წელი')}
          </div>
          <button className="btn" disabled={!dirty}>შენახვა</button>
        </>
      )}
    </form>
  );
}
