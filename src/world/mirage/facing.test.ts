import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { beside, coneOf, createStepper, faces, FACING, sweeps } from './facing.ts';

const north = { x: 0, z: 0, yaw: 0, detail: 1 }, cone = coneOf(north);

function cameraAt(x: number, z: number, toX: number, toZ: number, fov = 62): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.1, 2000);
  camera.position.set(x, 2.4, z);
  camera.lookAt(toX, 0.8, toZ);
  camera.updateMatrixWorld(true);
  return camera;
}

test('the wide view starts behind the car and tells how far outside a thing stands', () => {
  assert.ok(beside(cone, 0, 80) < 0);
  assert.ok(beside(cone, 120, 60) < 0);
  assert.ok(beside(cone, 0, -FACING.behind + 1) < 0);
  assert.ok(beside(cone, 0, -80) > 0);
  assert.ok(Math.abs(beside(cone, 200, -FACING.behind) - 200 * Math.cos(FACING.half)) < 1e-9);
  assert.ok(beside(coneOf({ ...north, yaw: Math.PI / 2 }), 80, 0) < 0);
  assert.ok(beside(coneOf({ ...north, yaw: Math.PI / 2 }), -80, 0) > 0);
});

test('a shadow counts when any part of it lies in the view', () => {
  assert.equal(sweeps(cone, 0, -60, 0, 80, 2), true);
  assert.equal(sweeps(cone, 0, -60, 0, -80, 2), false);
  assert.equal(sweeps(cone, 60, -30, -120, 0, 2), false);
  assert.equal(sweeps(cone, 60, -8, -120, 0, 2), true);
  assert.equal(sweeps(cone, 60, -8, 120, 0, 2), false);
});

test('the chase and the cabin camera lie inside the wide view, a look back and the mirror do not', () => {
  assert.equal(faces(cone, cameraAt(0, -7, 0, 20)), true);
  assert.equal(faces(cone, cameraAt(0.4, 0, 4, 20, 75)), true);
  assert.equal(faces(cone, cameraAt(0, 0, 0, -20)), false);
  assert.equal(faces(cone, cameraAt(0, 0, 20, 2)), false);
  assert.equal(faces(cone, cameraAt(0, -40, 0, 20)), false);
});

test('lists with different phases are not sorted in the same frame', () => {
  const early = createStepper(4, 0.5), late = createStepper(4);
  assert.deepEqual([0, 1.9, 2.1, 3.9, 4.1, 6, 6.2, 8.3].map((z) => early({ ...north, z })), [true, false, true, false, false, false, true, false]);
  assert.deepEqual([0, 1.9, 2.1, 3.9, 4.1, 6, 6.2, 8.3].map((z) => late({ ...north, z })), [true, false, false, false, true, false, false, true]);
  assert.equal(late({ ...north, z: 8.3 }, true), true);
});

test('after a jump the lists are sorted in different frames again', () => {
  const lists = [createStepper(4, 0.5), createStepper(4)], walk = (from: number): boolean[][] => [0, 1, 2.1, 3, 4.1].map((z) => lists.map((stepped) => stepped({ ...north, z: from + z })));
  for (const from of [0, 4.1 + 4 + FACING.jump + 0.1, 500]) assert.deepEqual(walk(from), [[true, true], [false, false], [true, false], [false, false], [false, true]]);
});

test('a phase moves the sorting of a list and adds none, also when each frame covers metres', () => {
  for (const metres of [1.7, 6, 24]) for (const frame of [0.8, 4, FACING.jump]) {
    const [early, late] = [createStepper(metres, 0.5), createStepper(metres)].map((stepped) => Array.from({ length: 600 }, (_, i) => stepped({ ...north, z: i * frame })).filter(Boolean).length);
    assert.ok(Math.abs((early ?? 0) - (late ?? 0)) <= 1, `${metres} m list, ${frame} m a frame: ${early} and ${late}`);
  }
});

test('detail is chosen again only after a move or a turn', () => {
  const stepped = createStepper(5);
  assert.equal(stepped(north), true);
  assert.equal(stepped({ x: 1, z: 1, yaw: 0.02, detail: 1 }), false);
  assert.equal(stepped({ x: 0, z: 6, yaw: 0, detail: 1 }), true);
  assert.equal(stepped({ x: 0, z: 6, yaw: FACING.turn * 1.5, detail: 1 }), true);
  assert.equal(stepped({ x: 0, z: 6, yaw: FACING.turn * 1.5 + Math.PI * 2, detail: 1 }), false);
});

test('a slower machine picks again at once', () => {
  const slow = { ...north, detail: 0.5 }, stepped = createStepper(5);
  assert.equal(stepped(north), true);
  assert.equal(stepped(slow), true);
  assert.equal(stepped(slow), false);
});
