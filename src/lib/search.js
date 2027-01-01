// ძებნა ყველაფრით: ყველა სიტყვა უნდა ემთხვეოდეს რომელიმე ველს. ნომერი შეიძლება ჰარებით ან ტირეებით.
export function words(text) {
  const t = String(text ?? '').trim().slice(0, 60);
  if (!t) return [];
  const parts = /^[\d\s+()-]+$/.test(t) ? [t.replace(/\D/g, '')] : t.split(/\s+/);
  return parts.filter(Boolean).map((w) => `%${w.replace(/[\\%_]/g, '\\$&')}%`);
}
export const matches = (hay, param = '$1') => `NOT EXISTS (SELECT 1 FROM unnest(${param}::text[]) w WHERE ${hay} NOT ILIKE w)`;
export const ORDER_TEXT = `concat_ws(' ', o.id, '№' || o.id, o.customer_name, o.customer_phone, o.from_label, o.to_label,
  (SELECT concat_ws(' ', 'ID', y.uid) FROM passengers y WHERE y.phone = o.customer_phone),
  (SELECT concat_ws(' ', x.name, x.phone, x.plate, x.car) FROM drivers x WHERE x.id = o.driver_id))`;
