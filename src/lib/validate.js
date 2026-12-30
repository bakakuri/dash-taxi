import { fail } from './http.js';

export function text(value, name, max = 80, min = 2) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (s.length < min || s.length > max) fail(400, `შეავსე ველი: ${name}`);
  return s;
}

// ქართული მობილური: 5XXXXXXXX ან +9955XXXXXXXX
export function phone(value) {
  const s = String(value ?? '').replace(/[\s()-]/g, '');
  const m = s.match(/^(?:\+?995)?(5\d{8})$/);
  if (!m) fail(400, 'მიუთითე სწორი მობილურის ნომერი (5XX XX XX XX)');
  return '+995' + m[1];
}

// საქართველოს საზღვრების უხეში ჩარჩო
export function point(value, name = 'წერტილი') {
  const lat = Number(value?.lat), lon = Number(value?.lon);
  if (!(lat >= 41 && lat <= 43.7 && lon >= 39.9 && lon <= 46.8)) fail(400, `აირჩიე მისამართი: ${name}`);
  return { lat, lon };
}
