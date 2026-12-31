import { route, fail } from '@/lib/http';
import { tileArchive } from '@/lib/tiles';

export const dynamic = 'force-dynamic';
// TileJSON: რუკას აქედან იგებს, საიდან აიღოს ფილები.
export const GET = route(async ({ req }) => {
  const own = await tileArchive();
  if (!own) fail(404, 'რუკის ფილები ჯერ არ არის აგებული');
  const h = await own.archive.getHeader();
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0] || 'http';
  return {
    tilejson: '3.0.0',
    tiles: [`${proto}://${req.headers.get('host')}/api/tiles/{z}/{x}/{y}`],
    minzoom: h.minZoom, maxzoom: h.maxZoom,
    bounds: [h.minLon, h.minLat, h.maxLon, h.maxLat],
    attribution: '© OpenMapTiles © OpenStreetMap',
  };
});
