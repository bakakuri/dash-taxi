// ერთი პროცესია, ამიტომ რიგი მეხსიერებაში საკმარისია: ერთი გასაღების საქმეები რიგრიგობით სრულდება.
const queues = (globalThis.__dtQueues ??= new Map());
export function inTurn(key, fn) {
  const next = (queues.get(key) ?? Promise.resolve()).then(fn);
  const tail = next.catch(() => {}).then(() => { if (queues.get(key) === tail) queues.delete(key); });
  queues.set(key, tail);
  return next;
}
