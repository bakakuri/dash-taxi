export default function manifest() {
  return {
    name: 'Dash Taxi', short_name: 'Dash Taxi', description: 'ტაქსის გამოძახება', lang: 'ka',
    start_url: '/', scope: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#ffd60a',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
    shortcuts: [{ name: 'მძღოლის კაბინეტი', url: '/driver' }],
  };
}
