import { route, fail } from '@/lib/http';
import { tileArchive } from '@/lib/tiles';

export const dynamic = 'force-dynamic';
export const GET = route(async ({ params }) => {
  const [z, x, y] = [params.z, params.x, params.y].map((v) => (/^\d{1,7}$/.test(v) ? Number(v) : NaN));
  if (!(z <= 22 && x < 2 ** z && y < 2 ** z)) fail(400, 'არასწორი ფილა');
  const own = await tileArchive();
  if (!own) fail(404, 'რუკის ფილები ჯერ არ არის აგებული');
  const tile = await own.archive.getZxy(z, x, y);
  const cache = { 'Cache-Control': 'public, max-age=86400' };
  // საქართველოს გარეთ ფილა არ არსებობს: ცარიელი პასუხი.
  if (!tile) return new Response(null, { status: 204, headers: cache });
  // შეკუმშვა ვებსერვერის საქმეა (Next/Caddy): აქ შეკუმშული პასუხის სათაური იკარგებოდა.
  return new Response(tile.data, { headers: { ...cache, 'Content-Type': 'application/x-protobuf' } });
});
