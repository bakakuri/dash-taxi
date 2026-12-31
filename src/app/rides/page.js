import RidesView from './RidesView';

export const metadata = {
  title: 'ქალაქთაშორისი ადგილებით — Dash Taxi',
  description: 'დაჯავშნე ადგილი ქალაქთაშორის რეისზე: წალკა, თბილისი და სხვა მიმართულებები.',
  alternates: { canonical: '/rides' },
};
export default function RidesPage() {
  return <RidesView />;
}
