import assert from 'node:assert/strict';
import { test } from 'node:test';
import { standingWater } from './road-water.ts';

test('gutter water fills during a shower and takes longer to drain', () => {
  assert.equal(standingWater(0, 0, 600), 0);
  const filled = standingWater(0, 1, 20);
  assert.ok(filled > 0.9 && filled < 1);
  assert.ok(standingWater(filled, 0, 5) > 0.85);
  assert.ok(standingWater(filled, 0, 600) < 0.005);
  assert.equal(standingWater(filled, 0, 0), filled);
  for (const rain of [0, 0.35, 1]) {
    let stepped = filled;
    for (let frame = 0; frame < 600; frame++) stepped = standingWater(stepped, rain, 1 / 60);
    assert.ok(Math.abs(stepped - standingWater(filled, rain, 10)) < 1e-12);
  }
});
