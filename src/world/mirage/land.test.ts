import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MASS, MASS_GLSL, settleSpikes } from './land.ts';
import { DAY } from './sky.ts';

const fan = (middle: number, rim: number): { positions: Float32Array; triangles: number[] } => ({
  positions: Float32Array.of(0, middle, 0, 2, rim, 0, 0, rim, 2, -2, rim, 0, 0, rim, -2),
  triangles: [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1],
});

test('a lone corner of the terrain that shoots into the sky is set back among its neighbours', () => {
  const { positions, triangles } = fan(297, -10);
  assert.equal(settleSpikes(positions, triangles), 1);
  assert.equal(positions[1], -10);
});

test('the shade on the cliffs falls the way the sun of the day throws it', () => {
  const [x, y, z] = DAY.sun, flat = Math.hypot(x, z), { across, along, lean } = MASS.thrown;
  assert.ok(Math.abs(along[0] - x / flat) < 0.002 && Math.abs(along[1] - z / flat) < 0.002 && Math.abs(lean - flat / y) < 0.005);
  assert.ok(Math.abs(across[0] * along[0] + across[1] * along[1]) < 0.001);
  assert.deepEqual(MASS_GLSL.match(/(?<![\w.])\d+(?![\w.])/g), null);
});

test('real peaks and cliffs keep their shape', () => {
  const { positions, triangles } = fan(21, 0), before = positions.slice();
  assert.equal(settleSpikes(positions, triangles), 0);
  assert.deepEqual(positions, before);
});
