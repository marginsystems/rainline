import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { STREET_TREES } from './town-trees.ts';
import { crownRadius, TREE_CONTACT, treeContactGeometry } from './tree-contact.ts';

test('street crowns stay capped and hill oaks follow their canopy', () => {
  assert.equal(crownRadius({ x: 0, y: 0, z: 0, size: 1.5 }), STREET_TREES.maxCanopyRadius);
  assert.equal(crownRadius({ x: 0, y: 0, z: 0, size: 1, canopyRadius: 2.5 }), 2.5);
  const tiny = { x: 0, y: 0, z: 0, size: 0.05, canopyRadius: 9 };
  assert.ok(crownRadius(tiny) < 1);
});

test('each shadow drapes over the ground it lies on and spans the crown reach', () => {
  const slope = (x: number, z: number): number => 0.3 * x + 0.1 * z + 5;
  const geometry = treeContactGeometry([{ x: 10, z: -4, radius: 3, ground: slope }, { x: 0, z: 0, radius: 1, ground: () => 0.15 }]);
  const positions = geometry.getAttribute('position');
  const perTree = (TREE_CONTACT.grid + 1) ** 2;
  assert.equal(positions.count, perTree * 2);
  let minX = Infinity, maxX = -Infinity;
  for (let i = 0; i < perTree; i++) {
    const x = positions.getX(i), z = positions.getZ(i);
    assert.ok(Math.abs(positions.getY(i) - slope(x, z) - TREE_CONTACT.lift) < 1e-4);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
  }
  assert.ok(Math.abs(maxX - minX - 2 * 3 * TREE_CONTACT.reach) < 1e-4);
  const normals = geometry.getAttribute('normal');
  for (let i = perTree; i < perTree * 2; i++) {
    assert.ok(Math.abs(positions.getY(i) - 0.15 - TREE_CONTACT.lift) < 1e-6);
    assert.ok(normals.getY(i) > 0.99);
  }
  assert.ok(existsSync(`public/${TREE_CONTACT.url}`));
});
