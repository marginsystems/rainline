import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { nearestRoad } from '../../../sim/world/roads.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { castingGeometry, planStreetCastings, STREET_CASTINGS } from './street-castings.ts';

const world = buildWorld(MALIBU);
const castings = planStreetCastings(world);

test('every kind of casting is set into the town streets', () => {
  for (const kind of ['sewer', 'storm', 'grate', 'valve'] as const) assert.ok(castings.filter((casting) => casting.kind === kind).length > 4, kind);
});

test('castings lie wholly inside a street and clear of crossings and buildings', () => {
  for (const casting of castings) {
    const hit = nearestRoad(world.index, casting.x, casting.z, 20);
    assert.ok(hit, `${casting.kind} at ${casting.x},${casting.z}`);
    assert.equal(hit.road.kind, 'street');
    assert.ok(Math.abs(hit.lateral) + STREET_CASTINGS.tiles[casting.kind].footprint < hit.road.halfWidth + 1e-6);
    assert.ok(!world.blocks.some((block) => casting.x > block.minX && casting.x < block.maxX && casting.z > block.minZ && casting.z < block.maxZ));
  }
});

test('each tile samples only its own quarter of the atlas', () => {
  for (const kind of ['sewer', 'storm', 'grate', 'valve'] as const) {
    const uv = castingGeometry(kind).getAttribute('uv');
    const [column, row] = STREET_CASTINGS.tiles[kind].slot;
    for (let i = 0; i < uv.count; i++) {
      assert.ok(uv.getX(i) >= column / 2 && uv.getX(i) <= (column + 1) / 2);
      assert.ok(uv.getY(i) >= row / 2 && uv.getY(i) <= (row + 1) / 2);
    }
  }
});

test('casting textures ship with the build', () => {
  assert.ok(existsSync(`public/${STREET_CASTINGS.colourUrl}`));
  assert.ok(existsSync(`public/${STREET_CASTINGS.normalUrl}`));
});
