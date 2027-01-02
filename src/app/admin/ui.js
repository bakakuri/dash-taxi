'use client';
// ადმინ პანელის საერთო ნაწილები.
import { useCallback, useEffect, useRef, useState } from 'react';
import { gel } from '@/lib/client';

export const STATUS = { scheduled: 'წინასწარი', searching: 'ეძებს მძღოლს', assigned: 'გზაშია', arrived: 'ადგილზეა', ongoing: 'მგზავრობს',
  completed: 'დასრულდა', cancelled: 'გაუქმდა', expired: 'ვადა გაუვიდა', pending: 'ელოდება', approved: 'აქტიური', blocked: 'დაბლოკილი' };
export const CLASSES = { eco: 'ეკონომი', comfort: 'კომფორტი', business: 'ბიზნესი', van: 'მინივენი' };
export const KINDS = { taxi: 'ტაქსი', airport: 'აეროპორტი', intercity: 'ქალაქთაშორისი', delivery: 'მიწოდება', hourly: 'საათობრივი' };
export const LEDGER = { payment: 'გადახდა', commission: 'მოსაკრებელი', fee_in: 'გაუქმების საფასური', fee_out: 'სხვისი საფასური', invoice: 'ინვოისი', promo: 'პრომო ანაზღაურება' };
export const ACTIVE = ['searching', 'assigned', 'arrived', 'ongoing'];

export const tetri = (v) => Math.round(Number(v || 0) * 100);
export const formData = (e) => { e.preventDefault(); return Object.fromEntries(new FormData(e.target)); };

const PATHS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  orders: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  plus: 'M12 5v14M5 12h14',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  car: 'M3 17v-5l2.5-5h13l2.5 5v5H3zM6 17v2M18 17v2M7 13h.01M17 13h.01',
  users: 'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2M16 14h.01',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1.2-4.6A8 8 0 1 1 21 12z',
  route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4M8 17h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7',
  pin: 'M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  gift: 'M4 11v9h16v-9M2 7h20v4H2zM12 7v13M12 7C10 2 5 4 8 6.5c1 .5 2.5.5 4 .5zM12 7c2-5 7-3 4-.5-1 .5-2.5.5-4 .5z',
  chart: 'M4 20v-9M10 20V4M16 20v-6M2 20h20',
  file: 'M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4M9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  coins: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 6v12M15 9c-.6-.9-1.7-1.4-3-1.4-1.7 0-3 .9-3 2.1 0 3 6 1.6 6 4.6 0 1.2-1.3 2.1-3 2.1-1.3 0-2.4-.6-3-1.5',
  tag: 'M3 3h8l10 10-8 8L3 11zM7.5 7.5h.01',
  more: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  back: 'M15 18l-6-6 6-6',
  check: 'M5 12l5 5L20 7',
  x: 'M6 6l12 12M18 6 6 18',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  phone: 'M21 16.5v3a1.5 1.5 0 0 1-1.6 1.5A17 17 0 0 1 3 4.6 1.5 1.5 0 0 1 4.5 3h3L9 7.5 7 9a13 13 0 0 0 8 8l1.5-2z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 15v2',
  mute: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M3 3l18 18',
};
export const Ico = ({ name, size = 20 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

export const Tag = ({ status }) => <span className={`tag ${status}`}>{STATUS[status]}</span>;
export const Empty = ({ children = 'აქ ჯერ არაფერია.' }) => <p className="aempty">{children}</p>;
export const Loading = () => <p className="aempty">იტვირთება…</p>;

export const Trip = ({ from, to, stops = [] }) => (
  <span className="atrip">
    <span>{from}</span>
    {stops.map((s, i) => <span className="stop" key={i}>{s.label}</span>)}
    <span className="end">{to}</span>
  </span>
);

export const Kv = ({ k, children }) => <div className="akv"><span>{k}</span><span>{children}</span></div>;

export const Tiles = ({ items }) => (
  <div className="atiles">
    {items.filter(Boolean).map(([label, value, note, onClick]) => {
      const inside = <><span>{label}</span><b>{value}</b>{note && <small>{note}</small>}</>;
      return onClick ? <button className="atile" key={label} onClick={onClick}>{inside}</button> : <div className="atile" key={label}>{inside}</div>;
    })}
  </div>
);

export const Chips = ({ value, onChange, options, label }) => (
  <div className="achips" role="group" aria-label={label}>
    {options.map(([v, text, count]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{text}{count > 0 && <em>{count}</em>}</button>)}
  </div>
);

// დეტალების ფანჯარა: ტელეფონზე მთელ ეკრანზე, კომპიუტერზე მარჯვნივ.
export function Sheet({ title, onClose, children }) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const key = (e) => e.key === 'Escape' && close.current();
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = before; };
  }, []);
  return (
    <>
      <div className="ashade" onClick={onClose} />
      <section className="asheet" role="dialog" aria-modal="true" aria-label={title}>
        <header><button className="aicon" onClick={onClose} aria-label="უკან"><Ico name="back" /></button><h2>{title}</h2></header>
        <div>{children}</div>
      </section>
    </>
  );
}

// მისამართი # ნაწილშია (#orders/12), ამიტომ ტელეფონის „უკან“ ღილაკი ფანჯარას ხურავს.
export function useRoute() {
  const [hash, setHash] = useState('');
  useEffect(() => {
    const read = () => setHash(decodeURIComponent(location.hash.slice(1)));
    read();
    window.addEventListener('popstate', read);
    window.addEventListener('hashchange', read);
    return () => { window.removeEventListener('popstate', read); window.removeEventListener('hashchange', read); };
  }, []);
  const go = useCallback((to) => {
    history.pushState({ adm: true }, '', `#${to}`);
    setHash(to);
    if (!to.includes('/')) window.scrollTo(0, 0);
  }, []);
  // ფანჯრის ნაცვლად სხვა იხსნება: ისტორიაში ახალი ჩანაწერი არ ემატება.
  const swap = useCallback((to) => { history.replaceState(history.state, '', `#${to}`); setHash(to); }, []);
  const back = useCallback((fallback) => {
    if (history.state?.adm) return history.back();
    history.replaceState(null, '', `#${fallback}`);
    setHash(fallback);
  }, []);
  const [section = '', id] = hash.split('/');
  return { section, id, go, back, swap };
}

export const Money = ({ value, signed }) => <span className={value < 0 ? 'minus' : ''}>{signed && value > 0 ? '+' : ''}{gel(value)}</span>;

// CSV Excel-ისთვის; ფორმულის მსგავსი ტექსტი ნეიტრალდება.
export function download(name, head, rows) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replaceAll('"', '""')}"`; };
  const csv = [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  // Android აპში blob-ის ჩამოტვირთვა არ მუშაობს; ფაილს აპი ინახავს.
  if (window.DashAdmin) return window.DashAdmin.save(name, `\ufeff${csv}`);
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}
