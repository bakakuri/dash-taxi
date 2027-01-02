import { q } from '@/lib/db';
import { route, rateLimit, fail } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { DOC_LABELS } from '@/lib/classes';

export const POST = route(async ({ req, body }) => {
  const d = await requireDriver(req);
  rateLimit(`docs:${d.id}`, 30, 3600_000);
  if (!Object.hasOwn(DOC_LABELS, body.kind)) fail(400, 'უცნობი დოკუმენტი');
  const data = Buffer.from(String(body.data ?? ''), 'base64');
  // მხოლოდ JPEG (ბრაუზერი გაგზავნამდე გარდაქმნის)
  if (data.length < 100 || data.length > 1_500_000 || data[0] !== 0xff || data[1] !== 0xd8) fail(400, 'ფოტო ვერ აიტვირთა');
  // ყალბი განაცხადებით დისკი არ უნდა გაივსოს (ასლებიც იმავე დისკზეა): დაუდასტურებლების ფოტოებს საერთო ზღვარი აქვს.
  if (d.status === 'pending') {
    const [{ total }] = await q(`SELECT COALESCE(sum(octet_length(x.data)),0)::float AS total FROM driver_docs x
      JOIN drivers p ON p.id=x.driver_id WHERE p.status='pending' AND x.driver_id <> $1`, [d.id]);
    if (total > 150_000_000) fail(429, 'განხილვის რიგი სავსეა. დაუკავშირდი ადმინისტრატორს.');
  }
  await q(`INSERT INTO driver_docs (driver_id,kind,data) VALUES ($1,$2,$3)
    ON CONFLICT (driver_id,kind) DO UPDATE SET data=$3, uploaded_at=now()`, [d.id, body.kind, data]);
}, { limit: 2_800_000 });
