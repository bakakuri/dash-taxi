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
import Icon from '@/components/Icon';

const LINKS = [['/history', 'ჩემი შეკვეთები', 'list'], ['/rides', 'რეისები', 'route'], ['/prices', 'ფასები', 'tag'], ['/terms', 'წესები და კონფიდენციალურობა', 'file']];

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
      <button type="button" className="burger" onClick={() => setOpen(true)} aria-label={t('მენიუ')} aria-expanded={open}><Icon name="menu" /></button>
      {open && (
        <div className="appmenu" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <nav>
            <div className="row"><Logo /><button type="button" className="shut" onClick={() => setOpen(false)} aria-label={t('დახურვა')}><Icon name="close" size={18} /></button></div>
            <a href="/profile" className={me ? 'mecard' : ''}><Icon name="user" size={20} /><span>{me ? <>{me.name}<small>ID {me.uid}</small></> : t('რეგისტრაცია / შესვლა')}</span></a>
            {LINKS.map(([href, label, icon]) => <a key={href} href={href}><Icon name={icon} size={20} /><span>{t(label)}</span></a>)}
            {config?.dispatcher && <a href={`tel:${config.dispatcher}`}><Icon name="headset" size={20} /><span>{t('დარეკე დისპეტჩერს')}</span></a>}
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
        {config?.dispatcher && <a className="btn ghost call" href={`tel:${config.dispatcher}`}><Icon name="headset" size={18} />{t('დარეკე დისპეტჩერს')}</a>}
        <WebLinks />
        <InstallPrompt apk="/dashtaxi.apk" />
      </main>
    );
  }
  return <OrderSection><Menu /></OrderSection>;
}
