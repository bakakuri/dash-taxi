import { q } from '@/lib/db';
import { route, rateLimit, clientIp } from '@/lib/http';
import { straightKm } from '@/lib/geo';
import { point } from '@/lib/validate';

// თავისუფალი მანქანები რუკისთვის: ვინაობის გარეშე და დაახლ. 100 მ სიზუსტით.
export const GET = route(async ({ req, query }) => {
  rateLimit(`near:${clientIp(req)}`, 1200, 60_000);
  const at = point({ lat: query.get('lat'), lon: query.get('lon') });
  const drivers = await q(`SELECT lat,lon FROM drivers d WHERE online AND status='approved' AND lat IS NOT NULL
    AND seen_at > now() - interval '2 minutes' AND NOT EXISTS
    (SELECT 1 FROM orders o WHERE o.driver_id=d.id AND o.status IN ('assigned','arrived','ongoing'))`);
  const cars = drivers.map((d) => ({ lat: Math.round(d.lat * 1000) / 1000, lon: Math.round(d.lon * 1000) / 1000, km: straightKm(at, d) }))
    .filter((c) => c.km < 30).sort((a, b) => a.km - b.km).slice(0, 10);
  const eta = cars.length ? Math.max(1, Math.round((cars[0].km * 1.35 / 30) * 60)) : null;
  return { cars: cars.map(({ lat, lon }) => ({ lat, lon })), eta };
});
