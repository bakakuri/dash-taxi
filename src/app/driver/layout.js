// მძღოლის კაბინეტი ტელეფონზე ცალკე აპლიკაციად ინსტალირდება.
export const metadata = {
  title: 'მძღოლის კაბინეტი — Dash Taxi',
  manifest: '/driver.webmanifest',
  appleWebApp: { capable: true, title: 'Dash მძღოლი' },
};
export default function DriverLayout({ children }) {
  return children;
}
