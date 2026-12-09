import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, shoreAt } from '../../../sim/world/world.ts';
import { BEACH_BUSH_MODELS, BEACH_BUSHES, bushPlacements, bushShadows, publicBeachAccess } from './beachfront.ts';

const world = buildWorld(MALIBU);

test('beach access runs from the PCH verge between houses and reaches dry beach', () => {
  const routes = publicBeachAccess(world);
  assert.ok(routes.length >= 2);
  for (const { x, from, to, width } of routes) {
    for (const edge of [x - width / 2, x + width / 2]) {
      assert.equal(onAnyRoad(world.index, edge, from), null);
      assert.ok(from + 20 < to && to < shoreAt(world.map, edge));
    }
    assert.ok(world.blocks.every((block) => block.maxX <= x - width / 2 || block.minX >= x + width / 2 || block.maxZ <= from || block.minZ >= to));
  }
});

test('beach shrubs spread over every scanned bush and stand on their old footprint', () => {
  const plants = Array.from({ length: 40 }, (_, index) => ({ x: index, y: 0.6, z: 2, size: [1.35, 1.02, 1.35] as [number, number, number], yaw: 0 }));
  const placements = bushPlacements(plants);
  for (const model of BEACH_BUSH_MODELS) assert.ok(placements.some((spot) => spot.model === model), model);
  for (const spot of placements) {
    assert.ok(Math.abs(spot.y - 0.09) < 1e-9);
    assert.ok(Math.abs(spot.width * BEACH_BUSHES.widths[spot.model] - 1.35) < 1e-9);
  }
  for (const [index, shadow] of bushShadows(placements).entries()) {
    const spot = placements[index];
    assert.ok(spot && shadow.y > spot.y && Math.abs(shadow.reach - BEACH_BUSHES.shadowReach[spot.model] * spot.width) < 1e-9);
  }
});

test('every scanned bush ships with its baked ground shadow', () => {
  for (const model of BEACH_BUSH_MODELS) {
    const glb = readFileSync(new URL(`../../../public/models/scenery/${model}.glb`, import.meta.url));
    assert.equal(glb.subarray(0, 4).toString('ascii'), 'glTF');
    const shadow = readFileSync(new URL(`../../../public/models/scenery/${model}-shadow.png`, import.meta.url));
    assert.equal(shadow.subarray(1, 4).toString('ascii'), 'PNG');
  }
});


test('scaled verge scans stay within the planned height and preserve their planting base', () => {
  const plants = Array.from({ length: 20 }, (_, i) => ({ x: i, y: 0.65, z: 0, yaw: 0, size: [2.6, 0.7, 2.3] as const }));
  const fitted = bushPlacements(plants, true);
  const unfitted = bushPlacements(plants);
  assert.equal(new Set(fitted.map((plant) => plant.model)).size, BEACH_BUSH_MODELS.length);
  for (const [i, plant] of fitted.entries()) {
    assert.ok(plant.width * BEACH_BUSHES.heights[plant.model] <= 0.7 + Number.EPSILON);
    assert.ok(plant.width < (unfitted[i]?.width ?? 0));
    assert.ok(Math.abs(plant.y - 0.3) < 1e-6);
  }
});
