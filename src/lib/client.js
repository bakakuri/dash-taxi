'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

export async function api(url, body) {
  const res = await fetch(url, body === undefined ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'ვერ მოხერხდა, სცადე თავიდან'), { status: res.status, data });
  return data;
}
export const gel = (tetri) => `${(tetri / 100).toFixed(2)} ₾`;

// პერიოდული განახლება; შემდეგი მოთხოვნა მხოლოდ წინას დასრულების მერე.
export function usePoll(url, ms = 3000) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const alive = useRef(true);
  const reload = useCallback(async () => {
    try { const d = await api(url); if (alive.current) { setData(d); setError(null); } }
    catch (e) { if (alive.current) { setError(e); if (e.status === 401) setData(null); } }
  }, [url]);
  useEffect(() => {
    alive.current = true;
    let timer;
    const tick = async () => { await reload(); if (alive.current) timer = setTimeout(tick, ms); };
    tick();
    return () => { alive.current = false; clearTimeout(timer); };
  }, [reload, ms]);
  return { data, error, reload };
}
