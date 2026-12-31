// შეტყობინებები დახურული საიტისთვის.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* ცარიელი */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Dash Taxi', {
    body: d.body || '', icon: '/icons/icon-192.png', tag: d.tag, renotify: !!d.tag,
    vibrate: d.urgent ? [300, 150, 300, 150, 300] : [200], requireInteraction: !!d.urgent, data: { url: d.url || '/' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const same = list.find((c) => new URL(c.url).pathname === url.pathname);
    return same ? same.focus() : self.clients.openWindow(url.href);
  }));
});
