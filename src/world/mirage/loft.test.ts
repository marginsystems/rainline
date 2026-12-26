import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { loft, type LoftEnd } from './loft.ts';

test('a loft shows its faces to the outside and closes its ends', () => {
  const end = (z: number): LoftEnd => ({ at: [0, 0, z], across: [1, 0, 0], outline: [[1, 0], [1, 2], [-1, 2], [-1, 0]] }), shape = loft(end(0), end(5), { colour: [1, 1, 1], caps: [true, true] });
  const position = shape.getAttribute('position'), normal = shape.getAttribute('normal'), index = shape.getIndex(), middle = new THREE.Vector3(0, 1, 2.5), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), way = new THREE.Vector3();
  assert.ok(index);
  let area = 0;
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i));
    b.fromBufferAttribute(position, index.getX(i + 1));
    c.fromBufferAttribute(position, index.getX(i + 2));
    const facing = b.clone().sub(a).cross(c.clone().sub(a)), size = facing.length() / 2;
    if (size < 1e-6) continue;
    area += size;
    way.fromBufferAttribute(normal, index.getX(i));
    assert.ok(facing.dot(way) > 0);
    assert.ok(a.clone().sub(middle).dot(way) > 0, `${a.toArray()} ${way.toArray()}`);
  }
  assert.ok(Math.abs(area - 2 * (2 * 2 + 2 * 5 + 2 * 5)) < 1e-6, `${area}`);
});
