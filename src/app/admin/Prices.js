'use client';
// ფასების გვერდი: ერთი ტარიფი ერთ ჯერზე, მაგალითები ადგილზე, ერთი „შენახვა“. რაც აქ შენახულია, ის მოქმედებს მთელ საიტზე.
import { useEffect, useState } from 'react';
import { gel } from '@/lib/client';
import { fare, PARTS } from '@/lib/pricing';
import { Kv, Loading } from './ui';

// [ველი, წარწერა, ერთეული, აუცილებელი]
const MAIN = [
  ['base', 'ჩაჯდომა, ₾', 'money', true, 'ემატება ყოველ მგზავრობას'],
  ['per_km', '1 კილომეტრი, ₾', 'money', true, 'გავლილ გზაზე'],
  ['per_min', '1 წუთი, ₾', 'money', true, 'მგზავრობის დროზე'],
  ['min_price', 'მინიმალური ფასი, ₾', 'money', true, 'ამაზე ნაკლები არ იქნება'],
];
const MORE = [
  ['hourly', 'საათობრივი ქირაობა, 1 საათი, ₾', 'money', true],
  ['stop_fee', 'ერთი გაჩერება, ₾', 'money'],
  ['free_m', 'ჩაჯდომაში შედის, კმ', 'km'],
  ['far_from_m', 'შორი მანძილი იწყება, კმ', 'km'],
  ['far_per_km', 'შორ მანძილზე 1 კმ, ₾', 'money'],
];
const TARIFF = [...MAIN, ...MORE, ['night_fee', 'ღამის ნამატი, ₾', 'money']];
const SETTINGS = {
  night_from: 'text', night_to: 'text', night_percent: 'int', night_fixed: 'text',
  surge_now: 'number', surge_windows: 'text', surge_fixed: 'text',
  fee_airport: 'money', fee_delivery: 'money', price_round: 'text', fixed_on: 'text',
  wait_free_min: 'int', wait_per_min: 'money', cancel_free_min: 'int', cancel_fee: 'money',
};
const NAMES = { night_percent: 'ღამის პროცენტი', surge_now: 'კოეფიციენტი ახლა', fee_airport: 'აეროპორტის საფასური', fee_delivery: 'მიწოდების საფასური',
  wait_free_min: 'უფასო ლოდინი', wait_per_min: 'ლოდინის ფასი', cancel_free_min: 'უფასო გაუქმება', cancel_fee: 'გაუქმების საფასური' };
const KIND = { village: 'სოფელი', city: 'ქალაქი', airport: 'აეროპორტი' };
const SAMPLES = [2, 5, 10, 20]; // კმ; დრო საშუალოდ 2 წუთი კილომეტრზე

const show = (v, unit) => (unit === 'money' ? (Number(v || 0) / 100).toFixed(2) : unit === 'km' ? String(Number(v || 0) / 1000) : String(v ?? ''));
// ცარიელი = 0; არასწორი = null. მძიმე და წერტილი ორივე მიიღება.
function parse(text, unit) {
  if (unit === 'text') return String(text).trim();
  const n = Number(String(text).trim().replace(',', '.') || 0);
  if (!Number.isFinite(n) || n < 0) return null;
  return unit === 'money' ? Math.round(n * 100) : unit === 'km' ? Math.round(n * 1000) : unit === 'int' ? Math.round(n) : n;
}

function fromServer(tariffs, settings, places) {
  return {
    tariffs: Object.fromEntries(tariffs.map((t) => [t.id, { active: t.active, ...Object.fromEntries(TARIFF.map(([k, , unit]) => [k, show(t[k], unit)])) }])),
    settings: Object.fromEntries(Object.entries(SETTINGS).map(([k, unit]) => [k, show(settings[k], unit)])),
    places: Object.fromEntries(places.map((p) => [p.id, Object.fromEntries(tariffs.map((t) => [t.id, p.prices[t.id] ? show(p.prices[t.id], 'money') : '']))])),
  };
}

