'use client';
// ფასების გვერდი: ყველა თანხა ერთ ადგილას, ერთი შენახვით და კალკულატორით.
import { useState } from 'react';
import { gel } from '@/lib/client';
import { fare, PARTS } from '@/lib/pricing';
import { Kv, Loading } from './ui';

// [ველი, წარწერა, ერთეული, აუცილებელი]
const TARIFF = [
  ['base', 'ჩაჯდომა, ₾', 'money', true],
  ['per_km', '1 კმ, ₾', 'money', true],
  ['per_min', '1 წუთი, ₾', 'money', true],
  ['min_price', 'მინიმალური ფასი, ₾', 'money', true],
  ['hourly', 'საათობრივი, 1 სთ, ₾', 'money', true],
  ['night_fee', 'ღამის ნამატი, ₾', 'money'],
  ['free_m', 'ჩაჯდომაში შედის, კმ', 'km'],
  ['stop_fee', 'ერთი გაჩერება, ₾', 'money'],
  ['far_from_m', 'შორი მანძილი იწყება, კმ', 'km'],
  ['far_per_km', 'შორ მანძილზე 1 კმ, ₾', 'money'],
];
const SETTINGS = {
  night_from: 'text', night_to: 'text', night_percent: 'int', night_fixed: 'text',
  surge_now: 'number', surge_windows: 'text', surge_fixed: 'text',
  fee_airport: 'money', fee_delivery: 'money', price_round: 'text',
  wait_free_min: 'int', wait_per_min: 'money', cancel_free_min: 'int', cancel_fee: 'money',
  commission_percent: 'number', ride_commission_percent: 'number',
};
const NAMES = { night_percent: 'ღამის პროცენტი', surge_now: 'კოეფიციენტი ახლა', fee_airport: 'აეროპორტის საფასური', fee_delivery: 'მიწოდების საფასური',
  wait_free_min: 'უფასო ლოდინი', wait_per_min: 'ლოდინის ფასი', cancel_free_min: 'უფასო გაუქმება', cancel_fee: 'გაუქმების საფასური',
  commission_percent: 'საკომისიო', ride_commission_percent: 'რეისის საკომისიო' };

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

const Num = ({ label, value, onChange, ...rest }) => (
  <label>{label}<input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} {...rest} /></label>
);
const Fold = ({ title, children, open }) => <details className="acard fold" open={open}><summary>{title}</summary><div>{children}</div></details>;

