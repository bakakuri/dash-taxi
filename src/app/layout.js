import './globals.css';

export const metadata = {
  title: 'Dash Taxi — ტაქსის გამოძახება',
  description: 'გამოიძახე ტაქსი ონლაინ: ფასი ჩანს შეკვეთამდე, მძღოლი რუკაზე.',
};
export const viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="ka">
      <head>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Georgian:wght@400;500;700;900&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
