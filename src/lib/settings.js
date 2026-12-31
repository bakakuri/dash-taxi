import { q } from './db.js';

// ადმინიდან სამართავი პარამეტრები და საწყისი მნიშვნელობები.
export const DEFAULTS = {
  dispatcher_phone: '', company_name: 'Dash Taxi', company_id: '', company_address: '', company_email: '',
  commission_percent: '0', debt_limit: '0', center_lat: '41.5953', center_lon: '44.0914', center_radius_km: '5',
  dispatch_radius_km: '50', offer_seconds: '20', auto_assign: '0', next_order_km: '3', max_active_orders: '2',
  // თანხები თეთრებში. 0 = გამორთულია, სანამ ადმინი არ ჩაწერს.
  wait_free_min: '3', wait_per_min: '0', cancel_fee: '0', cancel_free_min: '5',
  surge_now: '1', surge_windows: '', pay_hour: '4',
  vip_radius_km: '5', vip_min_price: '0', missed_limit: '3',
  // დახურული საიტის მქონე მძღოლს (შეტყობინებებით) რამდენ წუთს ვთვლით ხაზზე; 0 = მხოლოდ გახსნილი.
  push_minutes: '10', ride_commission_percent: '0',
};

export async function getSettings() {
  const rows = await q('SELECT key,value FROM settings');
  return { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}
