'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

export async function api(url, body) {
  const res = await fetch(url, body === undefined ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .catch(() => { throw new Error('ინტერნეტ კავშირი არ არის'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'ვერ მოხერხდა, სცადე თავიდან'), { status: res.status, data });
  return data;
}
// ფასი და ₾ სხვადასხვა ხაზზე არ უნდა გადავიდეს (შეუწყვეტელი ჰარი).
export const gel = (tetri) => `${(tetri / 100).toFixed(2)}\u00a0₾`;

// პერიოდული განახლება; შემდეგი მოთხოვნა მხოლოდ წინას დასრულების მერე.
export function usePoll(url, ms = 3000) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const alive = useRef(true);
  const asked = useRef(0), shown = useRef(0);
  const reload = useCallback(async () => {
    if (!url) return; // null = ახლა არაფერს ვითხოვთ
    const n = ++asked.current;
    // გვიან მოსული ძველი პასუხი ახალს არ უნდა გადაეწეროს.
    const fresh = () => alive.current && n > shown.current && (shown.current = n);
    try { const d = await api(url); if (fresh()) { setData(d); setError(null); } }
    catch (e) { if (fresh()) { setError(e); if (e.status === 401) setData(null); } }
  }, [url]);
  useEffect(() => {
    alive.current = true;
    shown.current = asked.current; // მისამართის შეცვლის შემდეგ ძველის პასუხები იგნორირდება
    let timer;
    const tick = async () => { await reload(); if (alive.current) timer = setTimeout(tick, ms); };
    tick();
    return () => { alive.current = false; clearTimeout(timer); };
  }, [reload, ms]);
  return { data, error, reload };
}

// Chrome-ს ქართული ლოკალის მონაცემები არ აქვს (toLocaleString ამერიკულ ფორმატზე გადადის),
// ამიტომ თარიღს თავად ვაწყობთ. საქართველო მუდმივად UTC+4-ია.
export function stamp(iso) {
  const d = new Date(new Date(iso).getTime() + 4 * 3600_000);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(d.getUTCDate())}.${two(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}
