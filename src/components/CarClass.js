'use client';
// მანქანის ველები. კატეგორია მონაცემებით ავტომატურად დგინდება და მაშინვე ჩანს.
import { CLASS_NAMES, COLORS, classChecks, classify } from '@/lib/classes';

export const emptyCar = { car: '', plate: '', color: '', year: '', seats: '', ac: false };
const filled = (c) => c.car.trim().length > 1 && String(c.year).length === 4 && Number(c.seats) > 0 && !!c.color;

function Result({ value, rules }) {
  const car = { ...value, model: value.car };
  const cls = classify(car, rules), { target, checks } = classChecks(car, rules);
  const missing = checks.filter(([ok]) => !ok).map(([, label]) => label);
  return (
    <div className="kauto" role="status">
      <img src={`/img/${cls}.webp`} alt="" />
      <div>
        <b>კატეგორია: {CLASS_NAMES[cls]}</b>
        <small>{missing.length ? `${CLASS_NAMES[target]}სთვის აკლია: ${missing.join(', ')}` : 'ადმინისტრატორი ფოტოებით შეამოწმებს.'}</small>
      </div>
    </div>
  );
}

export default function CarClass({ value, onChange, rules }) {
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <>
      <input value={value.car} onChange={set('car')} placeholder="მარკა და მოდელი, მაგ.: Toyota Camry" aria-label="მარკა და მოდელი" maxLength={40} required />
      <div className="pair">
        <input value={value.plate} onChange={set('plate')} placeholder="სახ. ნომერი" aria-label="სახელმწიფო ნომერი" maxLength={12} required />
        <select value={value.color} onChange={set('color')} aria-label="ფერი" required>
          <option value="">ფერი</option>
          {COLORS.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="pair">
        <input value={value.year} onChange={set('year')} placeholder="წელი (2015)" aria-label="გამოშვების წელი" inputMode="numeric" pattern="(19|20)[0-9]{2}" maxLength={4} required />
        <input value={value.seats} onChange={set('seats')} placeholder="მგზ. ადგილები" aria-label="სამგზავრო ადგილების რაოდენობა (მძღოლის გარდა)" inputMode="numeric" pattern="[0-9]{1,2}" maxLength={2} required />
      </div>
      <label className="checkline"><input type="checkbox" checked={value.ac} onChange={set('ac')} /> კონდიციონერი აქვს</label>
      {rules && filled(value) ? <Result value={value} rules={rules} />
        : <p className="meta">შეავსე ველები და კატეგორია ავტომატურად გამოჩნდება.</p>}
    </>
  );
}
