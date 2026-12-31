'use client';
import { LANGS, setLang, useT } from '@/lib/i18n';

export default function LangSwitch() {
  const { lang } = useT();
  return (
    <select className="lang" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language">
      {LANGS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </select>
  );
}
