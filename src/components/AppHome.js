'use client';
// მგზავრის მთავარი ეკრანი (საიტიც და აპიც): რუკა, შეკვეთის პანელი და პატარა მენიუ.
import { useEffect, useState } from 'react';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import OrderSection from '@/components/OrderCard';
import AccountForm from '@/components/AccountForm';
import InstallPrompt from '@/components/InstallPrompt';
import { usePoll } from '@/lib/client';
import { useT } from '@/lib/i18n';
import { useMe } from '@/lib/me';

const LINKS = [['/history', 'ჩემი შეკვეთები'], ['/rides', 'რეისები'], ['/prices', 'ფასები'], ['/terms', 'წესები და კონფიდენციალურობა']];

// ბმულები, რომლებიც მხოლოდ საიტზეა საჭირო (აპში არ ჩანს).
function WebLinks() {
  const { t } = useT();
  const [web, setWeb] = useState(false);
  useEffect(() => setWeb(!window.DashClient), []);
  if (!web) return null;
  return (
    <p className="weblinks">
      <a href="/about">{t('ჩვენ შესახებ')}</a>
      <a href="/driver">{t('მძღოლის შესვლა')}</a>
      <a href="/dashtaxi.apk" download>{t('Android აპი')}</a>
      <a href="/admin">{t('ადმინისტრატორი')}</a>
    </p>
  );
}

function Menu() {
  const { t } = useT();
  const { data: config } = usePoll('/api/config', 600_000);
  const [open, setOpen] = useState(false);
  const { me, reload } = useMe();
  // რეგისტრაცია შეკვეთისას ხდება, ამიტომ მენიუს გახსნისას თავიდან ვკითხულობთ.
  useEffect(() => { if (open) reload(); }, [open, reload]);
  return (
    <>
      <button type="button" className="burger" onClick={() => setOpen(true)} aria-label={t('მენიუ')} aria-expanded={open}>☰</button>
      {open && (
        <div className="appmenu" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <nav>
            <div className="row"><Logo /><button type="button" className="shut" onClick={() => setOpen(false)} aria-label={t('დახურვა')}>✕</button></div>
            <a href="/profile" className={me ? 'mecard' : ''}>{me ? <>{me.name}<small>ID {me.uid}</small></> : t('რეგისტრაცია / შესვლა')}</a>
            {LINKS.map(([href, label]) => <a key={href} href={href}>{t(label)}</a>)}
            {config?.dispatcher && <a href={`tel:${config.dispatcher}`}>✆ {t('დარეკე დისპეტჩერს')}</a>}
            <LangSwitch />
            <p className="meta">{t('გადახდა ნაღდი ანგარიშსწორებით, მძღოლთან.')}</p>
            <WebLinks />
          </nav>
        </div>
      )}
    </>
  );
}

// რეგისტრაციის გარეშე შეკვეთა არ კეთდება.
export default function AppHome() {
  const { t } = useT();
  const { me, reload } = useMe();
  const { data: config } = usePoll('/api/config', 600_000);
  // კავშირის გარეშე ვერ ვიგებთ, ვინ არის: თავიდან ვცდილობთ.
  useEffect(() => {
    if (me !== undefined) return;
    const retry = setInterval(reload, 4000);
    return () => clearInterval(retry);
  }, [me, reload]);
  if (me === undefined) return <main className="center"><Logo /><p className="meta">{t('იტვირთება…')}</p></main>;
  if (me === null) {
    return (
      <main className="center gate">
        <LangSwitch />
        <Logo />
        <h1>{t('რეგისტრაცია')}</h1>
        <AccountForm onDone={reload} />
        {config?.dispatcher && <a className="link" href={`tel:${config.dispatcher}`}>✆ {t('დარეკე დისპეტჩერს')}</a>}
        <WebLinks />
        <InstallPrompt apk="/dashtaxi.apk" />
      </main>
    );
  }
  return <OrderSection><Menu /></OrderSection>;
}
