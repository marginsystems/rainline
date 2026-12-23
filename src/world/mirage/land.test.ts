import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settleSpikes } from './land.ts';

const fan = (middle: number, rim: number): { positions: Float32Array; triangles: number[] } => ({
  positions: Float32Array.of(0, middle, 0, 2, rim, 0, 0, rim, 2, -2, rim, 0, 0, rim, -2),
  triangles: [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1],
});

test('a lone corner of the terrain that shoots into the sky is set back among its neighbours', () => {
  const { positions, triangles } = fan(297, -10);
  assert.equal(settleSpikes(positions, triangles), 1);
  assert.equal(positions[1], -10);
});

test('real peaks and cliffs keep their shape', () => {
  const { positions, triangles } = fan(21, 0), before = positions.slice();
  assert.equal(settleSpikes(positions, triangles), 0);
  assert.deepEqual(positions, before);
});
