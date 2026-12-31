import BookingView from './BookingView';

export const metadata = { title: 'ჩემი ჯავშანი — Dash Taxi', robots: { index: false } };
export default async function BookingPage({ params }) {
  return <BookingView token={(await params).token} />;
}
