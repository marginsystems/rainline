import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, shoreAt } from '../../../sim/world/world.ts';
import { publicBeachAccess } from './beachfront.ts';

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
