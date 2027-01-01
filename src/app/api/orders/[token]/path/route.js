import { q } from '@/lib/db';
import { route, fail } from '@/lib/http';
import { tripPath } from '@/lib/trip';

// რუკაზე დასახატი მარშრუტი. მუშაობს შეკვეთისა და გაზიარების ბმულით (გაზიარებული — დასრულებიდან 2 საათს).
export const GET = route(async ({ params }) => {
  const [o] = await q(`SELECT kind, from_lat, from_lon, to_lat, to_lon, stops FROM orders
    WHERE token=$1 OR (share_token=$1 AND (finished_at IS NULL OR finished_at > now() - interval '2 hours'))`, [params.token]);
  if (!o) fail(404, 'შეკვეთა ვერ მოიძებნა');
  return { path: await tripPath(o) };
});
