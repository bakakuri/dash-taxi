import { q, expireOrders } from '@/lib/db';
import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { randomToken } from '@/lib/auth';
import { quote } from '@/lib/trip';
import { phone, text } from '@/lib/validate';

export const POST = route(async ({ req, body }) => {
  rateLimit(`order:${clientIp(req)}`, 6, 10 * 60_000);
  const name = text(body.name, 'სახელი', 40);
  const tel = phone(body.phone);
  // ფასი ყოველთვის სერვერზე ითვლება; ბრაუზერის ფასს არ ვენდობით.
  const trip = await quote(body);
  const tariff = trip.tariffs.find((t) => t.id === body.tariff) || fail(400, 'აირჩიე ტარიფი');
  await expireOrders();
  const token = randomToken();
  try {
    await q(`INSERT INTO orders (token,tariff,from_label,from_lat,from_lon,to_label,to_lat,to_lon,
               distance_m,duration_s,price,customer_name,customer_phone)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [token, tariff.id, text(body.from?.label, 'საიდან', 160), trip.from.lat, trip.from.lon,
        text(body.to?.label, 'სად', 160), trip.to.lat, trip.to.lon,
        trip.distanceM, trip.durationS, tariff.price, name, tel]);
  } catch (e) {
    if (e.code === '23505') fail(409, 'ამ ნომერზე უკვე არის აქტიური შეკვეთა');
    throw e;
  }
  return { token };
});
