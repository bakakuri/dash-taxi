'use client';
// მგზავრობის გვერდების საერთო ნაწილები: ეტაპები, ადამიანის ბარათი, მარშრუტი, მრგვალი ღილაკები, ჩატის ეკრანი.
import { useEffect, useRef } from 'react';
import Icon from './Icon';
import './trip.css';

const STAGES = { searching: 1, assigned: 2, arrived: 3, ongoing: 4 };

export function Progress({ status }) {
  const at = STAGES[status];
  if (!at) return null;
  return <div className="tprog" aria-hidden="true">{[1, 2, 3, 4].map((n) => <i key={n} className={n < at ? 'done' : n === at ? 'now' : ''} />)}</div>;
}

export function PersonCard({ name, note, sub, plate, image, small }) {
  return (
    <div className={`tcard tperson${small ? ' small' : ''}`}>
      <span className="tavatar" aria-hidden="true">{name?.trim()[0]}</span>
      <div className="tgrow">
        <b>{name}{note && <em>{note}</em>}</b>
        {sub && <small>{sub}</small>}
        {plate && <span className="tplate">{plate}</span>}
      </div>
      {image && <img src={image} alt="" />}
    </div>
  );
}

export function RouteCard({ t, from, stops = [], to, children, extra }) {
  return (
    <div className="tcard">
      <ul className="troute">
        <li><small>{t('საიდან')}</small>{from}</li>
        {stops.map((s, i) => <li key={i} className="mid"><small>{t('გაჩერება')} {i + 1}</small>{s.label}</li>)}
        {to && <li className="end"><small>{t('სად')}</small>{to}</li>}
      </ul>
      {children && <div className="tfoot">{children}</div>}
      {extra}
    </div>
  );
}

// მრგვალი ღილაკი წარწერით (href-ით ბმულია).
export function Action({ icon, label, badge, tone = '', href, ...props }) {
  const Tag = href ? 'a' : 'button';
  return (
    <Tag className={`taction ${tone}`} {...(href ? { href } : { type: 'button' })} {...props}>
      <i><Icon name={icon} />{badge > 0 && <em>{badge}</em>}</i>
      <span>{label}</span>
    </Tag>
  );
}

// სრულეკრანიანი ჩატი; ტელეფონის „უკან“ ღილაკიც ხურავს.
export function ChatScreen({ title, sub, phone, back, call, onClose, children }) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!window.history.state?.dtChat) window.history.pushState({ dtChat: true }, '');
    const pop = () => close.current();
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  const shut = () => (window.history.state?.dtChat ? window.history.back() : close.current());
  return (
    <div className="tchat" role="dialog" aria-label={title}>
      <header>
        <button type="button" onClick={shut} aria-label={back}><Icon name="back" /></button>
        <div className="tgrow"><b>{title}</b>{sub && <small>{sub}</small>}</div>
        {phone && <a href={`tel:${phone}`} aria-label={call}><Icon name="phone" /></a>}
      </header>
      {children}
    </div>
  );
}
