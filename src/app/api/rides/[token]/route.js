import { route } from '@/lib/http';
import { getBooking, cancelBooking } from '@/lib/rides';

export const GET = route(async ({ params }) => getBooking(params.token));
// ერთადერთი მოქმედება: ჯავშნის გაუქმება.
export const POST = route(async ({ params }) => { await cancelBooking(params.token); });
