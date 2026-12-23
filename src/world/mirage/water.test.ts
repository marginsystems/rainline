import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAND } from './ground-plan.ts';
import { bedDepth, shoreMaps, WATER } from './water.ts';

test('the sea bed falls away from the quay without a step', () => {
  const depth = (lateral: number): number => bedDepth({ station: 1200, lateral }, 0, 0);
  for (let lateral = WATER.shoreLaterals[0]; lateral > -60; lateral -= 0.1) assert.ok(Math.abs(depth(lateral - 0.1) - depth(lateral)) < 0.4, `${lateral.toFixed(1)} ${depth(lateral)} ${depth(lateral - 0.1)}`);
  assert.equal(depth(-60), LAND.seaLevel - LAND.seabed);
});

test('the planned and the real shore travel side by side in one map', () => {
  assert.deepEqual([...shoreMaps(Uint8Array.of(1, 2, 3), Uint8Array.of(7, 8, 9))], [1, 7, 2, 8, 3, 9]);
  assert.throws(() => shoreMaps(new Uint8Array(4), new Uint8Array(9)));
});
