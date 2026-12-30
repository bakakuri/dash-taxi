import { route, rateLimit, clientIp } from '@/lib/http';
import { search } from '@/lib/geo';

export const GET = route(async ({ req, query }) => {
  rateLimit(`geo:${clientIp(req)}`, 60, 60_000);
  const text = (query.get('q') || '').trim().slice(0, 100);
  if (text.length < 3) return { places: [] };
  return { places: await search(text).catch(() => []) };
});
