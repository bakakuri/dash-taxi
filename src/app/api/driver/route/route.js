import { route, rateLimit, fail } from '@/lib/http';
import { requireDriver, canWork } from '@/lib/auth';
import { navigate } from '@/lib/geo';
import { analyze } from '@/lib/traffic';
import { point } from '@/lib/validate';

// ?p=lat,lon;lat,lon;...  პირველი მძღოლის მდებარეობაა.
export const GET = route(async ({ req, query }) => {
  const d = await requireDriver(req);
  if (!(await canWork(d))) fail(403, 'ანგარიში ჯერ არ არის დადასტურებული');
  rateLimit(`route:${d.id}`, 40, 60_000);
  const points = String(query.get('p') || '').split(';').map((s) => { const [lat, lon] = s.split(','); return point({ lat, lon }, 'მარშრუტი'); });
  if (points.length < 2 || points.length > 5) fail(400, 'არასწორი მარშრუტი');
  const options = await Promise.all((await navigate(points)).map(async (r) => ({ ...r, ...(await analyze(r, d.id)) })));
  // შემოვლით მივდივართ მხოლოდ მაშინ, როცა საცობის გამო ის წუთზე მეტით სწრაფია.
  const time = (r) => r.durationS + r.delayS;
  let best = options[0];
  if (best.delayS > 60) for (const r of options.slice(1)) if (time(r) < time(best) - 60) best = r;
  return { ...best, durationS: time(best) };
});
