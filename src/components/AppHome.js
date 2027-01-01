'use client';
// მგზავრის Android აპის მთავარი ეკრანი: რუკა, შეკვეთის პანელი და პატარა მენიუ.
import { useEffect, useState } from 'react';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import OrderSection from '@/components/OrderCard';
import { usePoll } from '@/lib/client';
import { useT } from '@/lib/i18n';
import { useMe } from '@/lib/me';

const LINKS = [['/history', 'ჩემი შეკვეთები'], ['/rides', 'რეისები'], ['/prices', 'ფასები'], ['/terms', 'წესები და კონფიდენციალურობა']];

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
          </nav>
        </div>
      )}
    </>
  );
}

export default function AppHome() {
  return <OrderSection app><Menu /></OrderSection>;
}
