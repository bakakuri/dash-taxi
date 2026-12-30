import { route, rateLimit, clientIp } from '@/lib/http';
import { reverse } from '@/lib/geo';
import { point } from '@/lib/validate';

export const GET = route(async ({ req, query }) => {
  rateLimit(`geo:${clientIp(req)}`, 60, 60_000);
  const p = point({ lat: query.get('lat'), lon: query.get('lon') });
  return { label: (await reverse(p).catch(() => '')) || `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}` };
});
