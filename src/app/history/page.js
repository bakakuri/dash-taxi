'use client';
import { useEffect, useState } from 'react';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import { useT } from '@/lib/i18n';
import { stamp } from '@/lib/client';
import { useMe } from '@/lib/me';

export default function HistoryPage() {
  const { t } = useT();
  const [local, setLocal] = useState([]);
  useEffect(() => { try { setLocal(JSON.parse(localStorage.getItem('dt_orders')) ?? []); } catch { /* ცარიელი */ } }, []);
  // ანგარიშის შეკვეთები სერვერიდან + ამ ტელეფონის ძველები.
  const { me, orders } = useMe(true);
  const list = [...new Map([...local, ...(orders ?? [])].map((o) => [o.token, o])).values()]
    .sort((a, b) => new Date(b.at) - new Date(a.at));
  return (
    <main className="panel narrow">
      <header><Logo /><LangSwitch /></header>
      <h1>{t('ჩემი შეკვეთები')}</h1>
      {me ? <p className="meta"><a href="/profile">{me.name} · ID {me.uid}</a></p>
        : me === null && <p className="meta">{t('სია ინახება მხოლოდ ამ ტელეფონში.')} <a href="/profile">{t('რეგისტრაცია / შესვლა')}</a></p>}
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
