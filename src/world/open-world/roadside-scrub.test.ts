import assert from 'node:assert/strict';
import test from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, sandStartAt } from '../../../sim/world/world.ts';
import { planRoadsideScrub, ROADSIDE_SCRUB, SCRUB_MODELS, scrubShadows } from './roadside-scrub.ts';

const world = buildWorld(MALIBU);
const scrub = planRoadsideScrub(world);

test('scrub is planted along the open roads in every variant', () => {
  assert.ok(scrub.length > 1000);
  for (const model of SCRUB_MODELS) assert.ok(scrub.some((spot) => spot.model === model), model);
});

test('scrub planning is deterministic', () => {
  assert.deepEqual(planRoadsideScrub(world), scrub);
});

test('scrub keeps off roads, lots and sand', () => {
  for (const spot of scrub) {
    assert.equal(onAnyRoad(world.index, spot.x, spot.z, ROADSIDE_SCRUB.roadMargin), null);
    assert.ok(!world.blocks.some((block) => spot.x > block.minX && spot.x < block.maxX && spot.z > block.minZ && spot.z < block.maxZ));
    assert.ok(spot.z < sandStartAt(world, spot.x));
  }
});

test('scrub sizes stay inside the scan range', () => {
  const [low, high] = ROADSIDE_SCRUB.scale;
  for (const spot of scrub) assert.ok(spot.width >= low * ROADSIDE_SCRUB.followerScale - 1e-9 && spot.width <= high + 1e-9);
});

test('each bush gets a ground shadow sized to its scan', () => {
  const shadows = scrubShadows(scrub);
  assert.equal(shadows.length, scrub.length);
  shadows.forEach((shadow, index) => {
    const spot = scrub[index];
    assert.ok(spot);
    assert.equal(shadow.reach, ROADSIDE_SCRUB.shadowReach[spot.model] * spot.width);
    assert.ok(shadow.y > spot.y);
  });
});
