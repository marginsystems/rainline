import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seededRandom } from '../random.ts';
import { roofline, ROOFLINE, type RooflineBlock } from './town-roofline.ts';

const blocks: RooflineBlock[] = [];
for (const kind of ['shop', 'office', 'tower', 'warehouse'] as const) {
  for (const face of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    for (const [width, depth] of [[20, 16], [63, 42], [16, 30]] as const) blocks.push({ kind, x: 40, z: -25, width, depth, height: 12, face, tint: 0xd9b8a0 });
  }
}

test('every flat roof gets a parapet around its edge', () => {
  for (const [i, block] of blocks.entries()) {
    const parts = roofline(seededRandom(i + 1), block);
    const rims = parts.filter((part) => part.kind === 'wall' && part.y > block.height && part.y < block.height + ROOFLINE.parapet[1] + ROOFLINE.capHeight);
    assert.ok(rims.length >= 8, `${block.kind} has ${rims.length} parapet pieces`);
  }
});

test('roof pieces stay over the building footprint', () => {
  for (const [i, block] of blocks.entries()) {
    for (const part of roofline(seededRandom(i + 7), block)) {
      const reachX = Math.abs(Math.cos(part.yaw)) * part.size[0] / 2 + Math.abs(Math.sin(part.yaw)) * part.size[2] / 2;
      const reachZ = Math.abs(Math.sin(part.yaw)) * part.size[0] / 2 + Math.abs(Math.cos(part.yaw)) * part.size[2] / 2;
      const slack = ROOFLINE.capOverhang;
      assert.ok(Math.abs(part.x - block.x) + reachX <= block.width / 2 + slack + 1e-6, `${block.kind} part pokes out in x`);
      assert.ok(Math.abs(part.z - block.z) + reachZ <= block.depth / 2 + slack + 1e-6, `${block.kind} part pokes out in z`);
      assert.ok(part.y - part.size[1] / 2 >= block.height - 1e-6, `${block.kind} part sinks into the roof`);
    }
  }
});

test('roofs vary: some get a stepped top floor, some do not', () => {
  const big: RooflineBlock = { kind: 'office', x: 0, z: 0, width: 40, depth: 30, height: 14, face: 0, tint: 0xb4bec4 };
  const tops = Array.from({ length: 30 }, (_, seed) => roofline(seededRandom(seed + 1), big)
    .some((part) => part.kind === 'glass' && part.y > big.height));
  assert.ok(tops.some(Boolean) && tops.some((stepped) => !stepped));
});
