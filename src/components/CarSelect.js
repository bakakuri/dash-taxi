'use client';
// მარკა და მოდელი მხოლოდ სიიდან ირჩევა; მძღოლი ხელით არაფერს წერს.
import { OTHER, OTHER_BRAND } from '@/lib/classes';

const POPULAR = ['Toyota', 'Mercedes-Benz', 'BMW', 'Lexus', 'Hyundai', 'Kia', 'Nissan', 'Honda', 'Volkswagen', 'Ford',
  'Mazda', 'Mitsubishi', 'Subaru', 'Chevrolet', 'Opel', 'Audi'];

// brands: /api/driver/rules-დან. value: { brand, model }. named: ფორმის ველები FormData-სთვის.
export default function CarSelect({ brands, value, onChange, required = true, named = false }) {
  const all = Object.keys(brands ?? {}).filter((b) => b !== OTHER_BRAND);
  const option = (b) => <option key={b}>{b}</option>;
  const pickBrand = (e) => onChange({ brand: e.target.value, model: e.target.value === OTHER_BRAND ? OTHER : '' });
  return (
    <>
      <select name={named ? 'brand' : undefined} value={value.brand} onChange={pickBrand} aria-label="მარკა" required={required} disabled={!brands}>
        <option value="">{brands ? 'მარკა' : 'იტვირთება…'}</option>
        <optgroup label="ხშირი">{POPULAR.filter((b) => all.includes(b)).map(option)}</optgroup>
        <optgroup label="ყველა მარკა">{all.map(option)}<option value={OTHER_BRAND}>სხვა მარკა</option></optgroup>
      </select>
      <select name={named ? 'model' : undefined} value={value.model} onChange={(e) => onChange({ ...value, model: e.target.value })}
        aria-label="მოდელი" required={required || !!value.brand} disabled={!value.brand}>
        <option value="">მოდელი</option>
        {(brands?.[value.brand] ?? []).map(([m]) => option(m))}
        <option value={OTHER}>{OTHER}</option>
      </select>
    </>
  );
}
