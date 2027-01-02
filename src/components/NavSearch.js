'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import Icon from './Icon';

const recent = () => { try { return JSON.parse(localStorage.getItem('dtPlaces')) ?? []; } catch { return []; } };

// მისამართის ძებნა თავისუფალი ნავიგაციისთვის.
export default function NavSearch({ me, onPick, onClose }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState(null);
  useEffect(() => {
    setFound(null);
    if (text.trim().length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      api(`/api/geocode?q=${encodeURIComponent(text)}${me ? `&lat=${me.lat}&lon=${me.lon}` : ''}`)
        .then((r) => { if (live) setFound(r.places); }).catch(() => { if (live) setFound([]); });
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [text]);
  const pick = (p) => {
    localStorage.setItem('dtPlaces', JSON.stringify([p, ...recent().filter((r) => r.label !== p.label)].slice(0, 6)));
    onPick(p);
  };
  const list = found ?? (text.trim() ? [] : recent());
  return (
    <div className="search-screen">
      <div className="search-bar">
        <button className="round" onClick={onClose} aria-label="დახურვა"><Icon name="close" size={20} /></button>
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="სად მივდივართ?" aria-label="მისამართი" />
      </div>
      <ul className="trips">{list.map((p) => (
        <li key={`${p.label}${p.lat}`}><button onClick={() => pick(p)}><b>{p.label}</b></button></li>
      ))}</ul>
      {found && found.length === 0 && <p className="meta">ვერ მოიძებნა. სცადე ქუჩა და ნომერი, ან სოფლის სახელი.</p>}
    </div>
  );
}
