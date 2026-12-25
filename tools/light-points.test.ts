import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Solid } from '../src/world/mirage/solid.ts';
import { LIGHT_POINTS, lightPoints } from './light-points.ts';

test('pieces of one wall share the light where they meet, and round a corner each side keeps its own', () => {
  const flat = new Solid();
  for (const x of [0, 2]) flat.face([[x, 0, 0], [x + 2, 0, 0], [x + 2, 3, 0], [x, 3, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  assert.equal(flat.count, 12);
  assert.equal(lightPoints(flat.geometry()).first.length, 6);
  const corner = new Solid();
  corner.face([[0, 0, 0], [2, 0, 0], [2, 3, 0], [0, 3, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  corner.face([[2, 0, 0], [2, 0, -2], [2, 3, -2], [2, 3, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  assert.equal(lightPoints(corner.geometry()).first.length, 8);
});

test('two corners that miss each other by a rounding error share their light wherever they stand', () => {
  for (let step = 0; step < 90; step++) {
    const wall = new Solid(), x = 41 + step * 0.0005, miss = 0.000008;
    wall.face([[x - 2, 0, 0], [x - miss, 0, 0], [x - miss, 3, 0], [x - 2, 3, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    wall.face([[x + miss, 0, 0], [x + 2, 0, 0], [x + 2, 3, 0], [x + miss, 3, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    assert.equal(lightPoints(wall.geometry()).first.length, 6, `at ${x}`);
  }
  const apart = new Solid();
  for (const x of [0, 2 + LIGHT_POINTS.apart * 3]) apart.face([[x, 0, 0], [x + 2, 0, 0], [x + 2, 3, 0], [x, 3, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  assert.equal(lightPoints(apart.geometry()).first.length, 8);
});

test('every corner belongs to a point that lies where it lies', () => {
  const geometry = new THREE.SphereGeometry(3, 24, 16).toNonIndexed(), { of, first } = lightPoints(geometry), position = geometry.getAttribute('position'), a = new THREE.Vector3(), b = new THREE.Vector3();
  assert.equal(of.length, position.count);
  assert.ok(first.length < position.count / 4);
  of.forEach((point, i) => assert.ok(a.fromBufferAttribute(position, i).distanceTo(b.fromBufferAttribute(position, first[point] ?? -1)) < 0.004, `corner ${i}`));
});

test('a mesh that shares its corners already keeps them as they are', () => {
  const { of, first } = lightPoints(new THREE.BoxGeometry(1, 2, 3));
  assert.equal(first.length, 24);
  assert.deepEqual(of, first);
});
