'use client';
import { useEffect, useState } from 'react';
import { isIos, standalone } from './PushButton';
import { useT } from '@/lib/i18n';

// ბრაუზერი ამ მოვლენას ერთხელ, ადრე აგზავნის, ამიტომ მოდულის ჩატვირთვისთანავე ვიჭერთ.
let deferred = null;
const listeners = new Set();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    listeners.forEach((f) => f());
  });
}

export default function InstallPrompt() {
  const { t } = useT();
  const [mode, setMode] = useState(null);
  useEffect(() => {
    try { if (localStorage.getItem('dt_install') === 'no') return; } catch { /* გამორთულია */ }
    if (standalone()) return;
    const show = () => setMode(deferred ? 'button' : isIos() ? 'ios' : null);
    show();
    listeners.add(show);
    return () => listeners.delete(show);
  }, []);
  if (!mode) return null;
  const close = () => { try { localStorage.setItem('dt_install', 'no'); } catch { /* გამორთულია */ } setMode(null); };
  const install = async () => {
    const e = deferred;
    deferred = null;
    setMode(null);
    e.prompt();
    if ((await e.userChoice).outcome === 'dismissed') close();
  };
  return (
    <aside className="install" aria-label={t('დაამატე მთავარ ეკრანზე')}>
      <img src="/icons/icon-192.png" alt="" />
      <div>
        <b>{t('დაამატე მთავარ ეკრანზე')}</b>
        <small>{mode === 'ios' ? t('Safari-ში დააჭირე გაზიარებას ⬆ და აირჩიე „Add to Home Screen“.') : t('საიტი აპლიკაციასავით გაიხსნება.')}</small>
      </div>
      {mode === 'button' && <button type="button" className="add" onClick={install}>{t('დამატება')}</button>}
      <button type="button" className="close" onClick={close} aria-label={t('დახურვა')}>✕</button>
    </aside>
  );
}
