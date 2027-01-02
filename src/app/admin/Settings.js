'use client';
// პარამეტრები: ბარათები თემების მიხედვით; შენახვის ზოლი მხოლოდ ცვლილებისას ჩანს.
import { useState } from 'react';
import { gel } from '@/lib/client';
import { Ico, formData, tetri } from './ui';
import Security from './Security';

const MONEY = ['debt_limit', 'vip_min_price']; // ბაზაში თეთრებში ინახება
const TEXT = ['dispatcher_phone', 'company_name', 'company_id', 'company_address', 'company_email', 'auto_assign'];
const typo = (email) => /@(gamil|gmial|gmai|gmal|gnail|gmaill|gmil)\.com$|@gmail\.(con|cm|co|om)$/i.test(email.trim());

const Card = ({ icon, title, hint, children }) => (
  <section className="acard aset">
    <header><i><Ico name={icon} /></i><div><h3>{title}</h3><p>{hint}</p></div></header>
    {children}
  </section>
);
const Fold = ({ title, count, children }) => (
  <details className="acard fold"><summary>{title}{count > 0 && ` (${count})`}</summary><div>{children}</div></details>
);

export default function Settings({ settings, blocked, fees, addresses, staff, run, go, notify }) {
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(false);
  const saved = (k) => (MONEY.includes(k) ? String(Number(settings[k] || 0) / 100) : String(settings[k] ?? ''));
  const value = (k) => draft[k] ?? saved(k);
  const set = (k, v) => setDraft(({ [k]: _, ...rest }) => (v === saved(k) ? rest : { ...rest, [k]: v }));
  const dirty = Object.keys(draft).length > 0;
  const submit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(draft).map(([k, v]) => {
      if (TEXT.includes(k)) return [k, v];
      const n = v.trim().replace(',', '.') || '0';
      return [k, MONEY.includes(k) ? tetri(n) : n];
    }));
    setBusy(true);
    const ok = await run('/api/admin/manage', { action: 'settings', ...body });
    setBusy(false);
    if (ok) { setDraft({}); notify('შენახულია'); }
  };
  const block = async (e) => {
    const f = formData(e), form = e.target;
    if (await run('/api/admin/manage', { action: 'block.add', ...f })) form.reset();
  };
  const saveCars = async (e) => {
    const f = formData(e);
    const r = await run('/api/admin/manage', { action: 'cars.save', ...f });
    if (r) notify(`შენახულია. კატეგორია შეეცვალა ${r.changed} მძღოლს`);
  };
  const addStaff = async (e) => {
    const f = formData(e), form = e.target;
    if (await run('/api/admin/manage', { action: 'staff.save', ...f })) form.reset();
  };
  const input = (name, label, { hint, unit, type = 'text', mode, placeholder } = {}) => (
    <label className={`afield ${name in draft ? 'changed' : ''}`}>
      <span>{label}</span>
      <span className="box1">
        <input name={name} type={type} inputMode={mode} placeholder={placeholder} value={value(name)} onChange={(e) => set(name, e.target.value)} />
        {unit && <em>{unit}</em>}
      </span>
      {hint && <small>{hint}</small>}
    </label>
  );
  const number = (name, label, unit, hint) => input(name, label, { unit, hint, mode: 'decimal' });
  return (
    <>
      <div className="alinks">
        <button onClick={() => go('prices')}><Ico name="tag" />ტარიფები და ფასები</button>
        <button onClick={() => go('fees')}><Ico name="coins" />მოსაკრებელი</button>
        <a href="/poster" target="_blank" rel="noreferrer"><Ico name="file" />პოსტერები QR კოდით</a>
      </div>
      <Security notify={notify} />
      <form className="asettings" onSubmit={submit}>
        <Card icon="phone" title="კომპანია" hint="ეს ჩანს საიტზე და ინვოისებზე">
          {input('dispatcher_phone', 'დისპეტჩერის ნომერი', { type: 'tel', placeholder: '5XX XX XX XX', hint: 'მგზავრი და მძღოლი ამ ნომერზე რეკავენ' })}
          {input('company_name', 'ორგანიზაციის სახელი')}
          {input('company_id', 'საიდენტიფიკაციო კოდი', { mode: 'numeric' })}
          {input('company_address', 'მისამართი')}
          {input('company_email', 'ელფოსტა', { mode: 'email' })}
          {typo(value('company_email')) && <p className="awarn acard">შეამოწმე ელფოსტა: ხომ არ გულისხმობდი „gmail.com“-ს?</p>}
        </Card>
        <Card icon="route" title="შეკვეთების განაწილება" hint="ვის და როგორ მიუვა შეკვეთა">
          <div className="atabs" role="group" aria-label="მძღოლზე მიბმა">
            {[['0', 'მძღოლი ადასტურებს'], ['1', 'ავტომატურად']].map(([v, text]) => (
              <button type="button" key={v} aria-pressed={value('auto_assign') === v} onClick={() => set('auto_assign', v)}>{text}</button>
            ))}
          </div>
          <p className="ahint">{value('auto_assign') === '1' ? 'შეკვეთა ყველაზე ახლო მძღოლს პირდაპირ მიებმება.' : 'შეკვეთა ერთ მძღოლს შესთავაზდება; უარის ან დროის გასვლისას შემდეგს.'}</p>
          <div className="agrid2">
            {number('offer_seconds', 'დრო მისაღებად', 'წმ')}
            {number('dispatch_radius_km', 'მანძილი მგზავრამდე', 'კმ', '0 = შეუზღუდავი')}
            {number('next_order_km', 'შემდეგი შეკვეთა გზაში', 'კმ', 'დანიშნულებამდე ამდენით ადრე; 0 = გამორთული')}
            {number('max_active_orders', 'მანქანა ერთ ნომერზე', 'ც', '1-დან 5-მდე')}
            {number('missed_limit', 'გამოტოვებაზე გათიშვა', 'ჯერ', 'ზედიზედ; 0 = არ ითიშება')}
            {number('push_minutes', 'დახურვის შემდეგ', 'წთ', 'საიტის დახურვისას ამდენ ხანს რჩება ხაზზე; 0-60')}
          </div>
          <p className="ahint">რეიტინგი მძღოლს მანძილს მაქსიმუმ 20%-ით „უმოკლებს“.</p>
        </Card>
        <Card icon="car" title="მანქანის კატეგორიები" hint="დგინდება ავტომატურად; მოდელების სია ქვემოთაა, „სხვა“-ში">
          <div className="agrid2">
            {number('eco_seats', 'სამგზავრო ადგილი', 'ც', 'მინიმუმი ტაქსისთვის')}
            {number('van_seats', 'მინივენი: ადგილი', 'ც', 'ამდენი მაინც')}
          </div>
        </Card>
        <Card icon="users" title="VIP მძღოლები" hint="უპირატესობა ახლო შეკვეთებზე">
          <div className="agrid2">
            {number('vip_radius_km', 'რადიუსი', 'კმ', 'მაქსიმუმ 5; 0 = გამორთული')}
            {number('vip_min_price', 'შეკვეთის ფასიდან', '₾', '0 = ყველა შეკვეთაზე')}
          </div>
        </Card>
        <Card icon="wallet" title="მძღოლის ვალი" hint="პროცენტი და გადახდის დღე „მოსაკრებელის“ გვერდზეა">
          {number('debt_limit', 'მაშინვე გათიშვა, თუ ვალი აღემატება', '₾', '0 = ლიმიტი არ არის, მოქმედებს მხოლოდ გადახდის დღე')}
        </Card>
        {dirty && <div className="asave"><span>ცვლილება არ შენახულა</span>
          <button type="button" className="abtn" onClick={() => setDraft({})}>გაუქმება</button>
          <button className="abtn primary" disabled={busy}>შენახვა</button></div>}
      </form>

      <h2>სხვა</h2>
      <Fold title="მანქანების სია კატეგორიებისთვის">
        <form className="aform" onSubmit={saveCars}>
          <p className="meta">თითო სტრიქონში: მოდელი, კომფორტის წელი, ბიზნესის წელი. „-“ ნიშნავს, რომ ამ კატეგორიაში არ გადის. სიაში არმყოფი მანქანა ეკონომია.</p>
          <textarea name="list" defaultValue={settings.car_list} rows={14} spellCheck={false} aria-label="მანქანების სია" />
          <button className="btn">სიის შენახვა</button>
        </form>
      </Fold>
      <Fold title="დისპეტჩერები" count={staff.length}>
        <p className="meta">შედის ამავე გვერდზე სახელით და პაროლით: იღებს შეკვეთებს, აბამს მძღოლს, აუქმებს, პასუხობს საჩივრებს. პარამეტრები, ფული და დოკუმენტები მისთვის დახურულია. იგივე სახელით დამატება ცვლის პაროლს.</p>
        <form className="tariffrow" onSubmit={addStaff}>
          <input name="name" placeholder="სახელი" aria-label="დისპეტჩერის სახელი" required minLength={2} maxLength={40} />
          <input name="password" type="password" placeholder="პაროლი (მინ. 8)" aria-label="დისპეტჩერის პაროლი" autoComplete="new-password" required minLength={8} />
          <button className="btn">დამატება</button>
        </form>
        {staff.map((x) => (
          <div className="tariffrow" key={x.id}><b>{x.name}</b>
            <button className="link" onClick={() => confirm(`წავშალოთ ${x.name}?`) && run('/api/admin/manage', { action: 'staff.delete', id: x.id })}>წაშლა</button></div>
        ))}
      </Fold>
      <Fold title="დაბლოკილი ნომრები" count={blocked.length}>
        <form className="tariffrow" onSubmit={block}>
          <input name="phone" placeholder="5XX XX XX XX" aria-label="ნომერი" required /><input name="reason" placeholder="მიზეზი" aria-label="მიზეზი" />
          <button className="btn">დაბლოკვა</button>
        </form>
        {blocked.map((b) => (
          <div className="tariffrow" key={b.phone}><b>{b.phone}</b><span>{b.reason}</span>
            <button className="link" onClick={() => run('/api/admin/manage', { action: 'block.remove', phone: b.phone })}>განბლოკვა</button></div>
        ))}
      </Fold>
      <Fold title="გადაუხდელი გაუქმების საფასურები" count={fees.length}>
        {fees.length === 0 && <p className="meta">არ არის.</p>}
        {fees.map((f) => (
          <div className="tariffrow" key={f.id}><b>{f.phone}</b><span>{gel(f.amount)} · {f.at}{f.added ? ' · დამატებულია მიმდინარე შეკვეთას' : ''}</span>
            {!f.added && <button className="link" onClick={() => confirm('ჩამოვწეროთ?') && run('/api/admin/manage', { action: 'fee.forgive', id: f.id })}>ჩამოწერა</button>}</div>
        ))}
      </Fold>
      <Fold title="მძღოლების ჩაწერილი მისამართები" count={addresses.length}>
        {addresses.length === 0 && <p className="meta">არ არის.</p>}
        {addresses.map((a) => (
          <div className="tariffrow" key={a.id}><b>{a.name}</b>
            <span>{a.city} · {a.driver} · <a href={`https://www.openstreetmap.org/?mlat=${a.lat}&mlon=${a.lon}#map=18/${a.lat}/${a.lon}`} target="_blank" rel="noreferrer">რუკაზე</a></span>
            <button className="link" onClick={() => confirm('წავშალოთ?') && run('/api/admin/manage', { action: 'address.delete', id: a.id })}>წაშლა</button></div>
        ))}
      </Fold>
    </>
  );
}
