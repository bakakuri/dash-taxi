'use client';
import { useEffect, useRef, useState } from 'react';
import { api, usePoll } from '@/lib/client';
import { useT } from '@/lib/i18n';

export default function Chat({ url, me, placeholder, send }) {
  const { data, reload } = usePoll(url);
  const { t } = useT();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const list = useRef(null);
  const messages = data?.messages ?? [];
  useEffect(() => { list.current?.scrollTo(0, list.current.scrollHeight); }, [messages.length]);
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setError('');
    try { await api(url, { body: text }); setText(''); reload(); } catch (err) { setError(err.message); }
  };
  return (
    <div className="chat">
      <ul ref={list} aria-live="polite">
        {messages.map((m) => <li key={m.id} className={m.sender === me ? 'mine' : ''}>{m.body}<small>{m.at}</small></li>)}
      </ul>
      {error && <p className="error" role="alert">{me === 'passenger' ? t(error) : error}</p>}
      <form onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder={placeholder} aria-label={placeholder} />
        <button className="btn" aria-label={send}>➤</button>
      </form>
    </div>
  );
}
