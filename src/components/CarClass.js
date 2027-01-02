'use client';
// მანქანის ველები და კლასის ბარათები: რეგისტრაციისას და კლასის შეცვლისას.
import { CLASS_IDS, CLASS_NAMES, COLORS, classChecks, qualifies, ruleText } from '@/lib/classes';

export const emptyCar = { car: '', plate: '', color: '', year: '', seats: '', ac: false, class: '' };
const filled = (c) => String(c.year).length === 4 && Number(c.seats) > 0 && !!c.color;
// არჩეული კლასი მხოლოდ მაშინ ითვლება, თუ მონაცემები მის პირობებს აკმაყოფილებს.
export const picked = (car, rules) => (car.class && filled(car) && qualifies(car.class, car, rules) ? car.class : '');

export default function CarClass({ value, onChange, rules }) {
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const chosen = picked(value, rules);
  return (
    <>
      <input value={value.car} onChange={set('car')} placeholder="მარკა და მოდელი, მაგ.: Toyota Prius" aria-label="მარკა და მოდელი" maxLength={40} required />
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
      {rules && (
        <div className="kcards" role="radiogroup" aria-label="მანქანის კლასი">
          {CLASS_IDS.map((id) => {
            const bad = filled(value) && classChecks(id, value, rules).find(([ok]) => ok === false);
            return (
              <button type="button" role="radio" key={id} aria-checked={chosen === id} disabled={!!bad} onClick={() => onChange({ ...value, class: id })}>
                <img src={`/img/${id}.webp`} alt="" />
                <b>{CLASS_NAMES[id]}</b>
                <small>{ruleText(id, rules)}</small>
                {bad && <em>არ გადის: {bad[1]}</em>}
              </button>
            );
          })}
        </div>
      )}
      <p className="meta">{chosen ? `ითხოვ კლასს: ${CLASS_NAMES[chosen]}. ადმინისტრატორი ფოტოებით შეამოწმებს.`
        : filled(value) ? 'აირჩიე კლასი.' : 'შეავსე წელი, ფერი და ადგილები, რომ ნახო, რომელ კლასში გადიხარ.'}</p>
    </>
  );
}
