import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, sandStartAt, shoreAt } from '../../../sim/world/world.ts';
import { sandSurfaceHeight } from './kelp-wrack.ts';
import { LIFEGUARD_TOWERS, planLifeguardTowers, shadowMatrix, towerMatrix } from './lifeguard-towers.ts';

const world = buildWorld(MALIBU);
const towers = planLifeguardTowers(world);

test('towers stand spaced out along the dry beach, facing the sea', () => {
  assert.ok(towers.length >= 4);
  for (const [index, tower] of towers.entries()) {
    const shore = shoreAt(world.map, tower.x);
    assert.ok(tower.z > sandStartAt(world, tower.x) && shore - tower.z >= LIFEGUARD_TOWERS.fromShore[1] - 1e-6);
    assert.equal(onAnyRoad(world.index, tower.x, tower.z, LIFEGUARD_TOWERS.roadMargin), null);
    assert.ok(Math.abs(tower.yaw) <= LIFEGUARD_TOWERS.yawJitter);
    assert.ok(Math.abs(tower.y - sandSurfaceHeight(world, tower.x, tower.z) + LIFEGUARD_TOWERS.sink) < 1e-9);
    const next = towers[index + 1];
    if (next) assert.ok(next.x - tower.x > LIFEGUARD_TOWERS.spacing - 2 * LIFEGUARD_TOWERS.jitter);
  }
});

test('the deck front looks out to sea and the baked shadow sits under the ramp side', () => {
  for (const tower of towers) {
    const front = new THREE.Vector3(0, 0, 1).transformDirection(towerMatrix(tower));
    assert.ok(front.z > Math.cos(LIFEGUARD_TOWERS.yawJitter) - 1e-9);
    const centre = new THREE.Vector3().setFromMatrixPosition(shadowMatrix(world, tower));
    const local = centre.clone().sub(new THREE.Vector3(tower.x, centre.y, tower.z)).applyAxisAngle(new THREE.Vector3(0, 1, 0), -tower.yaw);
    assert.ok(Math.abs(local.x - LIFEGUARD_TOWERS.shadowOffset) < 1e-9 && Math.abs(local.z) < 1e-9);
  }
  assert.ok(existsSync(`public/${LIFEGUARD_TOWERS.url}`) && existsSync(`public/${LIFEGUARD_TOWERS.shadowUrl}`));
});
