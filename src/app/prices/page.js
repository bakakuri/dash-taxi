import { q } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { staffed } from '@/lib/staffed';
import PricesView from './PricesView';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'ტაქსის ფასები — Dash Taxi',
  description: 'ტარიფები და ფიქსირებული ფასები სოფლებში, ქალაქებსა და აეროპორტამდე. ფასი ჩანს შეკვეთამდე.',
  alternates: { canonical: '/prices' },
};

export default async function PricesPage() {
  const tariffs = await staffed(await q('SELECT id,name,base,per_km,per_min,min_price,hourly,free_m,far_from_m,far_per_km,night_fee,stop_fee FROM tariffs WHERE active ORDER BY sort'));
  const s = await getSettings();
  const places = s.fixed_on === '0' ? [] : await q(`SELECT id,kind,name,prices FROM places WHERE kind <> 'landmark' AND prices <> '{}' ORDER BY name`);
  const pick = ['night_from', 'night_to', 'night_percent', 'fee_airport', 'fee_delivery', 'wait_free_min', 'wait_per_min', 'cancel_free_min', 'cancel_fee'];
  return <PricesView tariffs={tariffs} places={places} extra={Object.fromEntries(pick.map((k) => [k, s[k]]))} />;
}
