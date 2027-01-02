import { q } from './db.js';
import { CAN_SERVE } from './pricing.js';

// მხოლოდ ტარიფები, რომლებშიც დადასტურებული მძღოლი გვყავს. სანამ არცერთი არ გვყავს, ყველა ჩანს.
export async function staffed(tariffs) {
  const classes = (await q("SELECT DISTINCT class FROM drivers WHERE status='approved'")).map((r) => r.class);
  const list = tariffs.filter((t) => classes.some((c) => CAN_SERVE[c].includes(t.id)));
  return list.length ? list : tariffs;
}
