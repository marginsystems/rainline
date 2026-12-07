import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, sandStartAt, shoreAt } from '../../../sim/world/world.ts';
import { sandSurfaceHeight } from './kelp-wrack.ts';
import { barrelMatrix, planTrashBarrels, TRASH_BARRELS } from './trash-barrels.ts';

const world = buildWorld(MALIBU);
const barrels = planTrashBarrels(world);

test('barrels stand at the back of open beaches, clear of roads, houses and the swash', () => {
  assert.ok(barrels.length > 20);
  for (const barrel of barrels) {
    const verge = sandStartAt(world, barrel.x), shore = shoreAt(world.map, barrel.x);
    assert.ok(barrel.z < shore - TRASH_BARRELS.swash);
    assert.ok(barrel.z - verge < TRASH_BARRELS.fromVerge[1] + TRASH_BARRELS.pairGap[1] + 1e-6);
    assert.equal(onAnyRoad(world.index, barrel.x, barrel.z, TRASH_BARRELS.roadMargin), null);
    assert.ok(!world.blocks.some((block) => barrel.x > block.minX - TRASH_BARRELS.houseClearance && barrel.x < block.maxX + TRASH_BARRELS.houseClearance && block.maxZ > verge - TRASH_BARRELS.houseClearance && block.minZ < shore));
    assert.ok(Math.abs(barrel.y + TRASH_BARRELS.sink - sandSurfaceHeight(world, barrel.x, barrel.z)) < 1e-9);
  }
});

test('paired barrels sit side by side without touching', () => {
  for (const [index, barrel] of barrels.entries()) {
    for (const other of barrels.slice(index + 1)) {
      assert.ok(Math.hypot(other.x - barrel.x, other.z - barrel.z) > TRASH_BARRELS.radius * 2);
    }
  }
  const paired = barrels.filter((barrel) => barrels.some((other) => other !== barrel && Math.hypot(other.x - barrel.x, other.z - barrel.z) <= TRASH_BARRELS.pairGap[1] + 1e-6));
  assert.ok(paired.length > 0 && paired.length < barrels.length);
});

test('barrels settle into the sand with only a slight lean', () => {
  for (const barrel of barrels) {
    const up = new THREE.Vector3(0, 1, 0).transformDirection(barrelMatrix(barrel));
    assert.ok(up.y > Math.cos(TRASH_BARRELS.lean * Math.SQRT2) - 1e-9);
    assert.ok(barrel.tint >= TRASH_BARRELS.tint[0] && barrel.tint <= TRASH_BARRELS.tint[1]);
  }
  assert.ok(existsSync(`public/${TRASH_BARRELS.url}`));
  assert.ok(existsSync(`public/${TRASH_BARRELS.shadowUrl}`));
});
