import { q } from '@/lib/db';
import { route, rateLimit, clientIp } from '@/lib/http';
import { search } from '@/lib/geo';

export const GET = route(async ({ req, query }) => {
  rateLimit(`geo:${clientIp(req)}`, 600, 60_000);
  const text = (query.get('q') || '').trim().slice(0, 100);
  if (text.length < 2) return { places: [] };
  // ჯერ ჩვენი სია (სოფლები, ორიენტირები), მერე საერთო რუკა.
  const own = await q('SELECT name AS label,lat,lon FROM places WHERE strpos(lower(name), lower($1)) > 0 ORDER BY name LIMIT 4', [text]);
  return { places: [...own, ...(text.length < 3 ? [] : await search(text).catch(() => []))].slice(0, 8) };
});
