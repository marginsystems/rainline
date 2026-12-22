import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { hullGeometry } from './harbour.ts';

test('a boat faces outward on every side, with its deck up', () => {
  const hull = hullGeometry(), position = hull.getAttribute('position'), triangle = new THREE.Triangle(), face = new THREE.Vector3(), middle = new THREE.Vector3(), away = new THREE.Vector3();
  let outward = 0, inward = 0, decks = 0;
  for (let i = 0; i < position.count; i += 3) {
    triangle.setFromAttributeAndIndices(position, i, i + 1, i + 2);
    const area = triangle.getArea();
    if (area < 1e-6) continue;
    triangle.getNormal(face);
    triangle.getMidpoint(middle);
    if (Math.abs(face.y) > 0.9 && middle.y > 0.12 && middle.y < 0.21) decks += Math.sign(face.y) * area;
    if (middle.y > 0.12 || Math.abs(middle.z) > 0.45) continue;
    if (away.set(middle.x, 0, 0).dot(face) > 0) outward++;
    else inward++;
  }
  assert.ok(outward > 20 && inward === 0, `${outward} ${inward}`);
  assert.ok(decks > 0, String(decks));
});
