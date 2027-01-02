// შეკვეთის ნიშნები: მძღოლმა წინასწარ იცოდეს.
export const EXTRAS = [['luggage', '🧳', 'ბარგი'], ['pet', '🐾', 'ცხოველი'], ['child', '👶', 'ბავშვი']];
export const cleanExtras = (v) => EXTRAS.map(([id]) => id).filter((id) => Array.isArray(v) && v.includes(id));
export const extrasText = (list, t = (x) => x) =>
  EXTRAS.filter(([id]) => list?.includes(id)).map(([, icon, label]) => `${icon} ${t(label)}`).join(' · ');
