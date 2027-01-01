import { headers } from 'next/headers';
import HomeView from '@/components/HomeView';
import AppHome from '@/components/AppHome';

export const metadata = { alternates: { canonical: '/' } };
// საძიებო სისტემისთვის: რა სერვისია და სად მუშაობს.
const BUSINESS = {
  '@context': 'https://schema.org', '@type': 'TaxiService', name: 'Dash Taxi', url: 'https://dashtaxi.online',
  image: 'https://dashtaxi.online/og.png', areaServed: ['წალკა', 'საქართველო'],
  provider: { '@type': 'Organization', name: 'Dash Taxi', url: 'https://dashtaxi.online' },
};

export default async function Home() {
  // Android აპს მხოლოდ რუკა და შეკვეთა სჭირდება, სარეკლამო გვერდი არა.
  if ((await headers()).get('user-agent')?.includes('DashClient')) return <AppHome />;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(BUSINESS) }} />
      <HomeView />
    </>
  );
}
