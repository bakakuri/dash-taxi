'use client';
import { useState } from 'react';
import './statchart.css';

// სუფთა ნაბიჯი ღერძისთვის: 1, 2, 5, 10, 20…
const niceStep = (max) => {
  const raw = Math.max(1, max) / 4, p = 10 ** Math.floor(Math.log10(raw));
  return Math.max(1, Math.ceil([1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw)));
};

// დაწყობილი სვეტები: შეკვეთები, რომელთაგან ნაწილი უპასუხო დარჩა.
export default function StatChart({ title, rows, every = 1 }) {
  const [tip, setTip] = useState(null);
  const max = Math.max(0, ...rows.map((r) => r.orders));
  const step = niceStep(max), top = step * Math.max(1, Math.ceil(max / step));
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const peak = max > 0 ? rows.findIndex((r) => r.orders === max) : -1;
  const pct = (v) => `${(v / top) * 100}%`;
  const shown = tip == null ? null : rows[tip];
  return (
    <figure className="viz">
      <figcaption>{title}</figcaption>
      <ul className="vlegend"><li><i className="s1" />ნაპასუხები</li><li><i className="s2" />უპასუხო</li></ul>
      <div className="vplot">
        <div className="vaxis" aria-hidden="true">{ticks.map((v) => <span key={v} style={{ bottom: pct(v) }}>{v}</span>)}</div>
        <div className="varea">
          {ticks.map((v) => <hr key={v} style={{ bottom: pct(v) }} />)}
          <div className="vcols" onPointerLeave={() => setTip(null)}>
            {rows.map((r, i) => (
              <div className="vcol" key={r.label} tabIndex={0} aria-label={`${r.full}: ${r.orders} შეკვეთა, ${r.unanswered} უპასუხო`}
                onPointerEnter={() => setTip(i)} onPointerDown={() => setTip(i)} onFocus={() => setTip(i)} onBlur={() => setTip(null)}>
                {i === peak && <b style={{ bottom: pct(r.orders) }}>{r.orders}</b>}
                <div className="vstack" style={{ height: pct(r.orders) }}>
                  {r.unanswered > 0 && <i className="s2" style={{ flexGrow: r.unanswered }} />}
                  {r.orders > r.unanswered && <i className="s1" style={{ flexGrow: r.orders - r.unanswered }} />}
                </div>
              </div>
            ))}
          </div>
          {shown && (
            <div className="vtip" style={{ left: `clamp(70px, ${((tip + 0.5) / rows.length) * 100}%, calc(100% - 70px))` }}>
              <b>{shown.orders} შეკვეთა</b>
              <span><i className="s2" />{shown.unanswered} უპასუხო</span>
              <span>{shown.full}</span>
            </div>
          )}
        </div>
      </div>
      <div className="vx" aria-hidden="true">{rows.map((r, i) => <span key={r.label}>{i % every === 0 ? r.label : ''}</span>)}</div>
      <details><summary>ცხრილი</summary>
        <table><thead><tr><th>{title}</th><th>სულ</th><th>უპასუხო</th></tr></thead>
          <tbody>{rows.filter((r) => r.orders).map((r) => <tr key={r.label}><td>{r.full}</td><td>{r.orders}</td><td>{r.unanswered}</td></tr>)}</tbody></table>
      </details>
    </figure>
  );
}
