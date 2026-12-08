import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { FACADE_STREAKS, planFacadeStreaks, streakGeometries, streakRoof } from './facade-streaks.ts';

const world = buildWorld(MALIBU);
const streaks = planFacadeStreaks(world);

test('streaks hang from the roofline of commercial blocks', () => {
  assert.ok(streaks.length > 1000);
  assert.deepEqual([...new Set(streaks.map((streak) => streak.variant))].sort(), [0, 1, 2, 3]);
  for (const streak of streaks) {
    const host = world.blocks.find((block) =>
      streak.x >= block.minX - 1 && streak.x <= block.maxX + 1 && streak.z >= block.minZ - 1 && streak.z <= block.maxZ + 1
      && Math.abs(streakRoof(block) - FACADE_STREAKS.topInset - streak.top) < 1e-6);
    assert.ok(host);
    assert.ok(streak.height > 0 && streak.height <= streak.width + 1e-9);
    assert.ok(streak.top - streak.height >= FACADE_STREAKS.groundClearance - 1e-9);
    assert.ok(streak.width >= 1 && streak.width <= FACADE_STREAKS.width[1]);
  }
});

test('streaks keep clear of the building corners', () => {
  for (const streak of streaks) {
    const host = world.blocks.find((block) => streak.x >= block.minX - 1 && streak.x <= block.maxX + 1 && streak.z >= block.minZ - 1 && streak.z <= block.maxZ + 1);
    assert.ok(host);
    const half = streak.width / 2;
    if (streak.tx !== 0) {
      assert.ok(streak.x - half >= host.minX + FACADE_STREAKS.cornerInset - 1e-6 && streak.x + half <= host.maxX - FACADE_STREAKS.cornerInset + 1e-6);
    } else {
      assert.ok(streak.z - half >= host.minZ + FACADE_STREAKS.cornerInset - 1e-6 && streak.z + half <= host.maxZ - FACADE_STREAKS.cornerInset + 1e-6);
    }
  }
});

test('quads face outward and sample one atlas column', () => {
  for (const geometry of streakGeometries(streaks)) {
    const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), uv = geometry.getAttribute('uv');
    const index = geometry.getIndex();
    assert.ok(index);
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const ux = position.getX(b) - position.getX(a), uy = position.getY(b) - position.getY(a), uz = position.getZ(b) - position.getZ(a);
      const vx = position.getX(c) - position.getX(a), vy = position.getY(c) - position.getY(a), vz = position.getZ(c) - position.getZ(a);
      const cx = uy * vz - uz * vy, cz = ux * vy - uy * vx;
      assert.ok(cx * normal.getX(a) + cz * normal.getZ(a) > 0);
    }
    for (let i = 0; i < uv.count; i += 4) {
      const us = [0, 1, 2, 3].map((k) => uv.getX(i + k));
      const column = Math.floor(Math.min(...us) * FACADE_STREAKS.variants + 1e-6);
      assert.ok(Math.abs(Math.max(...us) - Math.min(...us) - 1 / FACADE_STREAKS.variants) < 1e-6);
      assert.ok(column >= 0 && column < FACADE_STREAKS.variants);
    }
  }
});

test('the streak atlas ships', () => {
  assert.ok(existsSync(new URL(`../../../public/${FACADE_STREAKS.url}`, import.meta.url)));
});
