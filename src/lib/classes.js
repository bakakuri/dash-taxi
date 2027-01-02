// მანქანის კატეგორია ავტომატურად: მარკა-მოდელი, წელი, ფერი, ადგილები. საერთოა სერვერისა და ბრაუზერისთვის (კატალოგის გარეშე).
export const CLASS_NAMES = { eco: 'ეკონომი', comfort: 'კომფორტი', business: 'ბიზნესი', van: 'მინივენი' };
export const CLASS_IDS = Object.keys(CLASS_NAMES);

export const COLORS = ['თეთრი', 'შავი', 'ვერცხლისფერი', 'ნაცრისფერი', 'მუქი ნაცრისფერი', 'ლურჯი', 'მუქი ლურჯი',
  'წითელი', 'შინდისფერი', 'ყვითელი', 'მწვანე', 'მუქი მწვანე', 'სხვა'];
const DARK = new Set(['შავი', 'მუქი ნაცრისფერი', 'მუქი ლურჯი', 'შინდისფერი', 'მუქი მწვანე']);
export const isDark = (color) => DARK.has(color);

export const DOC_LABELS = {
  selfie: 'სახის ფოტო', license: 'მართვის მოწმობა', car: 'მანქანის ფოტო', registration: 'ტექპასპორტი',
  salon: 'სალონის ფოტო', salon_back: 'უკანა სავარძლები', seats: 'ყველა სავარძელი',
};
const EXTRA_DOCS = { eco: [], comfort: ['salon'], business: ['salon', 'salon_back'], van: ['seats'] };
export const docsFor = (cls) => ['selfie', 'license', 'car', 'registration', ...(EXTRA_DOCS[cls] ?? [])];

// სიაში არმყოფი მანქანისთვის: მძღოლი ხელით არაფერს წერს.
export const OTHER = 'სხვა მოდელი';
export const OTHER_BRAND = 'სხვა';
export const carTitle = (brand, model) => (model !== OTHER ? `${brand} ${model}` : brand === OTHER_BRAND ? 'სხვა მარკა' : brand);

const words = (s) => String(s).toLowerCase().replace(/mercedes[- ]benz/g, 'mercedes').replace(/\+/g, ' plus ').split(/[^a-z0-9]+/).filter(Boolean);
const memo = new Map();
const tokens = (s) => { let t = memo.get(s); if (!t) memo.set(s, (t = words(s))); return t; };

// მანქანის სახელი -> სიის ჩანაწერი. brands: { მარკა: [[მოდელი, კომფორტის წელი, ბიზნესის წელი]] }.
// ძველად ხელით ჩაწერილსაც ცნობს: „mercedes E200“ -> E-Class, „BMW 528i“ -> 5 Series.
export function findCar(name, brands) {
  if (name === carTitle(OTHER_BRAND, OTHER)) return { brand: OTHER_BRAND, model: OTHER, comfort: 0, business: 0 };
  const have = words(name);
  let best = null, size = 0;
  for (const [brand, models] of Object.entries(brands)) {
    const start = tokens(brand);
    if (!start.length || start[0] !== have[0]) continue;
    if (!best && have.length === start.length && start.every((w, i) => have[i] === w)) best = { brand, model: OTHER, comfort: 0, business: 0 };
    for (const [model, comfort, business] of models) {
      let want = tokens(`${brand} ${model}`);
      if (['class', 'series'].includes(want[want.length - 1])) want = want.slice(0, -1);
      const fits = want.every((w, i) => have[i] === w
        || (i === want.length - 1 && /^([a-z]{1,2}|\d)$/.test(w) && new RegExp(`^${w}\\d{2,3}[a-z]{0,2}$`).test(have[i] ?? '')));
      if (fits && want.join('').length > size) { best = { brand, model, comfort, business }; size = want.join('').length; }
    }
  }
  return best;
}

// car: { model (სრული სახელი), color, year, seats, ac }
export function classify(car, r) {
  const y = Number(car.year) || 0, seats = Number(car.seats) || 0;
  if (seats >= r.vanSeats) return 'van';
  const m = findCar(car.model, r.brands);
  if (!m || !car.ac || seats < r.ecoSeats) return 'eco';
  if (m.business && y >= m.business && isDark(car.color)) return 'business';
  return m.comfort && y >= m.comfort ? 'comfort' : 'eco';
}

// რატომ ეს კატეგორია: მოდელისთვის შესაძლო უმაღლესის პირობები. [შედეგი, აღწერა]
export function classChecks(car, r) {
  const y = Number(car.year) || 0, seats = Number(car.seats) || 0;
  if (seats >= r.vanSeats) return { target: 'van', checks: [[true, `${r.vanSeats}+ სამგზავრო ადგილი (აქვს ${seats})`]] };
  const seat = [seats >= r.ecoSeats, `${r.ecoSeats}+ სამგზავრო ადგილი (აქვს ${seats})`];
  const m = findCar(car.model, r.brands);
  const target = m?.business ? 'business' : m?.comfort ? 'comfort' : 'eco';
  if (target === 'eco') return { target, checks: [seat] };
  const min = m[target];
  return { target, checks: [seat, [y >= min, `${min} წელი ან უფრო ახალი (${y})`], [!!car.ac, 'კონდიციონერი'],
    ...(target === 'business' ? [[isDark(car.color), `მუქი ფერი (${car.color})`]] : [])] };
}

// მანქანის სახელი, როგორც მგზავრს და ადმინს უჩანს.
export const carName = (model, color) => (!color || color === 'სხვა' ? model : `${model}, ${color}`);
export const carModel = (name, color) => (color && name.endsWith(`, ${color}`) ? name.slice(0, -color.length - 2) : name);

// ავტომატური კატეგორია (ხელით მინიჭებულს არ ეხება). run: (sql, params) => rows. აბრუნებს შეცვლილი მძღოლების id-ებს.
export async function reclassify(run, rules, driver = null) {
  const drivers = await run(`SELECT id,class,car,color,car_year AS year,seats,ac FROM drivers
    WHERE NOT class_manual AND ($1::int IS NULL OR id=$1)`, [driver]);
  const changed = [];
  for (const d of drivers) {
    // წლისა და ადგილების გარეშე: მინივენი მინივენად რჩება, დანარჩენი ეკონომია.
    const cls = d.year && d.seats ? classify({ ...d, model: carModel(d.car, d.color) }, rules) : d.class === 'van' ? 'van' : 'eco';
    if (cls === d.class) continue;
    await run('UPDATE drivers SET class=$2 WHERE id=$1', [d.id, cls]);
    changed.push(d.id);
  }
  // განსახილველ მოთხოვნებზეც ახალი წესი მოქმედებს.
  const requests = await run(`SELECT id,class,car AS model,color,car_year AS year,seats,ac FROM class_requests
    WHERE status='pending' AND ($1::int IS NULL OR driver_id=$1)`, [driver]);
  for (const x of requests) {
    const cls = classify(x, rules);
    if (cls !== x.class) await run('UPDATE class_requests SET class=$2 WHERE id=$1', [x.id, cls]);
  }
  return changed;
}
