import { route, rateLimit, fail } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { navigate } from '@/lib/geo';
import { point } from '@/lib/validate';

// ?p=lat,lon;lat,lon;...  პირველი მძღოლის მდებარეობაა.
export const GET = route(async ({ req, query }) => {
  const d = await requireDriver(req);
  rateLimit(`route:${d.id}`, 40, 60_000);
  const points = String(query.get('p') || '').split(';').map((s) => { const [lat, lon] = s.split(','); return point({ lat, lon }, 'მარშრუტი'); });
  if (points.length < 2 || points.length > 5) fail(400, 'არასწორი მარშრუტი');
  return navigate(points);
});