// ფორმის ტექსტი → სერვერის რიცხვები. errors = რა ველია შესასწორებელი.
function read(form, tariffs) {
  const errors = [];
  const out = { tariffs: {}, settings: {}, places: {} };
  for (const t of tariffs) {
    const f = form.tariffs[t.id];
    out.tariffs[t.id] = { active: f.active };
    for (const [k, label, unit, required] of TARIFF) {
      const v = required && !f[k].trim() ? null : parse(f[k], unit);
      if (v == null) errors.push(`${t.name}: ${label}`);
      out.tariffs[t.id][k] = v ?? 0;
    }
  }
  for (const [k, unit] of Object.entries(SETTINGS)) {
    const v = parse(form.settings[k], unit);
    if (v == null) errors.push(NAMES[k] ?? k);
    out.settings[k] = String(v ?? 0);
  }
  out.settings.surge_now ||= '1';
  if (out.settings.surge_now === '0') out.settings.surge_now = '1';
  for (const [id, prices] of Object.entries(form.places)) {
    out.places[id] = {};
    for (const [tid, text] of Object.entries(prices)) {
      const v = parse(text, 'money');
      if (v == null) errors.push(`ფიქსირებული ფასი №${id}`);
      else if (v) out.places[id][tid] = v;
    }
  }
  return { ...out, errors };
}

const Num = ({ label, value, was, hint, onChange, ...rest }) => (
  <label className={was !== undefined && was !== value ? 'changed' : undefined}>{label}
    <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.target.select()} {...rest} />
    {was !== undefined && was !== value ? <small className="was">საიტზე ახლა: {was || 'ცარიელი'}</small> : hint && <small>{hint}</small>}
  </label>
);
const Fold = ({ title, children, open }) => <details className="acard fold" open={open}><summary>{title}</summary><div>{children}</div></details>;

const Tabs = ({ tariffs, form, value, onChange }) => (
  <div className="atabs" role="group" aria-label="ტარიფი">
    {tariffs.map((t) => (
      <button type="button" key={t.id} data-tab={t.id} aria-pressed={t.id === value} className={form.tariffs[t.id].active ? undefined : 'off'}
        onClick={() => onChange(t.id)}>{t.name}</button>
    ))}
  </div>
);

// რამდენს გადაიხდის მგზავრი: იმავე ფუნქციით, რომლითაც სერვერი ითვლის.
function Samples({ tariff, settings }) {
  const list = SAMPLES.map((km) => [km, fare(tariff, settings, { distanceM: km * 1000, durationS: km * 120 })]);
  const [, five] = list[1];
  return (
    <div className="asamples">
      <b>ასე გამოვა მგზავრს</b>
      <div>{list.map(([km, f]) => (
        <span key={km} data-km={km}><small>{km} კმ</small><b>{gel(f.total)}</b>{f.parts.some(([k]) => k === 'minimum') && <em>მინიმალური</em>}</span>
      ))}</div>
      <p>5 კმ, 10 წთ: {five.parts.map(([k, v], i) => `${v < 0 ? '− ' : i ? '+ ' : ''}${(Math.abs(v) / 100).toFixed(2)} ${PARTS[k].toLowerCase()}`).join(' ')} = <b>{gel(five.total)}</b></p>
    </div>
  );
}

