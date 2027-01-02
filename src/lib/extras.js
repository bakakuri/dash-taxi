// შეკვეთის ნიშნები: მძღოლმა წინასწარ იცოდეს.
// [id, ნიშანი შეტყობინების ტექსტისთვის, სახელი, ეკრანის ხატულა]
export const EXTRAS = [['luggage', '🧳', 'ბარგი', 'bag'], ['pet', '🐾', 'ცხოველი', 'paw'], ['child', '👶', 'ბავშვი', 'child']];
export const cleanExtras = (v) => EXTRAS.map(([id]) => id).filter((id) => Array.isArray(v) && v.includes(id));
export const extrasText = (list, t = (x) => x) =>
  EXTRAS.filter(([id]) => list?.includes(id)).map(([, icon, label]) => `${icon} ${t(label)}`).join(' · ');
