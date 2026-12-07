import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, sandStartAt, shoreAt } from '../../../sim/world/world.ts';
import { KELP_WRACK, kelpWrackGeometry, planKelpWrack, sandSurfaceHeight, WRACK_LINES } from './kelp-wrack.ts';

const world = buildWorld(MALIBU);
const clumps = planKelpWrack(world);

test('kelp lies in broken lines on the dry sand above the swash', () => {
  const slots = WRACK_LINES.length * (world.map.bounds.maxX - world.map.bounds.minX) / KELP_WRACK.stepMetres;
  assert.ok(clumps.length > slots * 0.2 && clumps.length < slots * 0.8);
  for (const clump of clumps) {
    const fromShore = shoreAt(world.map, clump.x) - clump.z;
    assert.ok(fromShore > Math.min(...WRACK_LINES.map((line) => line.offset - line.wobble)) - KELP_WRACK.jitter - 1e-6);
    assert.ok(clump.z > sandStartAt(world, clump.x) + KELP_WRACK.verge);
    assert.equal(onAnyRoad(world.index, clump.x, clump.z, KELP_WRACK.roadMargin), null);
    assert.ok(clump.variant >= 0 && clump.variant < KELP_WRACK.atlas[0] * KELP_WRACK.atlas[1]);
  }
});

test('the old, dried line sits further up the beach than the fresh one', () => {
  const [fresh, dried] = WRACK_LINES;
  assert.ok(fresh && dried && dried.offset > fresh.offset);
  assert.ok(dried.variants.includes(3) && !fresh.variants.includes(3));
});

test('every clump card lies on the sand, facing up', () => {
  const geometry = kelpWrackGeometry(world, clumps);
  const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal');
  assert.equal(positions.count, clumps.length * 4);
  for (let i = 0; i < positions.count; i++) {
    const ground = sandSurfaceHeight(world, positions.getX(i), positions.getZ(i));
    assert.ok(Math.abs(positions.getY(i) - ground - KELP_WRACK.lift) < 1e-3);
    assert.ok(normals.getY(i) > 0.9);
  }
});

test('the sand surface meets the sea at the shoreline', () => {
  const x = 120;
  assert.ok(Math.abs(sandSurfaceHeight(world, x, shoreAt(world.map, x)) - KELP_WRACK.seaLevel) < 1e-9);
  assert.ok(existsSync(`public/${KELP_WRACK.url}`));
});
