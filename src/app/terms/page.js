'use client';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import { usePoll } from '@/lib/client';
import { useT } from '@/lib/i18n';
import { TERMS } from './text';

export default function TermsPage() {
  const { data } = usePoll('/api/config', 600_000);
  const { lang } = useT();
  const x = TERMS[lang] ?? TERMS.ka;
  const c = data?.company;
  return (
    <main className="panel narrow legal">
      <header><Logo /><LangSwitch /></header>
      <h1>{x.title}</h1>
      <p>{c?.name || 'Dash Taxi'} {x.intro}</p>
      <ul>{x.rules.map((r) => <li key={r}>{r}</li>)}</ul>
      <h2>{x.waitTitle}</h2>
      <p>{x.wait}</p>
      <h2>{x.privacyTitle}</h2>
      {x.privacy.map(([head, body]) => <p key={head}><b>{head}:</b> {body}</p>)}
      <h2>{x.contact}</h2>
      <p>{[c?.name, c?.id && `ს/ნ ${c.id}`, c?.address, c?.email, data?.dispatcher].filter(Boolean).join(' · ') || '—'}</p>
      {x.note && <p className="meta">{x.note}</p>}
    </main>
  );
}
