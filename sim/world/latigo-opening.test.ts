import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LATIGO_FRONTAGE, LATIGO_LOTS, LATIGO_VISITORS, openingFrontPoint } from './latigo-opening.ts';
import { MALIBU } from './malibu.ts';
import { onAnyRoad, roadPointAt } from './roads.ts';
import { buildWorld, groundHeight } from './world.ts';

const world = buildWorld(MALIBU);

test('Latigo lots leave the Canyon Garage apron and both lanes through the bend open', () => {
  const garage = world.garages.find(({ id }) => id === 'canyon');
  const road = world.roads.find(({ id }) => id === 'canyon');
  assert.ok(garage && road);
  const opening = world.blocks.filter(({ openingLot }) => openingLot);
  assert.deepEqual(opening.map(({ openingLot }) => openingLot), [...LATIGO_LOTS]);
  for (const lot of LATIGO_LOTS) {
    const { apron } = LATIGO_FRONTAGE.lots[lot.use];
    for (let u = -lot.width / 2; u <= lot.width / 2; u += 0.25) {
      const { x, z } = openingFrontPoint(lot, u, apron);
      assert.ok(!onAnyRoad(world.index, x, z, 0.6), lot.use);
      assert.equal(groundHeight(world, x, z), 0, lot.use);
    }
  }
  for (let at = 470; at <= 710; at++) {
    const point = roadPointAt(road, at);
    for (const lateral of [-3.6, 0, 3.6]) {
      const x = point.x + lateral * point.nx, z = point.z + lateral * point.nz;
      assert.ok(opening.every((lot) => x < lot.minX - 1.2 || x > lot.maxX + 1.2 || z < lot.minZ - 1.2 || z > lot.maxZ + 1.2));
    }
  }
  assert.ok(opening.every((lot) => garage.x < lot.minX - 12 || garage.x > lot.maxX + 12 || garage.z < lot.minZ - 12 || garage.z > lot.maxZ + 12));
});

test('customers, service staff and residents stay in their own forecourt', () => {
  for (const visitor of LATIGO_VISITORS) {
    const lot = LATIGO_LOTS.find(({ use }) => use === visitor.use);
    assert.ok(lot);
    for (let step = 0; step <= 12; step++) {
      const t = step / 12;
      const u = visitor.from[0] + (visitor.to[0] - visitor.from[0]) * t;
      const depth = visitor.from[1] + (visitor.to[1] - visitor.from[1]) * t;
      const { x, z } = openingFrontPoint(lot, u, depth);
      assert.ok(Math.abs(u) < lot.width / 2 && depth > 0 && depth < LATIGO_FRONTAGE.lots[lot.use].apron);
      assert.ok(!onAnyRoad(world.index, x, z, 1.1), visitor.use);
    }
  }
});
