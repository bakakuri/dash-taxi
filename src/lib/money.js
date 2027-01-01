// მოსაკრებლის გადახდის ვადა კვირაში ერთხელ დგება (pay_day: 1 = ორშაბათი … 7 = კვირა; 0 = ყოველდღე), pay_hour საათზე, თბილისის დროით.
export const payHour = (s) => Math.min(23, Math.max(0, Math.trunc(Number(s.pay_hour)) || 0));
export const payDay = (s) => Math.min(7, Math.max(0, Math.trunc(Number(s.pay_day)) || 0));
export const dueOf = (s) => ({ day: payDay(s), hour: payHour(s) });
// ბოლო დამდგარი ვადის დრო.
export function cutoffSql({ day, hour }) {
  const shift = `make_interval(days => ${day ? day - 1 : 0}, hours => ${hour})`;
  return `((date_trunc('${day ? 'week' : 'day'}', now() AT TIME ZONE 'Asia/Tbilisi' - ${shift}) + ${shift}) AT TIME ZONE 'Asia/Tbilisi')`;
}
// ვადაგადაცილებული: ვალი, რომელსაც გამოაკლდა ბოლო ვადის შემდეგ დარიცხული (ჯერ ვადამოუსვლელი) თანხები.
export const balanceSql = (driverId) => `(SELECT balance FROM drivers WHERE id = ${driverId})`;
export const overdueSql = (driverId, due) => `GREATEST(0, COALESCE((SELECT sum(amount) FROM ledger
  WHERE driver_id = ${driverId} AND amount < 0 AND created_at >= ${cutoffSql(due)}), 0) - ${balanceSql(driverId)})::int`;
export const UNPAID = 'მოსაკრებელი გადასახდელია. გადაუხადე ადმინისტრატორს და დადასტურების შემდეგ ჩაირთვები.';

// დასრულება და ყველა ანგარიშსწორება ერთი ბრძანებაა: ან ყველაფერი ჩაიწერება, ან არაფერი.
//  ნაღდი: მძღოლს ერიცხება საკომისიო და სხვისი გაუქმების საფასური, რომელიც ფასში შედიოდა.
//  ინვოისი: ფულს კომპანია იხდის, ამიტომ მძღოლს ფასი ბალანსზე ერიცხება.
//  პრომო: ფასდაკლებას ადმინი ფარავს. მძღოლს ერიცხება ბალანსზე, საკომისიო კი სრული ფასიდან ითვლება.
// $1 = შეკვეთა, $2 = მძღოლი, $3 = საკომისიო %. მხოლოდ დაწყებული მგზავრობა სრულდება.
export const COMPLETE_SQL = `WITH done AS (
    UPDATE orders SET status='completed', finished_at=now()
    WHERE id=$1 AND driver_id=$2 AND NOT queued AND status='ongoing' RETURNING id, price, debt, discount, company_id
  ), money AS (
    INSERT INTO ledger (driver_id,order_id,amount,kind,note)
    SELECT $2::int, id, -round((price - debt + discount) * $3::numeric / 100)::int, 'commission', 'მოსაკრებელი №' || id FROM done WHERE $3::numeric > 0
    UNION ALL SELECT $2::int, id, discount, 'promo', 'პრომო ანაზღაურება №' || id FROM done WHERE discount > 0
    UNION ALL SELECT $2::int, id, -debt, 'fee_out', 'წინა გაუქმების საფასური №' || id FROM done WHERE debt > 0
    UNION ALL SELECT $2::int, id, price, 'invoice', 'ინვოისის შეკვეთა №' || id FROM done WHERE company_id IS NOT NULL
  ), paid AS (
    UPDATE fees SET paid_at=now() WHERE paid_order IN (SELECT id FROM done) AND paid_at IS NULL
    RETURNING driver_id, amount, from_order
  ), back AS (
    INSERT INTO ledger (driver_id,order_id,amount,kind,note)
    SELECT driver_id, from_order, amount, 'fee_in', 'გაუქმების საფასური №' || from_order FROM paid
  ) SELECT id FROM done`;
