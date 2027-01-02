'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import Icon from './Icon';

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const flag = {
  get: (id) => { try { return localStorage.getItem(`dt_push_${id}`) === '1'; } catch { return false; } },
  set: (id) => { try { localStorage.setItem(`dt_push_${id}`, '1'); } catch { /* არ არის კრიტიკული */ } },
};

async function connect(target, lang) {
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready;
  const { key } = await api('/api/push');
  const want = bytes(key);
  let sub = await reg.pushManager.getSubscription();
  // სერვერის გასაღები თუ შეიცვალა, ძველი გამოწერა აღარ მუშაობს.
  const have = sub?.options.applicationServerKey && new Uint8Array(sub.options.applicationServerKey);
  if (sub && have && have.join() !== want.join()) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
  await api('/api/push', { ...target, subscription: sub.toJSON(), lang });
}

// target: { order } | { booking } | {} (მძღოლი). id მხოლოდ ამ ტელეფონში დასამახსოვრებლად.
export default function PushButton({ target = {}, id, lang = 'ka', t = (s) => s, onChange }) {
  const [state, setState] = useState(null);
  const run = useCallback(async () => {
    await connect(target, lang);
    flag.set(id);
    setState('on');
    onChange?.(true);
  }, [id, lang]);

  useEffect(() => {
    // Android აპში შეტყობინებებს თვითონ აპი აკეთებს.
    if (window.DashClient) return;
    if (!supported()) return setState(isIos() && !standalone() ? 'ios' : null);
    if (Notification.permission === 'denied') return setState('denied');
    // ერთხელ ჩართული თავისით აღდგება (მაგ. ხელახლა შესვლის შემდეგ).
    if (Notification.permission === 'granted' && flag.get(id)) run().catch(() => setState('off'));
    else setState('off');
  }, [run]);

  const enable = async () => {
    setState('wait');
    try {
      if (await Notification.requestPermission() !== 'granted') return setState('denied');
      await run();
    } catch { setState('failed'); }
  };

  if (state === null) return null;
  if (state === 'on') return <p className="meta"><Icon name="bell" size={15} /> {t('შეტყობინებები ჩართულია')}</p>;
  if (state === 'ios') return <p className="meta"><Icon name="bell" size={15} /> {t('iPhone-ზე შეტყობინებისთვის ჯერ საიტი მთავარ ეკრანზე დაამატე და იქიდან გახსენი.')}</p>;
  if (state === 'denied') return <p className="meta"><Icon name="bellOff" size={15} /> {t('შეტყობინებები ბრაუზერში გამორთულია. ჩართე ბრაუზერის პარამეტრებში.')}</p>;
  return (
    <>
      <button type="button" className="btn grey" onClick={enable} disabled={state === 'wait'}><Icon name="bell" size={18} /> {t('ჩართე შეტყობინებები')}</button>
      {state === 'failed' && <p className="error" role="alert">{t('შეტყობინებების ჩართვა ვერ მოხერხდა')}</p>}
    </>
  );
}
