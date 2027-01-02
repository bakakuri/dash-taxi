import { q } from './db.js';
import { accepts } from './pricing.js';

// მხოლოდ ტარიფები, რომლებსაც დადასტურებული მძღოლი იღებს. სანამ არცერთი არ გვყავს, ყველა ჩანს.
export async function staffed(tariffs) {
  const drivers = await q("SELECT DISTINCT class, tariffs_off FROM drivers WHERE status='approved'");
  const taken = new Set(drivers.flatMap(accepts));
  const list = tariffs.filter((t) => taken.has(t.id));
  return list.length ? list : tariffs;
}
