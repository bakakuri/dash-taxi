// შეკვეთას ჯერ ახლომყოფი მძღოლები ხედავენ, მერე წრე ფართოვდება (კმ).
// $lat,$lon მძღოლის მდებარეობაა; radius_km=0 ნიშნავს შეზღუდვის გარეშე.
export const awayKm = (lat, lon) =>
  `sqrt(power((from_lat - ${lat}::float8) * 111.2, 2) + power((from_lon - ${lon}::float8) * 111.2 * cos(radians(${lat}::float8)), 2))`;
export const maxRadius = (settings) => Number(settings.dispatch_radius_km) || 100000;
export const stageRadius = (max) =>
  `CASE WHEN created_at > now() - interval '30 seconds' THEN least(${max}::float8, 5)
        WHEN created_at > now() - interval '60 seconds' THEN least(${max}::float8, 15) ELSE ${max}::float8 END`;
