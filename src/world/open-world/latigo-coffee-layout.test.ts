import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LATIGO_LOTS, openingFrontPoint } from '../../../sim/world/latigo-opening.ts';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { nearestRoad } from '../../../sim/world/roads.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { COFFEE_PARKING } from './latigo-coffee-layout.ts';

test('the café turnout and car sit beyond the canyon shoulder', () => {
  const world = buildWorld(MALIBU);
  const [x, , z, width, , depth] = COFFEE_PARKING.pad;
  const car = COFFEE_PARKING.car;
  assert.ok(Math.abs(car.x - x) + 1 < width / 2);
  assert.ok(Math.abs(car.z - z) + car.length / 2 < depth / 2);
  for (const side of [-1, 1]) for (const end of [-1, 1]) {
    const point = openingFrontPoint(LATIGO_LOTS[0], x + side * width / 2, z + end * depth / 2);
    const hit = nearestRoad(world.index, point.x, point.z, 20);
    assert.ok(hit && hit.distance > hit.road.halfWidth + 1.2, 'turnout overlaps the shoulder');
  }
});
