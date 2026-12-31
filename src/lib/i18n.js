'use client';
import { useCallback, useSyncExternalStore } from 'react';
import { DICT } from './dict.js';

export const LANGS = [['ka', 'ქარ'], ['ru', 'Рус'], ['hy', 'Հայ'], ['az', 'Az'], ['en', 'En']];
const INDEX = { ru: 0, hy: 1, az: 2, en: 3 };
let memory = 'ka';
const read = () => { try { return localStorage.getItem('dt_lang') || memory; } catch { return memory; } };
const subscribe = (cb) => { window.addEventListener('dt-lang', cb); return () => window.removeEventListener('dt-lang', cb); };

export function setLang(lang) {
  memory = lang;
  try { localStorage.setItem('dt_lang', lang); } catch { /* მეხსიერება საკმარისია */ }
  document.documentElement.lang = lang;
  window.dispatchEvent(new Event('dt-lang'));
}
export function useT() {
  const lang = useSyncExternalStore(subscribe, read, () => 'ka');
  const t = useCallback((s) => DICT[s]?.[INDEX[lang]] ?? s, [lang]);
  return { t, lang };
}
