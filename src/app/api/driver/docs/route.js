import { q } from '@/lib/db';
import { route, rateLimit, fail } from '@/lib/http';
import { requireDriver } from '@/lib/auth';

export const POST = route(async ({ req, body }) => {
  const d = await requireDriver(req);
  rateLimit(`docs:${d.id}`, 30, 3600_000);
  if (!['selfie', 'license', 'car', 'registration'].includes(body.kind)) fail(400, 'უცნობი დოკუმენტი');
  const data = Buffer.from(String(body.data ?? ''), 'base64');
  // მხოლოდ JPEG (ბრაუზერი გაგზავნამდე გარდაქმნის)
  if (data.length < 100 || data.length > 2_000_000 || data[0] !== 0xff || data[1] !== 0xd8) fail(400, 'ფოტო ვერ აიტვირთა');
  await q(`INSERT INTO driver_docs (driver_id,kind,data) VALUES ($1,$2,$3)
    ON CONFLICT (driver_id,kind) DO UPDATE SET data=$3, uploaded_at=now()`, [d.id, body.kind, data]);
}, { limit: 2_800_000 });
