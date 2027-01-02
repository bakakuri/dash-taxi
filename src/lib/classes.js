// მანქანის კლასები: პირობები, საჭირო ფოტოები და შემოწმება. საერთოა სერვერისა და ბრაუზერისთვის.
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

// ადმინის პარამეტრებიდან.
export const classRules = (s = {}) => ({
  ecoSeats: Number(s.eco_seats ?? 4), comfortYear: Number(s.comfort_year ?? 2010),
  businessYear: Number(s.business_year ?? 2017), vanSeats: Number(s.van_seats ?? 6),
});

export const ruleText = (cls, r) => ({
  eco: `${r.ecoSeats}+ ადგილი`,
  comfort: `${r.comfortYear}+ წელი, კონდიციონერი`,
  business: `${r.businessYear}+ წელი, მუქი, ბიზნესკლასი`,
  van: `${r.vanSeats}+ ადგილი`,
}[cls]);

// [შედეგი, აღწერა]. შედეგი null: ამას ადმინი ფოტოთი ამოწმებს.
export function classChecks(cls, car, r) {
  const year = Number(car.year) || 0, seats = Number(car.seats) || 0;
  const seat = (min) => [seats >= min, `${min}+ სამგზავრო ადგილი${seats ? ` (აქვს ${seats})` : ''}`];
  const since = (min) => [year >= min, `${min} ან უფრო ახალი${year ? ` (${year})` : ''}`];
  if (cls === 'comfort') return [seat(r.ecoSeats), since(r.comfortYear), [!!car.ac, 'კონდიციონერი']];
  if (cls === 'business') {
    return [seat(r.ecoSeats), since(r.businessYear), [DARK.has(car.color), `მუქი ფერი${car.color ? ` (${car.color})` : ''}`],
      [null, 'ბიზნესკლასის მოდელი']];
  }
  if (cls === 'van') return [seat(r.vanSeats)];
  return [seat(r.ecoSeats)];
}

export const qualifies = (cls, car, r) => CLASS_IDS.includes(cls) && classChecks(cls, car, r).every(([ok]) => ok !== false);

// მანქანის სახელი, როგორც მგზავრს და ადმინს უჩანს.
export const carName = (model, color) => (!color || color === 'სხვა' ? model : `${model}, ${color}`);
export const carModel = (name, color) => (color && name.endsWith(`, ${color}`) ? name.slice(0, -color.length - 2) : name);
