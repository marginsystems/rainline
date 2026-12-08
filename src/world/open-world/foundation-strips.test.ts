import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { FOUNDATION_STRIPS, foundationGeometries, planFoundationStrips, stripGroundOpen, stripUv } from './foundation-strips.ts';

const world = buildWorld(MALIBU);
const runs = planFoundationStrips(world);

test('strips hug building faces and mix gravel with mulch', () => {
  assert.ok(runs.length > 200);
  const variants = new Set(runs.map((run) => run.variant));
  assert.deepEqual([...variants].sort(), [0, 1]);
  for (const run of runs) {
    const onFace = world.blocks.some((block) =>
      (run.nz !== 0 && Math.abs(run.az - (run.nz < 0 ? block.minZ : block.maxZ)) < 1e-6 && run.ax >= block.minX - FOUNDATION_STRIPS.width - 1e-6 && run.ax <= block.maxX + FOUNDATION_STRIPS.width + 1e-6)
      || (run.nx !== 0 && Math.abs(run.ax - (run.nx < 0 ? block.minX : block.maxX)) < 1e-6 && run.az >= block.minZ - 1e-6 && run.az <= block.maxZ + 1e-6));
    assert.ok(onFace);
  }
});

test('strips stay off roads, sidewalks, sand and driveways', () => {
  for (const run of runs) {
    const x = (run.ax + run.bx) / 2 + run.nx * FOUNDATION_STRIPS.width / 2, z = (run.az + run.bz) / 2 + run.nz * FOUNDATION_STRIPS.width / 2;
    assert.ok(stripGroundOpen(world, x, z));
  }
});

test('strip UVs stay inside their atlas column and faces point up', () => {
  for (const variant of [0, 1]) {
    assert.ok(stripUv(variant, 0) > variant / FOUNDATION_STRIPS.variants);
    assert.ok(stripUv(variant, 1) < (variant + 1) / FOUNDATION_STRIPS.variants);
  }
  for (const geometry of foundationGeometries(runs)) {
    const position = geometry.getAttribute('position'), index = geometry.getIndex();
    assert.ok(index);
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const ux = position.getX(b) - position.getX(a), uz = position.getZ(b) - position.getZ(a);
      const vx = position.getX(c) - position.getX(a), vz = position.getZ(c) - position.getZ(a);
      assert.ok(uz * vx - ux * vz > 0);
    }
  }
  assert.ok(existsSync(new URL(`../../../public/${FOUNDATION_STRIPS.url}`, import.meta.url)));
});
