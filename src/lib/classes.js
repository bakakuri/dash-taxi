// მანქანის კატეგორია ავტომატურად დგინდება მოდელის, წლისა და მონაცემების მიხედვით. საერთოა სერვერისა და ბრაუზერისთვის.
export const CLASS_NAMES = { eco: 'ეკონომი', comfort: 'კომფორტი', business: 'ბიზნესი', van: 'მინივენი' };
export const CLASS_IDS = Object.keys(CLASS_NAMES);

export const COLORS = ['თეთრი', 'შავი', 'ვერცხლისფერი', 'ნაცრისფერი', 'მუქი ნაცრისფერი', 'ლურჯი', 'მუქი ლურჯი',
  'წითელი', 'შინდისფერი', 'ყვითელი', 'მწვანე', 'მუქი მწვანე', 'სხვა'];
const DARK = new Set(['შავი', 'მუქი ნაცრისფერი', 'მუქი ლურჯი', 'შინდისფერი', 'მუქი მწვანე']);

export const DOC_LABELS = {
  selfie: 'სახის ფოტო', license: 'მართვის მოწმობა', car: 'მანქანის ფოტო', registration: 'ტექპასპორტი',
  salon: 'სალონის ფოტო', salon_back: 'უკანა სავარძლები', seats: 'ყველა სავარძელი',
};
const EXTRA_DOCS = { eco: [], comfort: ['salon'], business: ['salon', 'salon_back'], van: ['seats'] };
export const docsFor = (cls) => ['selfie', 'license', 'car', 'registration', ...(EXTRA_DOCS[cls] ?? [])];

// საწყისი სია: „მოდელი, კომფორტის წელი, ბიზნესის წელი“ („-“ ნიშნავს, რომ ამ კატეგორიაში არ გადის). ადმინიდან იცვლება.
export const DEFAULT_CARS = `Audi A4, 2012, -
Audi A6, 2010, 2017
Audi A8, 2010, 2017
BMW 3, 2012, -
BMW 5, 2010, 2017
BMW 7, 2010, 2017
Chevrolet Cruze, -, -
Chevrolet Malibu, 2013, -
Ford Focus, -, -
Ford Fusion, 2013, -
Ford Transit, -, -
Genesis G80, 2017, 2017
Honda Accord, 2012, -
Honda Civic, 2016, -
Honda Fit, -, -
Honda Odyssey, -, -
Hyundai Accent, -, -
Hyundai Elantra, 2014, -
Hyundai Grandeur, 2012, -
Hyundai Santa Fe, 2013, -
Hyundai Sonata, 2011, -
Hyundai Starex, -, -
Kia Cerato, 2014, -
Kia K5, 2011, -
Kia K8, 2012, -
Kia Optima, 2011, -
Kia Rio, -, -
Lexus ES, 2010, 2017
Lexus GS, 2010, 2017
Lexus LS, 2010, 2017
Lexus RX, 2012, -
Mazda 3, -, -
Mazda 6, 2012, -
Mercedes-Benz B, -, -
Mercedes-Benz C, 2010, -
Mercedes-Benz E, 2010, 2017
Mercedes-Benz S, 2010, 2017
Mercedes-Benz V, -, -
Mercedes-Benz Vito, -, -
Mitsubishi Delica, -, -
Mitsubishi Lancer, -, -
Nissan Altima, 2012, -
Nissan Note, -, -
Nissan Teana, 2010, -
Nissan Tiida, -, -
Opel Astra, -, -
Opel Zafira, -, -
Skoda Octavia, 2013, -
Skoda Superb, 2010, -
Subaru Legacy, 2012, -
Toyota Alphard, -, -
Toyota Aqua, -, -
Toyota Avensis, 2010, -
Toyota Camry, 2010, -
Toyota Corolla, 2014, -
Toyota Highlander, 2012, -
Toyota Prius, -, -
Toyota RAV4, 2013, -
Toyota Sienna, -, -
Toyota Yaris, -, -
Volkswagen Golf, -, -
Volkswagen Jetta, 2014, -
Volkswagen Passat, 2010, -
Volkswagen Transporter, -, -`;

const year = (s) => (s === '-' ? 0 : /^(19|20)\d\d$/.test(s) ? Number(s) : null);
// [{ name, comfort, business }] ; შეცდომისას { line } (რომელი სტრიქონია არასწორი).
export function parseCars(text) {
  const cars = [];
  const lines = String(text ?? '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const [name, comfort, business, extra] = lines[i].split(',').map((x) => x.trim());
    const c = year(comfort), b = year(business);
    if (!name || name.length > 40 || c === null || b === null || extra !== undefined) return { line: i + 1 };
    cars.push({ name, comfort: c, business: b });
  }
  return { cars };
}

const words = (s) => String(s).toLowerCase().replace(/mercedes[- ]benz/g, 'mercedes').split(/[^a-z0-9]+/).filter(Boolean);
// სახელი სიის მოდელს ემთხვევა დასაწყისიდან; „E“, „ES“ ან „5“ ინდექსსაც ფარავს (E200, ES350, 528i).
export function findModel(model, cars) {
  const have = words(model);
  let best = null, size = 0;
  for (const car of cars) {
    const want = words(car.name);
    const fits = want.length && want.every((w, i) => have[i] === w
      || (i === want.length - 1 && /^([a-z]{1,2}|\d)$/.test(w) && new RegExp(`^${w}\\d{2,3}[a-z]{0,2}$`).test(have[i] ?? '')));
    if (fits && want.join('').length > size) { best = car; size = want.join('').length; }
  }
  return best;
}

// აკრეფისას: სიის მოდელები, რომლებსაც ნაწერი ემთხვევა.
export function suggest(text, cars) {
  const typed = words(text);
  if (typed.join('').length < 2 || findModel(text, cars)) return [];
  return cars.filter((c) => typed.every((t) => words(c.name).some((w) => w.startsWith(t)))).slice(0, 4);
}

// ადმინის პარამეტრებიდან.
export const classRules = (s = {}) => ({
  ecoSeats: Number(s.eco_seats ?? 4), vanSeats: Number(s.van_seats ?? 6),
  cars: parseCars(s.car_list || DEFAULT_CARS).cars ?? parseCars(DEFAULT_CARS).cars,
});

export const isDark = (color) => DARK.has(color);

// car: { model, color, year, seats, ac }
export function classify(car, r) {
  const y = Number(car.year) || 0, seats = Number(car.seats) || 0;
  if (seats >= r.vanSeats) return 'van';
  const m = findModel(car.model, r.cars);
  if (!m || !car.ac || seats < r.ecoSeats) return 'eco';
  if (m.business && y >= m.business && isDark(car.color)) return 'business';
  return m.comfort && y >= m.comfort ? 'comfort' : 'eco';
}

// რატომ ეს კატეგორია: მოდელისთვის შესაძლო უმაღლესის პირობები. [შედეგი, აღწერა]
export function classChecks(car, r) {
  const y = Number(car.year) || 0, seats = Number(car.seats) || 0;
  if (seats >= r.vanSeats) return { target: 'van', checks: [[true, `${r.vanSeats}+ სამგზავრო ადგილი (აქვს ${seats})`]] };
  const seat = [seats >= r.ecoSeats, `${r.ecoSeats}+ სამგზავრო ადგილი (აქვს ${seats})`];
  const m = findModel(car.model, r.cars);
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
