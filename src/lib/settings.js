import { q } from './db.js';

// ადმინიდან სამართავი პარამეტრები და საწყისი მნიშვნელობები.
export const DEFAULTS = {
  dispatcher_phone: '', company_name: 'Dash Taxi', company_id: '', company_address: '', company_email: '',
  commission_percent: '0', debt_limit: '0', center_lat: '41.5953', center_lon: '44.0914', center_radius_km: '5',
  dispatch_radius_km: '50',
};

export async function getSettings() {
  const rows = await q('SELECT key,value FROM settings');
  return { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}
