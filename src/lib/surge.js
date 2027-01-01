// პიკის საათის კოეფიციენტი. ფორმატი: "08:00-10:00=1.3, 17:00-19:00=1.5" (თბილისის დრო).
const clamp = (k) => Math.min(3, Math.max(1, Number(k) || 1));

export function parseWindows(text) {
  const parts = String(text ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const list = parts.map((part) => {
    const m = part.match(/^([01]?\d|2[0-3]):([0-5]\d)\s*-\s*([01]?\d|2[0-4]):([0-5]\d)\s*=\s*(\d(?:\.\d{1,2})?)$/);
    if (!m || Number(m[5]) < 1 || Number(m[5]) > 3) return null;
    return { from: m[1] * 60 + Number(m[2]), to: m[3] * 60 + Number(m[4]), k: Number(m[5]) };
  });
  return list.includes(null) ? null : list;
}

// "ახლა" კოეფიციენტი მხოლოდ დაუყოვნებელ შეკვეთაზე მოქმედებს, საათების ცხრილი კი შეკვეთის დროზე.
export function surgeAt(settings, scheduledAt) {
  const date = scheduledAt && !Number.isNaN(Date.parse(scheduledAt)) ? new Date(scheduledAt) : new Date();
  const local = new Date(date.getTime() + 4 * 3600_000); // საქართველო: UTC+4, ზაფხულის დრო არ არის
  const t = local.getUTCHours() * 60 + local.getUTCMinutes();
  const hit = (parseWindows(settings.surge_windows) ?? [])
    .filter((w) => (w.from <= w.to ? t >= w.from && t < w.to : t >= w.from || t < w.to)).map((w) => w.k);
  return clamp(Math.max(1, scheduledAt ? 1 : Number(settings.surge_now) || 1, ...hit));
}

// ღამის საათები (თბილისის დრო). თუ დასაწყისი დასასრულზე გვიანია, ფანჯარა შუაღამეზე გადადის.
export const clockMinutes = (v) => {
  const m = String(v ?? '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  return m ? m[1] * 60 + Number(m[2]) : null;
};
export function isNight(settings, scheduledAt) {
  const from = clockMinutes(settings.night_from), to = clockMinutes(settings.night_to);
  if (from == null || to == null || from === to) return false;
  const date = scheduledAt && !Number.isNaN(Date.parse(scheduledAt)) ? new Date(scheduledAt) : new Date();
  const local = new Date(date.getTime() + 4 * 3600_000);
  const t = local.getUTCHours() * 60 + local.getUTCMinutes();
  return from < to ? t >= from && t < to : t >= from || t < to;
}
