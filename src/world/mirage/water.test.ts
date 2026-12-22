import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAND } from './ground-plan.ts';
import { bedDepth, WATER } from './water.ts';

test('the sea bed falls away from the quay without a step', () => {
  const depth = (lateral: number): number => bedDepth({ station: 1200, lateral }, 0, 0);
  for (let lateral = WATER.shoreLaterals[0]; lateral > -60; lateral -= 0.1) assert.ok(Math.abs(depth(lateral - 0.1) - depth(lateral)) < 0.4, `${lateral.toFixed(1)} ${depth(lateral)} ${depth(lateral - 0.1)}`);
  assert.equal(depth(-60), LAND.seaLevel - LAND.seabed);
});
