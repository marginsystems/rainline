import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LATIGO_FRONTAGE, openingFrontPoint } from '../../../sim/world/latigo-opening.ts';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { townCrossings } from '../../../sim/world/town.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { planOpeningVerges } from './opening-verges.ts';
import { garageApronDistance } from './town-curbs.ts';
import { planTownPlanting } from './town-planting.ts';

test('opening verges dress all four routes while leaving driveways, bends and storefronts clear', () => {
  const world = buildWorld(MALIBU);
  const crossings = townCrossings(world);
  const existing = planTownPlanting(world, crossings).trees;
  const verges = planOpeningVerges(world, crossings, existing);

  assert.ok(verges.trees.length > 34);
  assert.ok(verges.shrubs.length > 90);
  assert.ok(verges.wood.length > 15 && verges.steel.length > 15);
  assert.ok(verges.cars.length > 7);
  for (const garage of world.garages) {
    assert.ok(verges.trees.some((tree) => Math.hypot(tree.x - garage.exitX, tree.z - garage.exitZ) < 120), garage.id);
  }
  for (const prop of [...verges.wood, ...verges.steel, ...verges.shrubs, ...verges.trees]) {
    assert.equal(onAnyRoad(world.index, prop.x, prop.z, 1.4), null);
    assert.ok(world.garages.every((garage) => garageApronDistance(garage, prop.x, prop.z) > 1.45));
    for (const lot of MALIBU.openingLots ?? []) {
      const face = openingFrontPoint(lot, 0, 0);
      const forward = (prop.x - face.x) * (lot.facing ?? 1);
      if (forward < 0 || forward > LATIGO_FRONTAGE.lots[lot.use].apron) continue;
      assert.ok(Math.abs(prop.z - face.z) >= lot.width / 2, lot.use);
    }
  }
});
