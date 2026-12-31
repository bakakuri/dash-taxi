import test from 'node:test';
import assert from 'node:assert/strict';
import { snap, cumulative, prepare, instruction, distanceText } from '../src/lib/nav.js';

test('ნავიგაციის გამოთვლები', () => {
  const path = [[44, 41.6], [44, 41.61], [44.01, 41.61]];
  const sums = cumulative(path);
  assert.ok(Math.abs(sums[1] - 1112) < 5);
  const s = snap(path, sums, [44.0002, 41.605]);
  assert.equal(s.index, 0);
  assert.ok(Math.abs(s.off - 16.6) < 2 && Math.abs(s.along - 556) < 5);
  assert.equal(snap(path, sums, [44.005, 41.6101]).index, 1);

  const r = prepare({ path, steps: [
    { type: 'depart', distance: 1112 }, { type: 'new name', modifier: 'straight', distance: 0 },
    { type: 'turn', modifier: 'right', distance: 832 }, { type: 'arrive', distance: 0 }] });
  assert.deepEqual(r.turns.map((t) => t.type), ['turn', 'arrive']);
  assert.ok(Math.abs(r.turns[0].at - sums[1]) < 5);

  assert.equal(instruction({ type: 'turn', modifier: 'left' }), 'მოუხვიეთ მარცხნივ');
  assert.equal(instruction({ type: 'roundabout', exit: 2 }), 'წრიულზე მეორე გასასვლელით გადით');
  assert.equal(instruction({ type: 'end of road', modifier: 'right' }), 'გზის ბოლოს მოუხვიეთ მარჯვნივ');
  assert.equal(distanceText(1240), '1.2 კმ');
  assert.equal(distanceText(430), '450 მ');
});
