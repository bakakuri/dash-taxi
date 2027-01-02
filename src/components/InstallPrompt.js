'use client';
import { useEffect, useState } from 'react';
import { isIos, standalone } from './PushButton';
import { useT } from '@/lib/i18n';
import Icon from './Icon';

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

// apk: Android-ის ბრაუზერში „მთავარ ეკრანზე დამატების“ ნაცვლად ნამდვილ აპს ვთავაზობთ.
export default function InstallPrompt({ apk }) {
  const { t } = useT();
  const [mode, setMode] = useState(null);
  useEffect(() => {
    if (window.DashClient) return;
    const native = apk && /Android/.test(navigator.userAgent) && !window.DashDriver && !window.DashAdmin;
    try { if (localStorage.getItem(native ? 'dt_apk' : 'dt_install') === 'no') return; } catch { /* გამორთულია */ }
    if (native) return setMode('apk');
    if (standalone()) return;
    const show = () => setMode(deferred ? 'button' : isIos() ? 'ios' : null);
    show();
    listeners.add(show);
    return () => listeners.delete(show);
  }, []);
  if (!mode) return null;
  const close = () => { try { localStorage.setItem(mode === 'apk' ? 'dt_apk' : 'dt_install', 'no'); } catch { /* გამორთულია */ } setMode(null); };
  const install = async () => {
    const e = deferred;
    deferred = null;
    setMode(null);
    e.prompt();
    if ((await e.userChoice).outcome === 'dismissed') close();
  };
  return (
    <aside className="install" aria-label={t(mode === 'apk' ? 'Android აპი' : 'დაამატე მთავარ ეკრანზე')}>
      <img src="/icons/icon-192.png" alt="" />
      <div>
        <b>{mode === 'apk' ? 'Dash Taxi' : t('დაამატე მთავარ ეკრანზე')}</b>
        <small>{mode === 'apk' ? t('Android აპი') : mode === 'ios' ? t('Safari-ში დააჭირე გაზიარებას ⬆ და აირჩიე „Add to Home Screen“.') : t('საიტი აპლიკაციასავით გაიხსნება.')}</small>
      </div>
      {mode === 'button' && <button type="button" className="add" onClick={install}>{t('დამატება')}</button>}
      {mode === 'apk' && <a className="add" href={apk} download>{t('ჩამოტვირთვა')}</a>}
      <button type="button" className="close" onClick={close} aria-label={t('დახურვა')}><Icon name="close" size={18} /></button>
    </aside>
  );
}
