import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COURSE_METRES, STATION } from '../sim/mirage/course.ts';
import { courseFeel, JOINTS, MOUTHS, metresTo, PASSES, travelled } from './course-feel.ts';

test('the road is dry by the sea, wet in the city, steel on the bridge and closed in the tunnel', () => {
  const coast = courseFeel(150, 0), city = courseFeel(900, 0), bridge = courseFeel(1560, 0), tunnel = courseFeel(512, 0);
  assert.ok(coast.wet < 0.05 && coast.sea > 0.5 && coast.steel === 0);
  assert.ok(city.wet > 0.9 && city.sea === 0);
  assert.ok(bridge.steel > 0.95 && city.steel === 0);
  assert.ok(tunnel.sheltered > 0.95 && tunnel.left > 0.3 && tunnel.right > 0.3);
});

test('a wall is loud on its own side only', () => {
  const left = courseFeel(1560, 5.4), right = courseFeel(1560, -5.4), middle = courseFeel(1560, 0);
  assert.ok(left.left > left.right && right.right > right.left);
  assert.ok(left.left > middle.left && right.right > middle.right);
});

test('every joint is on the deck, off the gap, and every mark is in order', () => {
  for (const joint of JOINTS) assert.ok(joint >= STATION.rampFrom && joint <= STATION.shoreFrom && (joint < STATION.rampTo || joint > STATION.spanFrom), String(joint));
  assert.ok(JOINTS.length > 8 && MOUTHS.length === 2);
  assert.deepEqual([...PASSES].map(({ station }) => station), [...PASSES].map(({ station }) => station).sort((a, b) => a - b));
});

test('distance goes on over the start line and a respawn is not a drive', () => {
  assert.ok(Math.abs(travelled(COURSE_METRES - 2, 1) - 3) < 1e-9);
  assert.equal(travelled(100, 900), 0);
  assert.ok(Math.abs(metresTo(COURSE_METRES - 2, 3) - 5) < 1e-9);
});
