import { q } from '@/lib/db';
import { route } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const GET = route(async () => ({
  places: await q('SELECT id,kind,name,lat,lon,prices FROM places ORDER BY kind, name LIMIT 500'),
}));
