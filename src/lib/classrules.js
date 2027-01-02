// კატეგორიის წესები სერვერზე: კატალოგი + ადმინის ცვლილებები. ბრაუზერის კოდში არ შედის.
import { CATALOG } from './catalog.js';
import { OTHER, OTHER_BRAND, carTitle } from './classes.js';

let parsed;
// { მარკა: [[მოდელი, კომფორტის წელი, ბიზნესის წელი]] } კატალოგიდან.
export function catalog() {
  parsed ??= Object.fromEntries(Object.entries(CATALOG).map(([brand, text]) => [brand, text.split(';').map((item) => {
    const [model, years = ''] = item.split('=');
    const [comfort = 0, business = 0] = years.split(',').map(Number);
    return [model, comfort, business];
  })]));
  return parsed;
}

// own: { მარკა: { მოდელი: [კომფორტი, ბიზნესი] } } — ადმინის შეცვლილი ან დამატებული.
function merge(own) {
  const brands = { ...catalog() };
  for (const [brand, models] of Object.entries(own)) {
    const left = new Map(Object.entries(models));
    const list = (brands[brand] ?? []).map(([m, c, b]) => {
      const x = left.get(m);
      left.delete(m);
      return x ? [m, x[0], x[1]] : [m, c, b];
    });
    brands[brand] = [...list, ...[...left].map(([m, x]) => [m, x[0], x[1]])];
  }
  brands[OTHER_BRAND] = [];
  return brands;
}

export function ownCars(settings) {
  try { return JSON.parse(settings.car_overrides || '{}'); } catch { return {}; }
}

// სიიდან არჩეული მანქანის სახელი; სიაში არმყოფი არჩევანი = null.
export function listed(rules, brand, model) {
  const models = Object.hasOwn(rules.brands, brand) ? rules.brands[brand] : null;
  return models && (model === OTHER || models.some(([m]) => m === model)) ? carTitle(brand, model) : null;
}

// მძღოლმა „სხვა“ აირჩია: ზუსტი სახელი ადმინმა უნდა ჩაწეროს. name: მანქანა ფერის გარეშე.
export const unnamed = (name) => name === carTitle(OTHER_BRAND, OTHER) || Object.hasOwn(CATALOG, name);

export const classRules = (s = {}) => ({ ecoSeats: Number(s.eco_seats ?? 4), vanSeats: Number(s.van_seats ?? 6), brands: merge(ownCars(s)) });
