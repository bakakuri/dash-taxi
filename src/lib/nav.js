// ნავიგაციის გამოთვლები და ქართული მითითებები. წერტილები: [lon, lat].
const R = 6371000, rad = (d) => (d * Math.PI) / 180;

// „ადგილზე ვარ“ ამ მანძილზე შორიდან ფასიან ლოდინს და საფასურს აღარ რთავს, მ.
export const ARRIVE_M = 500;

// საქართველოს საზღვრების უხეში ჩარჩო; რუკაც და შეკვეთებიც მხოლოდ აქ არის.
export const inGeorgia = (lat, lon) => lat >= 41 && lat <= 43.7 && lon >= 39.9 && lon <= 46.8;

export function meters(a, b) {
  const x = rad(b[0] - a[0]) * Math.cos(rad((a[1] + b[1]) / 2)), y = rad(b[1] - a[1]);
  return Math.hypot(x, y) * R;
}

export function cumulative(path) {
  const out = [0];
  for (let i = 1; i < path.length; i++) out.push(out[i - 1] + meters(path[i - 1], path[i]));
  return out;
}

// მარშრუტზე უახლოესი წერტილი: რამდენით დაშორდა (off), რამდენი გაიარა (along) და რომელ მონაკვეთზეა.
// from: წინა მონაკვეთი, რომ წრიულ ან უკან დაბრუნებულ გზაზე პოზიცია არ გადახტეს.
export function snap(path, sums, p, from = 0) {
  const search = (start, end) => {
    let best = { off: Infinity, along: 0, index: start, point: path[start] };
    for (let i = start; i < end; i++) {
      const a = path[i], b = path[i + 1], k = Math.cos(rad(a[1]));
      const dx = (b[0] - a[0]) * k, dy = b[1] - a[1], px = (p[0] - a[0]) * k, py = p[1] - a[1];
      const t = dx || dy ? Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy))) : 0;
      const point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const off = meters(p, point);
      if (off < best.off) best = { off, along: sums[i] + (sums[i + 1] - sums[i]) * t, index: i, point };
    }
    return best;
  };
  const last = path.length - 1;
  const near = search(Math.max(0, from - 2), Math.min(last, from + 40));
  return near.off < 40 ? near : search(0, last);
}

const TURN = {
  left: 'მოუხვიეთ მარცხნივ', right: 'მოუხვიეთ მარჯვნივ',
  'slight left': 'გადაიხარეთ მარცხნივ', 'slight right': 'გადაიხარეთ მარჯვნივ',
  'sharp left': 'მკვეთრად მოუხვიეთ მარცხნივ', 'sharp right': 'მკვეთრად მოუხვიეთ მარჯვნივ',
  uturn: 'მობრუნდით უკან', straight: 'გააგრძელეთ პირდაპირ',
};
export const ANGLE = { uturn: -180, 'sharp left': -135, left: -90, 'slight left': -45, straight: 0, 'slight right': 45, right: 90, 'sharp right': 135 };
const ORDINAL = ['', 'პირველი', 'მეორე', 'მესამე', 'მეოთხე', 'მეხუთე', 'მეექვსე', 'მეშვიდე', 'მერვე'];
const side = (m) => (m?.includes('left') ? 'მარცხნივ' : 'მარჯვნივ');

export function instruction(step) {
  const { type, modifier, exit } = step;
  if (type === 'depart') return 'დაიწყეთ მოძრაობა';
  if (type === 'arrive') return 'დანიშნულების ადგილი';
  if (type === 'roundabout' || type === 'rotary') {
    return exit && ORDINAL[exit] ? `წრიულზე ${ORDINAL[exit]} გასასვლელით გადით` : 'შედით წრიულზე';
  }
  if (type === 'fork') return modifier === 'straight' ? TURN.straight : `გზაგასაყართან დარჩით ${side(modifier)}`;
  if (type === 'off ramp') return `გადაუხვიეთ გასასვლელზე ${side(modifier)}`;
  if (type === 'merge') return 'შეუერთდით გზას';
  const turn = TURN[modifier] || TURN.straight;
  return type === 'end of road' ? `გზის ბოლოს ${turn}` : turn;
}

// ისეთი „მანევრი“, რომელიც მძღოლისგან არაფერს ითხოვს, ბანერში არ ჩანს.
export const quiet = (s) => ['new name', 'continue', 'notification', 'exit roundabout', 'exit rotary'].includes(s.type)
  && (!s.modifier || s.modifier === 'straight');

export function distanceText(m) {
  if (m >= 1000) return `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} კმ`;
  return `${Math.max(10, Math.round(m / (m > 200 ? 50 : 10)) * (m > 200 ? 50 : 10))} მ`;
}
export const spokenDistance = (m) => (m >= 950 ? `${Math.round(m / 100) / 10} კილომეტრში` : `${Math.max(50, Math.round(m / 50) * 50)} მეტრში`);

// მარშრუტის მომზადება: თითო მანევრს ენიჭება მანძილი დასაწყისიდან.
export function prepare(route) {
  const sums = cumulative(route.path), total = sums[sums.length - 1] || 1;
  const length = route.steps.reduce((n, s) => n + s.distance, 0) || 1;
  let run = 0;
  const steps = route.steps.map((s) => { const at = (run * total) / length; run += s.distance; return { ...s, at }; });
  return { ...route, sums, total, turns: steps.filter((s) => s.type !== 'depart' && !quiet(s)), steps };
}
