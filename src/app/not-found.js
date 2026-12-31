'use client';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import { useT } from '@/lib/i18n';

export default function NotFound() {
  const { t } = useT();
  return (
    <main className="center">
      <Logo />
      <h1>{t('გვერდი ვერ მოიძებნა')}</h1>
      <a className="btn box" href="/">{t('მთავარ გვერდზე')}</a>
      <LangSwitch />
    </main>
  );
}
