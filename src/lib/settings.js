import { q } from './db.js';

// ადმინიდან სამართავი პარამეტრები და საწყისი მნიშვნელობები.
export const DEFAULTS = {
  dispatcher_phone: '', company_name: 'Dash Taxi', company_id: '', company_address: '', company_email: '',
  commission_percent: '0', debt_limit: '0', center_lat: '41.5953', center_lon: '44.0914', center_radius_km: '5',
  dispatch_radius_km: '50', offer_seconds: '20', auto_assign: '0', next_order_km: '3', max_active_orders: '2',
  // თანხები თეთრებში. 0 = გამორთულია, სანამ ადმინი არ ჩაწერს.
  wait_free_min: '3', wait_per_min: '0', cancel_fee: '0', cancel_free_min: '5',
  surge_now: '1', surge_windows: '', surge_fixed: '0', fixed_on: '1', pay_day: '1', pay_hour: '4',
  // ღამის ნამატი (პროცენტი აქ, თანხა ტარიფში), დამატებითი საფასურები და დამრგვალების ბიჯი.
  night_from: '23:00', night_to: '06:00', night_percent: '0', night_fixed: '1', fee_airport: '0', fee_delivery: '0', price_round: '10',
  vip_radius_km: '5', vip_min_price: '0', missed_limit: '3',
  // დახურული საიტის მქონე მძღოლს (შეტყობინებებით) რამდენ წუთს ვთვლით ხაზზე; 0 = მხოლოდ გახსნილი.
  push_minutes: '10', ride_commission_percent: '0',
  // მანქანის კლასის პირობები: სამგზავრო ადგილები და გამოშვების წელი.
  eco_seats: '4', comfort_year: '2010', business_year: '2017', van_seats: '6',
};

// ესენი მთელი რიცხვებია (წუთები, წამები, ცალობა, თეთრები): SQL-ში int-ად გადაეცემა.
export const WHOLE = ['offer_seconds', 'max_active_orders', 'wait_free_min', 'cancel_free_min', 'pay_day', 'pay_hour', 'missed_limit', 'push_minutes',
  'wait_per_min', 'cancel_fee', 'debt_limit', 'vip_min_price', 'night_percent', 'fee_airport', 'fee_delivery', 'price_round',
  'eco_seats', 'comfort_year', 'business_year', 'van_seats'];

async function load() {
  const rows = await q('SELECT key,value FROM settings');
  const all = { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  // ადრე შენახულმა წილადმა შეკვეთები არ უნდა გააჩეროს.
  for (const key of WHOLE) all[key] = String(Math.trunc(Number(all[key])) || 0);
  return all;
}

// პარამეტრები წამში ასობითჯერ იკითხება; ერთი წამით ვიმახსოვრებთ, შენახვისას კი მაშინვე ვივიწყებთ.
export function getSettings() {
  const hit = globalThis.__dtSettings;
  if (hit && hit.until > Date.now()) return hit.data;
  const data = load();
  globalThis.__dtSettings = { data, until: Date.now() + 1000 };
  data.catch(() => { globalThis.__dtSettings = undefined; });
  return data;
}
export const resetSettings = () => { globalThis.__dtSettings = undefined; };
