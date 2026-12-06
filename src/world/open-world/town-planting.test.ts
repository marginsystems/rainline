import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { TOWN, townCrossings } from '../../../sim/world/town.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { garageApronDistance, STREET_EDGE } from './town-curbs.ts';
import { planTownPlanting } from './town-planting.ts';

test('garage yards leave the paved approach clear and keep landscaping on the lot', () => {
  const world = buildWorld(MALIBU);
  const crossings = townCrossings(world);
  const yard = planTownPlanting(world, crossings);
  assert.deepEqual(planTownPlanting(world, crossings), yard);
  for (const id of ['downtown', 'harbor']) {
    const garage = world.garages.find((at) => at.id === id);
    assert.ok(garage);
    const byBay = (at: { x: number; z: number }): boolean => Math.hypot(at.x - garage.x, at.z - garage.z) < 20;
    assert.ok(yard.trees.some(byBay), id);
    assert.ok(yard.beds.some(byBay), id);
    assert.ok(yard.bins.some(byBay), id);
  }
  assert.ok(yard.trees.some(({ x, z }) => Math.abs(x - 200) < 36 && Math.abs(z - 120) < 95));
  for (const spot of [...yard.trees, ...yard.beds, ...yard.bins]) {
    assert.equal(onAnyRoad(world.index, spot.x, spot.z, TOWN.sidewalkWidth), null);
    assert.ok(world.garages.every((garage) => garageApronDistance(garage, spot.x, spot.z) > 1));
  }
  for (const tree of yard.trees) assert.ok(tree.y <= STREET_EDGE.gradeY + 0.01);
});
