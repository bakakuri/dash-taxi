import { q } from './db.js';
import { text } from './validate.js';
import { fail } from './http.js';

export const listMessages = (orderId) => q(
  `SELECT id,sender,body,to_char(created_at AT TIME ZONE 'Asia/Tbilisi','HH24:MI') AS at
   FROM messages WHERE order_id=$1 ORDER BY id LIMIT 100`, [orderId]);

export async function addMessage(order, sender, body) {
  if (!['assigned', 'arrived', 'ongoing'].includes(order.status)) fail(409, 'ჩატი მხოლოდ აქტიურ შეკვეთაზეა');
  const [{ n }] = await q('SELECT count(*)::int AS n FROM messages WHERE order_id=$1', [order.id]);
  if (n >= 100) fail(429, 'შეტყობინებების ლიმიტი ამოიწურა');
  await q('INSERT INTO messages (order_id,sender,body) VALUES ($1,$2,$3)', [order.id, sender, text(body, 'შეტყობინება', 300, 1)]);
}
