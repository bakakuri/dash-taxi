// საკომისიოს გადახდის ვადა ყოველდღე ერთხელ დგება, pay_hour საათზე (თბილისის დროით).
export const payHour = (s) => Math.min(23, Math.max(0, Math.trunc(Number(s.pay_hour)) || 0));
export const cutoffSql = (hour) => `((date_trunc('day', now() AT TIME ZONE 'Asia/Tbilisi' - make_interval(hours => ${hour}))
  + make_interval(hours => ${hour})) AT TIME ZONE 'Asia/Tbilisi')`;
// ვადაგადაცილებული: ვალი, რომელსაც გამოაკლდა ბოლო ვადის შემდეგ დარიცხული (ჯერ ვადამოუსვლელი) თანხები.
export const balanceSql = (driverId) => `(SELECT balance FROM drivers WHERE id = ${driverId})`;
export const overdueSql = (driverId, hour) => `GREATEST(0, COALESCE((SELECT sum(amount) FROM ledger
  WHERE driver_id = ${driverId} AND amount < 0 AND created_at >= ${cutoffSql(hour)}), 0) - ${balanceSql(driverId)})::int`;
export const UNPAID = 'საკომისიო გადასახდელია. გადაუხადე ადმინისტრატორს და დადასტურების შემდეგ ჩაირთვები.';
