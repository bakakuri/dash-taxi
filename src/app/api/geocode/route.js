import { q } from '@/lib/db';
import { route, rateLimit, clientIp } from '@/lib/http';
import { search } from '@/lib/geo';
import { findAddresses } from '@/lib/addresses';
import { getSettings } from '@/lib/settings';

export const GET = route(async ({ req, query }) => {
  rateLimit(`geo:${clientIp(req)}`, 600, 60_000);
  const text = (query.get('q') || '').trim().slice(0, 100);
  if (text.length < 2) return { places: [] };
  const s = await getSettings();
  const at = { lat: Number(query.get('lat')) || Number(s.center_lat), lon: Number(query.get('lon')) || Number(s.center_lon) };
  // რიგი: ადმინის ადგილები, საკუთარი მისამართების ბაზა, ბოლოს (თუ ცოტა მოიძებნა) გარე სერვისი.
  const own = await q('SELECT name AS label,lat,lon FROM places WHERE strpos(lower(name), lower($1)) > 0 ORDER BY name LIMIT 4', [text]);
  const found = [...own, ...(await findAddresses(text, at))];
  if (found.length < 3 && text.length >= 3) found.push(...(await search(text).catch(() => [])));
  const seen = new Set();
  return { places: found.filter((p) => !seen.has(p.label) && seen.add(p.label)).slice(0, 8) };
});
