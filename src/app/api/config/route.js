import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const GET = route(async () => {
  const s = await getSettings();
  return {
    tiles: process.env.TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    vectorTiles: process.env.VECTOR_TILES_URL || 'https://tiles.openfreemap.org/planet',
    tariffs: await q('SELECT id,name,hourly FROM tariffs WHERE active ORDER BY sort'),
    dispatcher: s.dispatcher_phone,
    company: { name: s.company_name, id: s.company_id, address: s.company_address, email: s.company_email },
  };
});
