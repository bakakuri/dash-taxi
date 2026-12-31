import { q } from '@/lib/db';
import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { listMessages, addMessage } from '@/lib/messages';

const find = async (token) => (await q('SELECT id,status FROM orders WHERE token=$1', [token]))[0] || fail(404, 'შეკვეთა ვერ მოიძებნა');

export const GET = route(async ({ params }) => ({ messages: await listMessages((await find(params.token)).id) }));
export const POST = route(async ({ req, params, body }) => {
  rateLimit(`msg:${clientIp(req)}`, 20, 60_000);
  await addMessage(await find(params.token), 'passenger', body.body);
});
