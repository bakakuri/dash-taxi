'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from './client';

// შესული მგზავრი. me: undefined — ჯერ არ ვიცით, null — არ არის შესული.
export function useMe(history = false) {
  const [data, setData] = useState({ me: undefined });
  const reload = useCallback(() => api(`/api/passenger${history ? '?history=1' : ''}`).then(setData).catch(() => {}), [history]);
  useEffect(() => { reload(); }, [reload]);
  return { ...data, reload };
}
