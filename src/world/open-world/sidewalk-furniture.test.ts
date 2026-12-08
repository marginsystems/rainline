import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { nearestRoad } from '../../../sim/world/roads.ts';
import { STREET_CROSSING, TOWN } from '../../../sim/world/town.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { furnitureShadowGeometry, planSidewalkFurniture, SIDEWALK_FURNITURE, walkHeight } from './sidewalk-furniture.ts';
import { garageApronDistance, STREET_EDGE } from './town-curbs.ts';

const world = buildWorld(MALIBU);
const items = planSidewalkFurniture(world);

test('benches and news racks line the town sidewalks', () => {
  assert.ok(items.filter((item) => item.kind === 'bench').length > 40);
  assert.ok(items.filter((item) => item.kind === 'racks').length > 30);
});

test('furniture stands on a street sidewalk, clear of lamps, driveways and buildings', () => {
  for (const item of items) {
    const spec = SIDEWALK_FURNITURE.kinds[item.kind];
    const hit = nearestRoad(world.index, item.x, item.z, 20);
    assert.ok(hit);
    assert.equal(hit.road.kind, 'street');
    assert.ok(Math.abs(Math.abs(hit.lateral) - hit.road.halfWidth - spec.fromCurb) < 0.05);
    assert.ok(world.lampPosts.every((lamp) => Math.hypot(lamp.x - item.x, lamp.z - item.z) >= SIDEWALK_FURNITURE.lampClearance));
    assert.ok(world.garages.every((garage) => garageApronDistance(garage, item.x, item.z) >= SIDEWALK_FURNITURE.drivewayClearance));
    assert.ok(!world.blocks.some((block) => item.x > block.minX && item.x < block.maxX && item.z > block.minZ && item.z < block.maxZ));
  }
});

test('benches face the road and racks face the sidewalk', () => {
  for (const item of items) {
    const hit = nearestRoad(world.index, item.x, item.z, 20);
    assert.ok(hit);
    const outward = Math.sign(hit.lateral);
    const sample = hit.road.samples[hit.index];
    assert.ok(sample);
    const facing = Math.sin(item.yaw) * sample.nx + Math.cos(item.yaw) * sample.nz;
    assert.ok(facing * outward * (item.kind === 'bench' ? -1 : 1) > 0.95);
  }
});

test('the sidewalk falls from the curb toward the grass shoulder', () => {
  assert.equal(walkHeight(0.5), STREET_CROSSING.walkY);
  assert.ok(Math.abs(walkHeight(TOWN.sidewalkWidth - STREET_EDGE.grassShoulder) - (TOWN.curbHeight - STREET_EDGE.backfall)) < 1e-9);
});

test('each furniture shadow samples its own strip', () => {
  for (let variant = 0; variant < SIDEWALK_FURNITURE.variants; variant++) {
    const uv = furnitureShadowGeometry(variant).getAttribute('uv');
    for (let i = 0; i < uv.count; i++) assert.ok(uv.getX(i) >= variant / SIDEWALK_FURNITURE.variants && uv.getX(i) <= (variant + 1) / SIDEWALK_FURNITURE.variants);
  }
});

test('furniture assets ship with the build', () => {
  assert.ok(existsSync(`public/${SIDEWALK_FURNITURE.url}`));
  assert.ok(existsSync(`public/${SIDEWALK_FURNITURE.shadowUrl}`));
});
