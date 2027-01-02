// ყველა თანხა თეთრებშია. ერთი ფუნქცია ითვლის ფასს სერვერზეც და ადმინის კალკულატორშიც.
import { surgeAt, isNight } from './surge.js';

const ten = (v) => Math.round(v / 10) * 10;
const n = (v) => Number(v) || 0;

// ფასის ნაწილების სახელები (ადმინისთვის).
export const PARTS = { base: 'ჩაჯდომა', km: 'გზა', far: 'შორი მანძილი', time: 'დრო', minimum: 'მინიმალურ ფასამდე', fixed: 'ფიქსირებული ფასი',
  hours: 'საათები', surge: 'პიკის საათი', night: 'ღამის ნამატი', stops: 'გაჩერებები', airport: 'აეროპორტის საფასური',
  delivery: 'მიწოდების საფასური', round: 'დამრგვალება' };

// t = ტარიფი, s = პარამეტრები. fixed = ადგილის ფიქსირებული ფასი (თუ არის).
export function fare(t, s, { kind = 'taxi', distanceM = 0, durationS = 0, hours = 0, stops = 0, scheduledAt = null, fixed = 0 }) {
  const parts = [];
  const add = (key, amount) => { if (amount) parts.push([key, Math.round(amount)]); };
  let ride, floor = 0;
  if (fixed) {
    ride = fixed;
    add('fixed', fixed);
  } else if (kind === 'hourly') {
    ride = n(t.hourly) * hours;
    add('hours', ride);
  } else {
    // ჩაჯდომაში შემავალი კმ უფასოა; „შორი“ ფასი მოქმედებს მითითებული კილომეტრის შემდეგ.
    const free = n(t.free_m);
    const paid = Math.max(0, distanceM - free);
    const far = n(t.far_from_m) && n(t.far_per_km) ? Math.max(0, distanceM - Math.max(n(t.far_from_m), free)) : 0;
    const km = (n(t.per_km) * (paid - far)) / 1000, farKm = (n(t.far_per_km) * far) / 1000, time = (n(t.per_min) * durationS) / 60;
    const raw = ten(n(t.base) + km + farKm + time);
    floor = n(t.min_price);
    ride = Math.max(floor, raw);
    add('base', n(t.base)); add('km', km); add('far', farKm); add('time', time);
    add('minimum', Math.max(0, floor - raw));
  }

  let total = ride, night = 0;
  // ფიქსირებულ ფასს ნამატი მხოლოდ მაშინ ემატება, თუ ადმინმა ჩართო.
  const k = !fixed || s.surge_fixed === '1' ? surgeAt(s, scheduledAt) : 1;
  if (k > 1) { const more = ten(ride * k) - ride; total += more; add('surge', more); }
  if (isNight(s, scheduledAt) && (!fixed || s.night_fixed !== '0')) {
    night = ten((ride * n(s.night_percent)) / 100) + n(t.night_fee);
    total += night;
    add('night', night);
  }
  if (!fixed && kind !== 'hourly') {
    const extra = { stops: n(t.stop_fee) * stops, airport: kind === 'airport' ? n(s.fee_airport) : 0,
      delivery: kind === 'delivery' ? n(s.fee_delivery) : 0 };
    for (const [key, amount] of Object.entries(extra)) { total += amount; add(key, amount); }
  }
  // ხელით ჩაწერილი ფიქსირებული ფასი ზუსტად რჩება, სანამ რამე არ დაემატება.
  if (!fixed || total !== fixed) {
    const step = n(s.price_round) || 10;
    total = Math.max(floor, Math.round(total / step) * step);
  }
  // ნაწილების ჯამი ზუსტად ფასს უდრის: სხვაობა დამრგვალებაა.
  add('round', total - parts.reduce((sum, [, amount]) => sum + amount, 0));
  return { total, night, surge: k, fixed: !!fixed, parts };
}

// რომელი კლასის მანქანას რომელი შეკვეთის აღება შეუძლია
export const CAN_SERVE = {
  eco: ['eco'], comfort: ['eco', 'comfort'], business: ['eco', 'comfort', 'business'], van: ['eco', 'van'],
};
// რომელ ტარიფებს იღებს მძღოლი: კატეგორიის ფარგლებში, რაც თვითონ არ გამოურთავს.
export const accepts = (d) => {
  const on = CAN_SERVE[d.class].filter((t) => !d.tariffs_off?.includes(t));
  return on.length ? on : CAN_SERVE[d.class];
};
