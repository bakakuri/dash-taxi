// ყველა თანხა თეთრებშია; ფასი 10 თეთრამდე მრგვალდება.
export function price(t, distanceM, durationS) {
  const raw = t.base + (t.per_km * distanceM) / 1000 + (t.per_min * durationS) / 60;
  return Math.max(t.min_price, Math.round(raw / 10) * 10);
}

// რომელი კლასის მანქანას რომელი შეკვეთის აღება შეუძლია
export const CAN_SERVE = {
  eco: ['eco'], comfort: ['eco', 'comfort'], business: ['comfort', 'business'], van: ['eco', 'van'],
};