function Calculator({ tariffs, values, places }) {
  const [c, setC] = useState({ kind: 'taxi', km: '3', min: '8', stops: '0', hours: '2', time: '', place: '' });
  const set = (k) => (v) => setC((x) => ({ ...x, [k]: v }));
  // არჩეული საათი = დღევანდელი თარიღი თბილისის დროით; ცარიელი = ახლა.
  const today = new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);
  const scheduledAt = c.time ? new Date(`${today}T${c.time}:00+04:00`).toISOString() : null;
  const hourly = c.kind === 'hourly';
  return (
    <div className="acard acalc">
      <h3>კალკულატორი: რამდენი გამოვა</h3>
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
          const fixed = !hourly && !stops && c.place ? values.places[c.place]?.[t.id] : 0;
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

export default function Prices({ tariffs, extra, draft, setDraft, save, notify, go }) {
  const [busy, setBusy] = useState(false);
  if (!extra) return <Loading />;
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

  const edit = (group, id, key, value) => setDraft({ ...over, [group]: { ...over[group], [id]: { ...over[group][id], [key]: value } } });
  const setting = (key, value) => setDraft({ ...over, settings: { ...over.settings, [key]: value } });
  const field = (key, label, rest) => <Num label={label} value={form.settings[key]} onChange={(v) => setting(key, v)} {...rest} />;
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
    if (ok) { setDraft(null); notify('ფასები შენახულია'); }
  };

  return (
    <>
      <div className="atariffs">
        {tariffs.map((t) => (
          <div className="acard" key={t.id} data-card={t.id}>
            <div className="row"><h3>{t.name}</h3>
              <label className="acheck"><input type="checkbox" checked={form.tariffs[t.id].active} onChange={(e) => edit('tariffs', t.id, 'active', e.target.checked)} />ჩართული</label></div>
            <div className="afields">
              {TARIFF.map(([k, label]) => <Num key={k} name={k} label={label} value={form.tariffs[t.id][k]} onChange={(v) => edit('tariffs', t.id, k, v)} />)}
            </div>
          </div>
        ))}
      </div>
      <p className="ahint">ფასი = ჩაჯდომა + კმ + წუთი, მაგრამ არანაკლებ მინიმალურისა. „შორი მანძილი“ 0 = გამორთული.</p>

      <Calculator tariffs={tariffs} values={values} places={places} />

      <Fold title="ღამის ნამატი" open>
        <div className="afields">
          <label>ღამე იწყება<input type="time" value={form.settings.night_from} onChange={(e) => setting('night_from', e.target.value)} /></label>
          <label>ღამე მთავრდება<input type="time" value={form.settings.night_to} onChange={(e) => setting('night_to', e.target.value)} /></label>
          {field('night_percent', 'ნამატი პროცენტით, % (0 = არ არის)')}
        </div>
        <p className="ahint">ნამატი თანხით ₾ იწერება თითოეულ ტარიფში ზემოთ. ორივე ერთად იკრიბება.</p>
        {check('night_fixed', 'დაემატოს სოფლების ფიქსირებულ ფასსაც')}
      </Fold>
      <Fold title="პიკის საათი">
        {field('surge_windows', 'საათები და კოეფიციენტი, მაგ.: 08:00-10:00=1.3, 17:00-19:00=1.5', { inputMode: 'text' })}
        <div className="afields">{field('surge_now', 'კოეფიციენტი ახლა, ხელით (1 = არ არის, მაქს. 3)')}</div>
        {check('surge_fixed', 'მოქმედებდეს სოფლების ფიქსირებულ ფასზეც')}
      </Fold>
      <Fold title="დამატებითი საფასურები და დამრგვალება">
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
      <Fold title="ფასიანი ლოდინი და გაუქმება">
        <div className="afields">
          {field('wait_free_min', 'უფასო ლოდინი, წუთი')}
          {field('wait_per_min', 'ლოდინის ფასი წუთში, ₾ (0 = გამორთული)')}
          {field('cancel_free_min', 'უფასო გაუქმება აღებიდან, წუთი')}
          {field('cancel_fee', 'გაუქმების საფასური, ₾ (0 = გამორთული)')}
        </div>
      </Fold>
      <Fold title="საკომისიო მძღოლისგან">
        <div className="afields">
          {field('commission_percent', 'შეკვეთიდან, % (0 = არ ირიცხება)')}
          {field('ride_commission_percent', 'რეისის ადგილებიდან, %')}
        </div>
      </Fold>
      <Fold title={`სოფლებისა და ქალაქების ფიქსირებული ფასები (${places.length})`}>
        <p className="ahint">ფასი მოქმედებს ცენტრიდან ამ ადგილამდე და უკან. ცარიელი = ითვლება მანძილით. ახალი ადგილი ემატება <button className="link" onClick={() => go('places')}>„ადგილებში“</button>.</p>
        {places.map((p) => (
          <div className="aplace" key={p.id}>
            <b>{p.name}</b>
            <div className="afields four">
              {tariffs.map((t) => <Num key={t.id} label={t.name} value={form.places[p.id][t.id] ?? ''} placeholder="—" onChange={(v) => edit('places', p.id, t.id, v)} />)}
            </div>
          </div>
        ))}
      </Fold>

      {dirty && (
        <div className="asave">
          <span>შეუნახავი ცვლილებაა</span>
          <button className="abtn" onClick={() => setDraft(null)}>გაუქმება</button>
          <button className="abtn primary" onClick={submit} disabled={busy}>{busy ? 'ინახება…' : 'შენახვა'}</button>
        </div>
      )}
    </>
  );
}
