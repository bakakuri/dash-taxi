import HomeView from '@/components/HomeView';

export const metadata = {
  title: 'ჩვენ შესახებ — Dash Taxi',
  description: 'ტაქსი, აეროპორტის ტრანსფერი, ქალაქთაშორისი და მიწოდება: წალკა და საქართველო.',
  alternates: { canonical: '/about' },
};
export default function AboutPage() {
  return <HomeView />;
}
