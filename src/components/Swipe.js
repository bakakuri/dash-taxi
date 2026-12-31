'use client';
import { useRef, useState } from 'react';

// გასრიალებით დადასტურება, რომ საჭესთან შემთხვევით შეხებამ არაფერი შეცვალოს.
export default function Swipe({ label, onConfirm }) {
  const [x, setX] = useState(0);
  const track = useRef(null), start = useRef(null), pos = useRef(0);
  const move = (v) => { pos.current = v; setX(v); };
  const max = () => track.current.clientWidth - 64;
  const end = async () => {
    if (start.current === null) return;
    start.current = null;
    if (pos.current > max() * 0.75) { move(max()); await onConfirm(); }
    move(0);
  };
  return (
    <div className="swipe" ref={track}
      onPointerDown={(e) => { start.current = e.clientX - pos.current; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (start.current !== null) move(Math.min(Math.max(e.clientX - start.current, 0), max())); }}
      onPointerUp={end} onPointerCancel={() => { start.current = null; move(0); }}>
      <span>{label}</span>
      <button type="button" style={{ transform: `translateX(${x}px)` }} aria-label={label}
        // კლავიატურითა და ეკრანის მკითხველით დაჭერა (detail 0); თითის შეხება გასრიალებას ითხოვს.
        onClick={(e) => { if (e.detail === 0) onConfirm(); }}>»</button>
    </div>
  );
}
