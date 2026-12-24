import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEADLIGHT_ON_WATER, headlightShareOn, standingWater } from './road-water.ts';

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

test('a wet road throws the headlights forward, so their pool sinks softly as the road gets wet', () => {
  assert.deepEqual([headlightShareOn(0), headlightShareOn(1)], [1, HEADLIGHT_ON_WATER.share]);
  for (let wetness = 0; wetness < 1; wetness += 0.01) {
    const fall = headlightShareOn(wetness) - headlightShareOn(wetness + 0.01);
    assert.ok(fall >= 0 && fall < 0.05, `${wetness}: ${fall}`);
  }
});
