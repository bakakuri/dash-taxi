import '@fontsource/noto-sans-georgian/400.css';
import '@fontsource/noto-sans-georgian/500.css';
import '@fontsource/noto-sans-georgian/700.css';
import '@fontsource/noto-sans-georgian/900.css';
import './globals.css';

const TITLE = 'Dash Taxi — ტაქსის გამოძახება';
const DESCRIPTION = 'გამოიძახე ტაქსი ონლაინ: ფასი ჩანს შეკვეთამდე, მძღოლი რუკაზე. აეროპორტი, ქალაქთაშორისი, მიწოდება.';

export const metadata = {
  metadataBase: new URL('https://dashtaxi.online'),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: 'Dash Taxi',
  manifest: '/app.webmanifest',
  appleWebApp: { capable: true, title: 'Dash Taxi' },
  icons: { apple: '/icons/icon-180.png' },
  openGraph: {
    type: 'website', siteName: 'Dash Taxi', title: TITLE, description: DESCRIPTION, locale: 'ka_GE',
    images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Dash Taxi' }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: ['/og.png'] },
};
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#ffd60a' };

export default function RootLayout({ children }) {
  return (
    <html lang="ka">
      <body>{children}</body>
    </html>
  );
}
