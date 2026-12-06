import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lodNearWeight } from '../render/lod-fade.ts';
import { BROADLEAF_KINDS, foliageEnd, foliageSides, PINES, TREES, treeKinds } from './trees.ts';

const sizeOf = (geometry: { computeBoundingBox(): void; boundingBox: { min: { x: number; y: number }; max: { x: number; y: number } } | null }): { height: number; width: number; floor: number } => {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box) throw new Error('tree has no bounds');
  return { height: box.max.y - box.min.y, width: box.max.x - box.min.x, floor: box.min.y };
};

test('the forest has several distinct tree shapes with their own silhouettes', () => {
  const kinds = treeKinds(19);
  assert.equal(kinds.length, PINES.length + BROADLEAF_KINDS);
  const sizes = kinds.map((kind) => {
    const size = sizeOf(kind.foliage);
    return `${size.height.toFixed(1)}x${size.width.toFixed(1)}`;
  });
  assert.equal(new Set(sizes).size, kinds.length, sizes.join(' '));
});

test('every tree has a trunk on the ground and textured, shaded foliage light enough to instance by the hundred', () => {
  for (const kind of treeKinds(19)) {
    assert.ok(sizeOf(kind.trunk).floor <= 0.01);
    for (const geometry of [kind.trunk, kind.foliage]) {
      const count = geometry.getAttribute('position').count;
      assert.equal(geometry.getAttribute('color').count, count);
      assert.equal(geometry.getAttribute('uv').count, count);
      assert.equal(geometry.getAttribute('normal').count, count);
    }
    const triangles = ((kind.trunk.index?.count ?? 0) + (kind.foliage.index?.count ?? 0)) / 3;
    assert.ok(triangles < 900, `${triangles} triangles`);
  }
});

test('foliage sits above the bare trunk and its shading normals point outward or up, never into the ground', () => {
  for (const kind of treeKinds(19)) {
    const normal = kind.foliage.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) assert.ok(normal.getY(i) > 0, `normal ${i} points down`);
    assert.ok(sizeOf(kind.foliage).floor > -1.5);
  }
});

test('distant crowns use about half the triangles while keeping the upper canopy', () => {
  for (const tree of treeKinds(19)) {
    const { foliage, distantFoliage } = tree;
    const nearIndices = foliage.index?.count ?? 0;
    const farIndices = distantFoliage.index?.count ?? 0;
    assert.ok(farIndices > 0 && farIndices <= nearIndices * 0.64);
    assert.ok(sizeOf(distantFoliage).height >= sizeOf(foliage).height * 0.79);
  }
});

test('the same seed grows the same forest', () => {
  const a = treeKinds(5)[0]?.foliage.getAttribute('position').array, b = treeKinds(5)[0]?.foliage.getAttribute('position').array;
  assert.deepEqual(a, b);
});

test('crowns crossfade around the old switch distance and both looks are drawn wherever the fade shows them', () => {
  const detail = 112;
  const end = foliageEnd(detail);
  const range = { start: end - TREES.detailFadeMetres, end };
  assert.equal(lodNearWeight(detail, range), 0.5);
  for (let distance = 0; distance < 400; distance += 0.5) {
    for (let moved = 0; moved <= TREES.detailRefreshMetres; moved += TREES.detailRefreshMetres / 2) {
      const sides = foliageSides(distance, end);
      const later = distance + moved, earlier = Math.max(0, distance - moved);
      for (const seen of [later, earlier]) {
        const weight = lodNearWeight(seen, range);
        if (weight > 0) assert.ok(sides.near, `near missing at ${distance} m seen from ${seen} m`);
        if (weight < 1) assert.ok(sides.far, `far missing at ${distance} m seen from ${seen} m`);
      }
    }
  }
  assert.deepEqual(foliageSides(30, end), { near: true, far: false });
  assert.deepEqual(foliageSides(300, end), { near: false, far: true });
});

test('while the fade end glides between tiers both looks are uploaded across the whole glide', () => {
  const low = foliageEnd(92), high = foliageEnd(112);
  for (let distance = 0; distance < 300; distance += 0.5) {
    const sides = foliageSides(distance, low, high);
    for (let end = low; end <= high; end += 1) {
      const weight = lodNearWeight(distance, { start: end - TREES.detailFadeMetres, end });
      if (weight > 0) assert.ok(sides.near, `near missing at ${distance} m with the end at ${end} m`);
      if (weight < 1) assert.ok(sides.far, `far missing at ${distance} m with the end at ${end} m`);
    }
  }
});

test('with no detail range every crown stays distant', () => {
  for (const distance of [0, 5, 50]) assert.deepEqual(foliageSides(distance, foliageEnd(0)), { near: false, far: true });
});
