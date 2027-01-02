import { q } from '@/lib/db';
import { route } from '@/lib/http';
import { getSettings } from '@/lib/settings';
import { tileArchive } from '@/lib/tiles';
import { staffed } from '@/lib/staffed';

export const dynamic = 'force-dynamic';
export const GET = route(async () => {
  const s = await getSettings();
  // საკუთარი ფილები აგების შემდეგ; მანამდე გარე სერვისი, რომ რუკა ცარიელი არ იყოს.
  const own = await tileArchive().catch(() => null);
  return {
    tiles: process.env.TILE_URL || (own ? null : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'),
    vectorTiles: process.env.VECTOR_TILES_URL || (own ? '/api/tiles' : 'https://tiles.openfreemap.org/planet'),
    tariffs: await staffed(await q('SELECT id,name,hourly,base,min_price FROM tariffs WHERE active ORDER BY sort')),
    dispatcher: s.dispatcher_phone,
    company: { name: s.company_name, id: s.company_id, address: s.company_address, email: s.company_email },
  };
});
