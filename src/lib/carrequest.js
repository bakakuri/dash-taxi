// მძღოლის მოთხოვნა კლასზე (რეგისტრაციისას ან მანქანის შეცვლისას).
import { q } from './db.js';
import { fail } from './http.js';
import { text } from './validate.js';
import { COLORS, classify } from './classes.js';
import { classRules, listed } from './classrules.js';

export function readCar(body, settings) {
  const year = Number(body.year), seats = Number(body.seats);
  if (!Number.isInteger(year) || year < 1980 || year > new Date().getFullYear() + 1) fail(400, 'ჩაწერე გამოშვების წელი');
  if (!Number.isInteger(seats) || seats < 1 || seats > 20) fail(400, 'ჩაწერე სამგზავრო ადგილების რაოდენობა');
  if (!COLORS.includes(body.color)) fail(400, 'აირჩიე ფერი');
  const rules = classRules(settings);
  // მანქანა მხოლოდ სიიდან ირჩევა: მარკა და მოდელი.
  const car = { car: listed(rules, body.brand, body.model) ?? fail(400, 'აირჩიე მარკა და მოდელი სიიდან'), plate: text(body.plate, 'სახელმწიფო ნომერი', 12).toUpperCase(),
    color: body.color, year, seats, ac: [true, 'on', '1'].includes(body.ac) };
  if (seats < Math.min(rules.ecoSeats, rules.vanSeats)) fail(400, `ტაქსისთვის მინიმუმ ${rules.ecoSeats} სამგზავრო ადგილია საჭირო`);
  // კატეგორიას მძღოლი არ ირჩევს: მანქანის მონაცემებით დგინდება.
  return { ...car, class: classify({ ...car, model: car.car }, rules) };
}

export const carValues = (c) => [c.class, c.car, c.plate, c.color, c.year, c.seats, c.ac];

// ღია მოთხოვნა ერთია: ხელახლა გაგზავნა მას ცვლის.
export const saveRequest = (driver, c) => q(`INSERT INTO class_requests (driver_id,class,car,plate,color,car_year,seats,ac)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
  ON CONFLICT (driver_id) WHERE status='pending'
  DO UPDATE SET class=$2, car=$3, plate=$4, color=$5, car_year=$6, seats=$7, ac=$8, created_at=now()`,
[driver, ...carValues(c)]);

export const REQUEST_FIELDS = 'id,class,car,plate,color,car_year AS year,seats,ac,status,reason,granted,created_at';

// ელოდება ადმინის გადაწყვეტილებას: ღია მოთხოვნა, ან ძველი განაცხადი მოთხოვნის გარეშე. (d = drivers)
export const WAITING = `((d.status <> 'blocked' AND EXISTS (SELECT 1 FROM class_requests r WHERE r.driver_id=d.id AND r.status='pending'))
  OR (d.status = 'pending' AND NOT EXISTS (SELECT 1 FROM class_requests r WHERE r.driver_id=d.id)))`;
