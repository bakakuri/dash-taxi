import { q } from '@/lib/db';
import { route } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const GET = route(async () => ({
  tiles: process.env.TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  tariffs: await q('SELECT id,name FROM tariffs WHERE active ORDER BY sort'),
}));
