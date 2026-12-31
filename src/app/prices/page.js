import { q } from '@/lib/db';
import PricesView from './PricesView';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'ტაქსის ფასები — Dash Taxi',
  description: 'ტარიფები და ფიქსირებული ფასები სოფლებში, ქალაქებსა და აეროპორტამდე. ფასი ჩანს შეკვეთამდე.',
  alternates: { canonical: '/prices' },
};

export default async function PricesPage() {
  const tariffs = await q('SELECT id,name,base,per_km,per_min,min_price,hourly FROM tariffs WHERE active ORDER BY sort');
  const places = await q(`SELECT id,kind,name,prices FROM places WHERE kind <> 'landmark' AND prices <> '{}' ORDER BY name`);
  return <PricesView tariffs={tariffs} places={places} />;
}
