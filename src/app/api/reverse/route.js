import { q } from '@/lib/db';
import { route, rateLimit, clientIp } from '@/lib/http';
import { reverse, straightKm } from '@/lib/geo';
import { point } from '@/lib/validate';
import { addressAt } from '@/lib/addresses';

export const GET = route(async ({ req, query }) => {
  rateLimit(`geo:${clientIp(req)}`, 600, 60_000);
  const p = point({ lat: query.get('lat'), lon: query.get('lon') });
  const mark = (await q('SELECT name,lat,lon FROM places')).find((m) => straightKm(p, m) < 0.15);
  return { label: mark?.name || (await addressAt(p)) || (await reverse(p).catch(() => '')) || `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}` };
});
