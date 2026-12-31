import { route, fail } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { driverRides, createRide, cancelRide } from '@/lib/rides';

const approved = async (req) => {
  const d = await requireDriver(req);
  if (d.status !== 'approved') fail(403, 'ანგარიში ჯერ არ არის დადასტურებული');
  return d;
};
export const GET = route(async ({ req }) => ({
  rides: await driverRides((await approved(req)).id),
  commission: Number((await getSettings()).ride_commission_percent) || 0,
}));
export const POST = route(async ({ req, body }) => {
  const d = await approved(req);
  if (body.action === 'create') await createRide(d, body);
  else if (body.action === 'cancel') await cancelRide(body.id, d.id);
  else fail(400, 'უცნობი მოქმედება');
});
