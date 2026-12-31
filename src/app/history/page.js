'use client';
import { useEffect, useState } from 'react';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import { useT } from '@/lib/i18n';
import { stamp } from '@/lib/client';

export default function HistoryPage() {
  const { t } = useT();
  const [list, setList] = useState([]);
  useEffect(() => { try { setList(JSON.parse(localStorage.getItem('dt_orders')) ?? []); } catch { /* ცარიელი */ } }, []);
  return (
    <main className="panel narrow">
      <header><Logo /><LangSwitch /></header>
      <h1>{t('ჩემი შეკვეთები')}</h1>
      <p className="meta">{t('სია ინახება მხოლოდ ამ ტელეფონში.')}</p>
      {list.length === 0 && <p>{t('ჯერ შეკვეთა არ გაქვს.')}</p>}
      {list.map((o) => (
        <div className="job" key={o.token}>
          <a className="link-card" href={`/order/${o.token}`}>
            <b>{o.from}{o.to && ` → ${o.to}`}</b>
            <p className="meta">{stamp(o.at)}</p>
          </a>
          <a className="btn grey" href={`/?repeat=${o.token}#order`}>↻ {t('გაიმეორე შეკვეთა')}</a>
        </div>
      ))}
      <a className="btn" href="/">{t('ახალი შეკვეთა')}</a>
    </main>
  );
}
