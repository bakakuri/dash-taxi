'use client';
import Logo from '@/components/Logo';
import { useT } from '@/lib/i18n';

// ბრაუზერში მოულოდნელი შეცდომისას ცარიელი ეკრანის ნაცვლად.
export default function Error({ reset }) {
  const { t } = useT();
  return (
    <main className="center">
      <Logo />
      <h1>{t('რაღაც შეფერხდა')}</h1>
      <button className="btn box" onClick={() => reset()}>{t('თავიდან ცდა')}</button>
      <a className="link" href="/">{t('მთავარ გვერდზე')}</a>
    </main>
  );
}
