import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMirageUniforms } from './finish.ts';
import { buildLaunchLamps, LAUNCH_LAMPS, readLamps, redPulse } from './launch-lamps.ts';

const VALUES = [0, 1, 2, 3, 0, 0.6, 0.8, 3.4, 1, 4, 5, 6, 0, 0, 0, 0.7];

test('the lamps of the model are read row by row', () => {
  const [flood, red] = readLamps(VALUES);
  assert.deepEqual(flood, { kind: 0, place: [1, 2, 3], aim: [0, 0.6, 0.8], size: 3.4 });
  assert.equal(LAUNCH_LAMPS.kinds[red?.kind ?? -1], 'red');
});

test('a model without its lamps says so', () => {
  for (const wrong of [undefined, [], [1, 2, 3]]) assert.throws(() => readLamps(wrong), /lamps/);
});

test('all lamps are one draw and the red ones breathe slowly without going out', () => {
  assert.equal(buildLaunchLamps(readLamps(VALUES), createMirageUniforms(), 0).mesh.geometry.instanceCount, 2);
  const seen = Array.from({ length: 240 }, (_, i) => redPulse(i / 60));
  assert.ok(Math.min(...seen) >= LAUNCH_LAMPS.pulse.low - 1e-9 && Math.max(...seen) <= 1 + 1e-9);
  assert.ok(seen.every((value, i) => i === 0 || Math.abs(value - (seen[i - 1] ?? 0)) < 0.05));
});
