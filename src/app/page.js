import AppHome from '@/components/AppHome';

export const metadata = { alternates: { canonical: '/' } };
// საძიებო სისტემისთვის: რა სერვისია და სად მუშაობს.
const BUSINESS = {
  '@context': 'https://schema.org', '@type': 'TaxiService', name: 'Dash Taxi', url: 'https://dashtaxi.online',
  image: 'https://dashtaxi.online/og.png', areaServed: ['წალკა', 'საქართველო'],
  provider: { '@type': 'Organization', name: 'Dash Taxi', url: 'https://dashtaxi.online' },
};

// საიტი და Android აპი ერთნაირია: რეგისტრაცია, მერე რუკა და შეკვეთა.
export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(BUSINESS) }} />
      <AppHome />
    </>
  );
}
