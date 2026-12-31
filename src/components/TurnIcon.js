import { ANGLE } from '@/lib/nav';

// მანევრის ნიშანი: ღერო ქვემოდან და ისარი საჭირო კუთხით.
export default function TurnIcon({ step, size = 56 }) {
  const { type, modifier, stop } = step;
  let path;
  const head = (x, y, deg) => <path transform={`translate(${x} ${y}) rotate(${deg})`} d="M0 -9L9 5H-9Z" fill="currentColor" stroke="none" />;
  if (type === 'arrive') path = <><path d="M24 44C24 44 10 29 10 19a14 14 0 0 1 28 0c0 10-14 25-14 25Z" /><circle cx="24" cy="19" r="5" fill="currentColor" />{stop && <path d="M34 40h10" />}</>;
  else if (type === 'roundabout' || type === 'rotary') {
    const a = ((ANGLE[modifier] ?? 0) * Math.PI) / 180, x = 24 + 17 * Math.sin(a), y = 22 - 17 * Math.cos(a);
    path = <><circle cx="24" cy="22" r="8" /><path d={`M24 46V30M${24 + 8 * Math.sin(a)} ${22 - 8 * Math.cos(a)}L${x} ${y}`} />{head(x, y, ANGLE[modifier] ?? 0)}</>;
  } else if (modifier === 'uturn') path = <><path d="M34 44V18a10 10 0 0 0-20 0v10" />{head(14, 30, 180)}</>;
  else {
    const deg = ANGLE[modifier] ?? 0, a = (deg * Math.PI) / 180;
    const x = 24 + 16 * Math.sin(a), y = 26 - 16 * Math.cos(a);
    path = <><path d={`M24 46V26L${x} ${y}`} />{head(x, y, deg)}{type === 'fork' && <path d={`M24 26L${48 - x} ${y}`} opacity=".35" />}</>;
  }
  return (
    <svg className="turn-icon" width={size} height={size} viewBox="0 0 48 52" fill="none" stroke="currentColor" strokeWidth="5.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{path}</svg>
  );
}
