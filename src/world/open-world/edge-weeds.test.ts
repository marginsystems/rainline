import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { chunkWeeds, EDGE_WEEDS, planEdgeWeeds, weedCardGeometry } from './edge-weeds.ts';

const world = buildWorld(MALIBU);
const weeds = planEdgeWeeds(world);

test('weeds grow along sidewalk edges, slab joints and the curb line', () => {
  const counts = new Map<string, number>();
  for (const weed of weeds) counts.set(weed.spot, (counts.get(weed.spot) ?? 0) + 1);
  assert.ok((counts.get('edge') ?? 0) > 5000);
  assert.ok((counts.get('joint') ?? 0) > 50);
  assert.ok((counts.get('gutter') ?? 0) > 200);
});

test('weeds stay off buildings and lamp posts', () => {
  for (const weed of weeds) {
    assert.ok(!world.blocks.some((block) => weed.x > block.minX && weed.x < block.maxX && weed.z > block.minZ && weed.z < block.maxZ));
    assert.ok(!world.lampPosts.some((lamp) => Math.hypot(lamp.x - weed.x, lamp.z - weed.z) < EDGE_WEEDS.lampClearance));
    assert.ok(weed.scale > 0 && weed.scale <= EDGE_WEEDS.edgeScale[1]);
  }
});

test('each card samples only its own atlas cell', () => {
  for (let variant = 0; variant < EDGE_WEEDS.columns * EDGE_WEEDS.rows; variant++) {
    const uv = weedCardGeometry(variant).getAttribute('uv');
    const column = variant % EDGE_WEEDS.columns, row = EDGE_WEEDS.rows - 1 - Math.floor(variant / EDGE_WEEDS.columns);
    for (let i = 0; i < uv.count; i++) {
      assert.ok(uv.getX(i) >= column / EDGE_WEEDS.columns - 1e-9 && uv.getX(i) <= (column + 1) / EDGE_WEEDS.columns + 1e-9);
      assert.ok(uv.getY(i) >= row / EDGE_WEEDS.rows - 1e-9 && uv.getY(i) <= (row + 1) / EDGE_WEEDS.rows + 1e-9);
    }
  }
});

test('chunks group one variant per cell and the atlas ships', () => {
  const cellOf = (weed: { x: number; z: number }): string => `${Math.floor(weed.x / EDGE_WEEDS.chunkMetres)},${Math.floor(weed.z / EDGE_WEEDS.chunkMetres)}`;
  const chunks = [...chunkWeeds(weeds).values()];
  assert.equal(chunks.reduce((sum, members) => sum + members.length, 0), weeds.length);
  for (const members of chunks) {
    const first = members[0];
    assert.ok(first);
    assert.ok(members.every((weed) => weed.variant === first.variant && cellOf(weed) === cellOf(first)));
  }
  assert.ok(new Set(chunks.map((members) => members[0] && cellOf(members[0]))).size > 1);
  assert.ok(existsSync(new URL(`../../../public/${EDGE_WEEDS.url}`, import.meta.url)));
});