function Calculator({ tariffs, values, places }) {
  const [c, setC] = useState({ kind: 'taxi', km: '3', min: '8', stops: '0', hours: '2', time: '', place: '' });
  const set = (k) => (v) => setC((x) => ({ ...x, [k]: v }));
  // არჩეული საათი = დღევანდელი თარიღი თბილისის დროით; ცარიელი = ახლა.
  const today = new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);
  const scheduledAt = c.time ? new Date(`${today}T${c.time}:00+04:00`).toISOString() : null;
  const hourly = c.kind === 'hourly';
  return (
    <div className="acalc">
      <div className="afields">
        <label>სერვისი
          <select value={c.kind} onChange={(e) => set('kind')(e.target.value)}>
            <option value="taxi">ტაქსი</option><option value="airport">აეროპორტი</option><option value="delivery">მიწოდება</option><option value="hourly">საათობრივი</option>
          </select>
        </label>
        <label>საათი (ცარიელი = ახლა)<input type="time" value={c.time} onChange={(e) => set('time')(e.target.value)} /></label>
        {hourly ? <Num label="რამდენი საათი" value={c.hours} onChange={set('hours')} /> : <>
          <Num label="მანძილი, კმ" value={c.km} onChange={set('km')} />
          <Num label="დრო, წუთი" value={c.min} onChange={set('min')} />
          <Num label="გაჩერებები" value={c.stops} onChange={set('stops')} />
          {places.length > 0 && <label>ფიქსირებული ფასის ადგილი
            <select value={c.place} onChange={(e) => set('place')(e.target.value)}>
              <option value="">არა, მანძილით</option>
              {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>}
        </>}
      </div>
      <div className="acalcs">
        {tariffs.filter((t) => values.tariffs[t.id].active).map((t) => {
          const stops = Math.min(3, parse(c.stops, 'int') ?? 0);
          const fixed = values.settings.fixed_on !== '0' && !hourly && !stops && c.place ? values.places[c.place]?.[t.id] : 0;
          const f = fare(values.tariffs[t.id], values.settings, { kind: c.kind, distanceM: (parse(c.km, 'km') ?? 0), durationS: (parse(c.min, 'number') ?? 0) * 60,
            hours: parse(c.hours, 'int') ?? 0, stops, scheduledAt, fixed });
          return (
            <div key={t.id} data-tariff={t.id}>
              <div className="row"><b>{t.name}</b><b className="abig">{gel(f.total)}</b></div>
              {f.parts.map(([key, amount]) => <Kv key={key} k={key === 'surge' ? `${PARTS[key]} ×${f.surge}` : PARTS[key]}>{gel(amount)}</Kv>)}
              {f.parts.some(([key]) => key === 'minimum') && <p className="ahint">მოკლე მგზავრობაა: მოქმედებს მინიმალური ფასი, ამიტომ ჩაჯდომის და კმ-ის ცვლილება აქ არ ჩანს.</p>}
              {f.fixed && <p className="ahint">აქ ფიქსირებული ფასია: ტარიფი არ მოქმედებს.</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Prices(props) {
  return props.extra ? <Editor {...props} /> : <Loading />;
}

function Editor({ tariffs, extra, draft, setDraft, save, notify, go }) {
  const [busy, setBusy] = useState(false);
  const [cls, setCls] = useState(tariffs[0]?.id);
  const [added, setAdded] = useState([]); // ახლახან დამატებული ადგილები, ფასის ჩაწერამდე
  // სოფლები თავში: ყველაზე ხშირად მათი ფასი იცვლება.
  const ORDER = { village: 0, city: 1, airport: 2 };
  const places = extra.places.filter((p) => p.kind !== 'landmark').sort((x, y) => ORDER[x.kind] - ORDER[y.kind]);
  const server = fromServer(tariffs, extra.settings, places);
  // draft-ში მხოლოდ შეცვლილი ველებია: დანარჩენი სერვერიდან მოდის და სხვა გვერდზე შეტანილს არ გადაეწერება.
  const over = draft ?? { tariffs: {}, settings: {}, places: {} };
  const merge = (base, diff) => Object.fromEntries(Object.entries(base).map(([id, row]) => [id, { ...row, ...diff[id] }]));
  const form = { tariffs: merge(server.tariffs, over.tariffs), settings: { ...server.settings, ...over.settings }, places: merge(server.places, over.places) };
  const dirty = JSON.stringify(form) !== JSON.stringify(server);
  const values = read(form, tariffs);
  // უკან დაბრუნებული მნიშვნელობა შეუნახავ ცვლილებად აღარ ითვლება.
  useEffect(() => { if (draft && !dirty) setDraft(null); }, [draft, dirty]);

  const edit = (group, id, key, value) => setDraft({ ...over, [group]: { ...over[group], [id]: { ...over[group][id], [key]: value } } });
  const setting = (key, value) => setDraft({ ...over, settings: { ...over.settings, [key]: value } });
  const field = (key, label, rest) => <Num label={label} value={form.settings[key]} was={server.settings[key]} onChange={(v) => setting(key, v)} {...rest} />;
  const check = (key, label) => (
    <label className="acheck"><input type="checkbox" checked={form.settings[key] === '1'} onChange={(e) => setting(key, e.target.checked ? '1' : '0')} />{label}</label>
  );

  const submit = async () => {
    if (values.errors.length) return alert(`შეასწორე: ${values.errors.join(', ')}`);
    setBusy(true);
    // მხოლოდ შეცვლილი იგზავნება.
    const changed = (group) => Object.fromEntries(Object.entries(values[group])
      .filter(([id]) => JSON.stringify(form[group][id]) !== JSON.stringify(server[group][id])));
    const ok = await save('/api/admin/manage', { action: 'prices.save', tariffs: changed('tariffs'), settings: changed('settings'), places: changed('places') });
    setBusy(false);
    if (ok) { setDraft(null); setAdded([]); notify('შენახულია, საიტზე მოქმედებს'); }
  };

  const t = tariffs.find((x) => x.id === cls) ?? tariffs[0];
  const row = (k, label, hint) => (
    <Num key={`${t.id}-${k}`} name={k} label={label} hint={hint} value={form.tariffs[t.id][k]} was={server.tariffs[t.id][k]} onChange={(v) => edit('tariffs', t.id, k, v)} />
  );
  const listed = places.filter((p) => added.includes(p.id) || over.places[p.id] || Object.values(server.places[p.id]).some(Boolean));
  const others = places.filter((p) => !listed.includes(p));
  const fixedOn = form.settings.fixed_on !== '0';

  const percent = Number(form.settings.night_percent) || 0;
  const nightOn = percent > 0 || tariffs.some((x) => values.tariffs[x.id].night_fee);
  const surgeOn = [Number(form.settings.surge_now) > 1 && `ახლა ×${form.settings.surge_now}`, form.settings.surge_windows].filter(Boolean).join(', ');
  const waiting = [Number(form.settings.wait_per_min) > 0 && `ლოდინი ${form.settings.wait_per_min} ₾/წთ`,
    Number(form.settings.cancel_fee) > 0 && `გაუქმება ${form.settings.cancel_fee} ₾`].filter(Boolean).join(', ');

  return (
    <>
      <p className={`astatus ${dirty ? 'wait' : ''}`} role="status">
        {dirty ? 'საიტზე ჯერ ძველი ფასია. დააჭირე „შენახვა“-ს.' : <>✓ ეს ფასები ახლა მოქმედებს საიტზე. <a href="/prices">ნახე საიტზე</a></>}
      </p>

      <Tabs tariffs={tariffs} form={form} value={t.id} onChange={setCls} />
      <div className="acard atariff" data-card={t.id}>
        <div className="row"><h3>{t.name}</h3>
          <label className="acheck"><input type="checkbox" checked={form.tariffs[t.id].active} onChange={(e) => edit('tariffs', t.id, 'active', e.target.checked)} />საიტზე ჩანს</label></div>
        <div className="afields amain4">{MAIN.map(([k, label, , , hint]) => row(k, label, hint))}</div>
        <Samples tariff={values.tariffs[t.id]} settings={values.settings} />
        <details className="amore"><summary>დამატებით: საათობრივი, გაჩერება, შორი მანძილი</summary>
          <div className="afields">{MORE.map(([k, label]) => row(k, label))}</div>
          <p className="ahint">0 = გამორთული. „შორი მანძილის“ ფასი მოქმედებს მითითებული კილომეტრის შემდეგ.</p>
        </details>
      </div>

      <h2>სოფლები და ქალაქები: ზუსტი ფასი</h2>
      <div className="acard aplaces">
        {check('fixed_on', 'ჩართულია')}
        <p className="ahint">აქ ჩაწერილი ფასი ცვლის ტარიფს: ცენტრიდან ამ ადგილამდე და უკან. სადაც ფასი არ წერია, ითვლება მანძილით.</p>
        {fixedOn && <>
          <Tabs tariffs={tariffs} form={form} value={t.id} onChange={setCls} />
          {listed.length === 0 && <p className="ahint">ზუსტი ფასი ჯერ არცერთ ადგილს არ აქვს.</p>}
          {listed.map((p) => {
            const rest = tariffs.filter((x) => x.id !== t.id && form.places[p.id][x.id]);
            return (
              <div className="aprow" key={p.id} data-place={p.id}>
                <span><b>{p.name}</b><small>{rest.length ? rest.map((x) => `${x.name} ${form.places[p.id][x.id]}`).join(' · ') : KIND[p.kind]}</small></span>
                <Num label={`${t.name}, ₾`} value={form.places[p.id][t.id] ?? ''} was={server.places[p.id][t.id] ?? ''} placeholder="—" onChange={(v) => edit('places', p.id, t.id, v)} />
                <button type="button" className="aicon" aria-label={`${p.name}: ზუსტი ფასის წაშლა`} title="ზუსტი ფასის წაშლა"
                  onClick={() => { setAdded(added.filter((x) => x !== p.id)); setDraft({ ...over, places: { ...over.places, [p.id]: Object.fromEntries(tariffs.map((x) => [x.id, ''])) } }); }}>✕</button>
              </div>
            );
          })}
          {others.length > 0 && (
            <label>ფასის დამატება ადგილისთვის
              <select value="" onChange={(e) => e.target.value && setAdded([...added, Number(e.target.value)])}>
                <option value="">აირჩიე ადგილი…</option>
                {others.map((p) => <option key={p.id} value={p.id}>{p.name} ({KIND[p.kind]})</option>)}
              </select>
            </label>
          )}
          <button type="button" className="abtn" onClick={() => go('places')}>ახალი სოფელი რუკიდან →</button>
        </>}
      </div>

      <h2>ნამატები</h2>
      <Fold title={`ღამის ნამატი: ${nightOn ? `${form.settings.night_from}–${form.settings.night_to}${percent ? `, +${percent}%` : ''}` : 'გამორთული'}`}>
        <div className="afields">
          <label>ღამე იწყება<input type="time" value={form.settings.night_from} onChange={(e) => setting('night_from', e.target.value)} /></label>
          <label>ღამე მთავრდება<input type="time" value={form.settings.night_to} onChange={(e) => setting('night_to', e.target.value)} /></label>
          {field('night_percent', 'ნამატი პროცენტით, %')}
        </div>
        <p className="ahint">ან თანხით, თითო ტარიფზე (ორივე ერთად იკრიბება):</p>
        <div className="afields">
          {tariffs.map((x) => <Num key={x.id} name={`night_fee_${x.id}`} label={`${x.name}, ₾`} value={form.tariffs[x.id].night_fee} was={server.tariffs[x.id].night_fee} onChange={(v) => edit('tariffs', x.id, 'night_fee', v)} />)}
        </div>
        {check('night_fixed', 'დაემატოს სოფლების ზუსტ ფასსაც')}
      </Fold>
      <Fold title={`პიკის საათი: ${surgeOn || 'გამორთული'}`}>
        {field('surge_windows', 'საათები და კოეფიციენტი, მაგ.: 08:00-10:00=1.3, 17:00-19:00=1.5', { inputMode: 'text' })}
        <div className="afields">{field('surge_now', 'კოეფიციენტი ახლა, ხელით (1 = არ არის, მაქს. 3)')}</div>
        {check('surge_fixed', 'მოქმედებდეს სოფლების ზუსტ ფასზეც')}
      </Fold>
      <Fold title={`ლოდინი და გაუქმება: ${waiting || 'უფასო'}`}>
        <div className="afields">
          {field('wait_free_min', 'უფასო ლოდინი, წუთი')}
          {field('wait_per_min', 'ლოდინის ფასი წუთში, ₾')}
          {field('cancel_free_min', 'უფასო გაუქმება აღებიდან, წუთი')}
          {field('cancel_fee', 'გაუქმების საფასური, ₾')}
        </div>
      </Fold>
      <Fold title="აეროპორტი, მიწოდება, დამრგვალება">
        <div className="afields">
          {field('fee_airport', 'აეროპორტის საფასური, ₾')}
          {field('fee_delivery', 'მიწოდების საფასური, ₾')}
          <label>ფასი მრგვალდება
            <select value={form.settings.price_round} onChange={(e) => setting('price_round', e.target.value)}>
              <option value="10">10 თეთრამდე</option><option value="50">50 თეთრამდე</option><option value="100">1 ლარამდე</option>
            </select>
          </label>
        </div>
      </Fold>
      <Fold title="კალკულატორი: შეამოწმე ნებისმიერი მგზავრობა">
        <Calculator tariffs={tariffs} values={values} places={places} />
      </Fold>

      {dirty && (
        <div className="asave">
          <span>საიტზე ჯერ ძველი ფასია</span>
          <button className="abtn" onClick={() => { setDraft(null); setAdded([]); }}>გაუქმება</button>
          <button className="abtn primary" onClick={submit} disabled={busy}>{busy ? 'ინახება…' : 'შენახვა'}</button>
        </div>
      )}
    </>
  );
}
