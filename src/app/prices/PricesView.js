'use client';
import { useState } from 'react';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import { gel } from '@/lib/client';
import { useT } from '@/lib/i18n';

const GROUPS = [['village', 'სოფლები'], ['city', 'ქალაქები'], ['airport', 'აეროპორტები']];
const ROWS = [['base', 'ჩაჯდომა'], ['per_km', '1 კმ'], ['per_min', '1 წთ'], ['min_price', 'მინიმალური ფასი'], ['hourly', 'საათობრივი, 1 საათი']];

export default function PricesView({ tariffs, places, extra }) {
  const { t } = useT();
  const [find, setFind] = useState('');
  const word = find.trim().toLowerCase();
  const found = places.filter((p) => p.name.toLowerCase().includes(word));
  const lari = (v) => (v / 100).toFixed(2);
  const rows = ROWS.map(([k, label]) => [k, t(label), (x) => lari(x[k])]);
  // დამატებითი სტრიქონები მხოლოდ მაშინ ჩანს, როცა რომელიმე ტარიფში ჩაწერილია.
  if (tariffs.some((x) => x.free_m)) rows.push(['free_m', t('ჩაჯდომაში შედის, კმ'), (x) => String(x.free_m / 1000)]);
  if (tariffs.some((x) => x.far_from_m && x.far_per_km)) {
    rows.push(['far_from_m', t('შორი მანძილი იწყება, კმ'), (x) => (x.far_per_km && x.far_from_m ? String(x.far_from_m / 1000) : '—')]);
    rows.push(['far_per_km', t('შორ მანძილზე 1 კმ'), (x) => (x.far_per_km && x.far_from_m ? lari(x.far_per_km) : '—')]);
  }
  if (tariffs.some((x) => x.night_fee)) rows.push(['night_fee', t('ღამის ნამატი'), (x) => lari(x.night_fee)]);
  if (tariffs.some((x) => x.stop_fee)) rows.push(['stop_fee', t('ერთი გაჩერება'), (x) => lari(x.stop_fee)]);
  const night = Number(extra.night_percent) || tariffs.some((x) => x.night_fee);
  const notes = [
    night && `${t('ღამის ნამატი')}: ${extra.night_from}–${extra.night_to}${Number(extra.night_percent) ? ` · +${extra.night_percent}%` : ''}`,
    Number(extra.fee_airport) && `${t('აეროპორტის საფასური')}: ${gel(Number(extra.fee_airport))}`,
    Number(extra.fee_delivery) && `${t('მიწოდების საფასური')}: ${gel(Number(extra.fee_delivery))}`,
    Number(extra.wait_per_min) && `${t('უფასო ლოდინი')} ${extra.wait_free_min} ${t('წთ')}, ${t('შემდეგ')} ${gel(Number(extra.wait_per_min))}/${t('წთ')}`,
    Number(extra.cancel_fee) && `${t('გაუქმების საფასური')}: ${gel(Number(extra.cancel_fee))}`,
  ].filter(Boolean);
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
      <div className="farecards">
        {tariffs.map((x) => (
          <article className="farecard" key={x.id}>
            <img src={`/img/${x.id}.webp`} alt="" />
            <h3>{t(x.name)}</h3>
            <dl>{rows.map(([k, label, cell]) => <div key={k}><dt>{label}</dt><dd>{cell(x)}</dd></div>)}</dl>
          </article>
        ))}
      </div>
      {notes.map((n) => <p className="meta" key={n}>{n}</p>)}
      <a className="btn" href="/#order">{t('ტაქსის გამოძახება')}</a>
    </main>
  );
}
