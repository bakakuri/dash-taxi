'use client';
import { useState } from 'react';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import { gel } from '@/lib/client';
import { useT } from '@/lib/i18n';

const GROUPS = [['village', 'სოფლები'], ['city', 'ქალაქები'], ['airport', 'აეროპორტები']];
const ROWS = [['base', 'ჩაჯდომა'], ['per_km', '1 კმ'], ['per_min', '1 წთ'], ['min_price', 'მინიმალური ფასი'], ['hourly', 'საათობრივი, 1 საათი']];

export default function PricesView({ tariffs, places }) {
  const { t } = useT();
  const [find, setFind] = useState('');
  const word = find.trim().toLowerCase();
  const found = places.filter((p) => p.name.toLowerCase().includes(word));
  return (
    <main className="panel narrow">
      <header><Logo /><LangSwitch /></header>
      <h1>{t('ფასები')}</h1>
      {places.length > 0 && <p className="meta">{t('ფიქსირებული ფასი მოქმედებს ცენტრიდან ამ ადგილამდე და უკან.')}</p>}
      {places.length > 8 && <input className="search" type="search" value={find} onChange={(e) => setFind(e.target.value)}
        placeholder={t('ძებნა: ადგილი')} aria-label={t('ძებნა: ადგილი')} />}
      {GROUPS.map(([kind, title]) => {
        const list = found.filter((p) => p.kind === kind);
        if (!list.length) return null;
        return (
          <section key={kind}>
            <h2>{t(title)}</h2>
            <ul className="trips">{list.map((p) => (
              <li key={p.id}>
                <div><b>{p.name}</b>
                  <small>{tariffs.filter((x) => p.prices[x.id]).map((x) => `${t(x.name)} ${gel(p.prices[x.id])}`).join(' · ')}</small></div>
              </li>
            ))}</ul>
          </section>
        );
      })}
      <h2>{t('ტარიფები')}, ₾</h2>
      <p className="meta">{t('სხვა მისამართებზე ფასი ითვლება მანძილითა და დროით. ზუსტი ფასი ჩანს შეკვეთამდე.')}</p>
      <div className="scroll"><table className="fares">
        <thead><tr><th />{tariffs.map((x) => <th key={x.id}>{t(x.name)}</th>)}</tr></thead>
        <tbody>{ROWS.map(([k, label]) => (
          <tr key={k}><th scope="row">{t(label)}</th>{tariffs.map((x) => <td key={x.id}>{(x[k] / 100).toFixed(2)}</td>)}</tr>
        ))}</tbody>
      </table></div>
      <a className="btn" href="/#order">{t('ტაქსის გამოძახება')}</a>
    </main>
  );
}
