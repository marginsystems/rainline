import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { planUtilityPoles, UTILITY_POLE_MODELS, UTILITY_POLES, wireSag, wireSpans } from './utility-poles.ts';

const world = buildWorld(MALIBU);

test('poles line the canyon and the coast highway without standing on a road', () => {
  const poles = planUtilityPoles(world);
  assert.ok(poles.some((pole) => pole.road === 'canyon'));
  assert.ok(poles.some((pole) => pole.road === 'coast-loop'));
  for (const pole of poles) assert.equal(onAnyRoad(world.index, pole.x, pole.z, UTILITY_POLES.roadMargin), null);
  for (const model of UTILITY_POLE_MODELS) assert.ok(poles.some((pole) => pole.model === model));
});

test('wires only join neighbouring poles on the same road', () => {
  for (const [a, b] of wireSpans(planUtilityPoles(world))) {
    assert.equal(a.road, b.road);
    assert.ok(Math.hypot(b.x - a.x, b.z - a.z) <= UTILITY_POLES.maxSpan);
  }
});

test('wires meet the poles and sag most at mid span', () => {
  assert.equal(wireSag(0, 45), 0);
  assert.equal(wireSag(1, 45), 0);
  assert.ok(Math.abs(wireSag(0.5, 45) - UTILITY_POLES.wireSag * 45) < 1e-9);
  assert.ok(wireSag(0.5, 45) > wireSag(0.25, 45));
});
