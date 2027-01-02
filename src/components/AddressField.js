'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client';
import Icon from './Icon';

export default function AddressField({ id, label, dot, value, onChoose, onFocus, onRemove, onPicked, onType, action, autoFocus, t }) {
  const [text, setText] = useState('');
  const [places, setPlaces] = useState([]);
  const [open, setOpen] = useState(false);
  const timer = useRef();
  const seq = useRef(0);
  const typing = useRef(false);
  // აკრეფისას არჩეული მისამართი უქმდება, აკრეფილი ტექსტი კი რჩება.
  useEffect(() => {
    if (typing.current && !value) return;
    typing.current = false;
    setText(value?.label || '');
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const type = (v) => {
    onType?.();
    setText(v);
    setOpen(true);
    if (value) { typing.current = true; onChoose(null); }
    clearTimeout(timer.current);
    const n = ++seq.current;
    timer.current = setTimeout(async () => {
      if (v.trim().length < 2) return setPlaces([]);
      const r = await api(`/api/geocode?q=${encodeURIComponent(v)}`).catch(() => ({ places: [] }));
      if (n === seq.current) setPlaces(r.places);
    }, 350);
  };

  return (
    <div className="field" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <label htmlFor={id}>
        <span className={`dot ${dot}`} aria-hidden="true" />
        <span className="fieldbody">
          <small>{label}</small>
          <input id={id} value={text} autoComplete="off" placeholder={t('მისამართი ან დააჭირე რუკას')}
            autoFocus={autoFocus} onChange={(e) => type(e.target.value)} onFocus={(e) => { e.target.select(); onFocus?.(); }} />
        </span>
        {action}
        {onRemove && <button type="button" className="remove" onClick={onRemove} aria-label={t('წაშლა')}><Icon name="close" size={18} /></button>}
      </label>
      {open && places.length > 0 && (
        <ul className="suggest">
          {places.map((p, i) => (
            <li key={i}><button type="button" onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onChoose(p); setText(p.label); setOpen(false); setPlaces([]); onPicked?.(); }}>{p.label}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
