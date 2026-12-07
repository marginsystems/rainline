import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, pushOutOfBlocks } from '../../../sim/world/world.ts';
import { streetProps } from './street-props.ts';
import { garageApronDistance } from './town-curbs.ts';

test('both Harbor Boulevard buildings occupy solid, clear lots', () => {
  const world = buildWorld(MALIBU);
  const lots = world.blocks.filter((block) => block.streetBuilding);
  assert.equal(lots.length, 2);
  for (const lot of lots) {
    const building = lot.streetBuilding;
    assert.ok(building);
    assert.ok(pushOutOfBlocks(world, building.x, building.z, 0.2));
    assert.ok(streetProps(world).some((spot) => spot.model === building.model && spot.x === building.x && spot.z === building.z));
    for (const x of [lot.minX, lot.maxX]) {
      for (const z of [lot.minZ, lot.maxZ]) assert.ok(!onAnyRoad(world.index, x, z, 1));
    }
  }
});

test('hydrants leave room for traffic and garage approaches', () => {
  const world = buildWorld(MALIBU);
  const hydrants = streetProps(world).filter((spot) => spot.model === 'hydrant');
  assert.ok(hydrants.length > 10);
  for (const { x, z, width } of hydrants) {
    assert.ok(!onAnyRoad(world.index, x, z, width / 2));
    assert.ok(world.garages.every((garage) => garageApronDistance(garage, x, z) >= width));
  }
});
