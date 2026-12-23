import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { screenBounds, type Corner } from './screen-bounds.ts';

const LOW: Corner = [-1.12, 0.1, -2.34], HIGH: Corner = [1.12, 1.78, 2.34], GRID = 8;
const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600);
camera.position.y = 1.5;
camera.updateMatrixWorld();

function box(x: number, z: number, turn = 0): { clip: THREE.Matrix4; bounds: THREE.Vector4; seen: boolean } {
  const clip = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z));
  const bounds = new THREE.Vector4();
  return { clip, bounds, seen: screenBounds(clip, LOW, HIGH, bounds) };
}

test('every part of a box that shows on screen lies inside its bounds, wherever the box stands', () => {
  const point = new THREE.Vector4(), along = (axis: 0 | 1 | 2, step: number): number => LOW[axis] + (HIGH[axis] - LOW[axis]) * step / GRID;
  let shown = 0;
  for (const x of [-6, -2.4, -0.4, 0, 2.4, 6]) for (const z of [-30, -6, -2, 0, 1.5, 6]) for (const turn of [0, 0.6, 2.2]) {
    const { clip, bounds, seen } = box(x, z, turn);
    for (let i = 0; i <= GRID; i++) for (let j = 0; j <= GRID; j++) for (let k = 0; k <= GRID; k++) {
      point.set(along(0, i), along(1, j), along(2, k), 1).applyMatrix4(clip);
      const u = point.x / point.w * 0.5 + 0.5, v = point.y / point.w * 0.5 + 0.5;
      if (point.w < camera.near || u < 0 || u > 1 || v < 0 || v > 1) continue;
      shown++;
      assert.ok(seen && u >= bounds.x && u <= bounds.z && v >= bounds.y && v <= bounds.w, `${x} ${z} ${turn}: ${u} ${v} outside ${bounds.toArray()}`);
    }
  }
  assert.ok(shown > 5000, `${shown}`);
});

test('a box beside the camera keeps to its own side of the picture', () => {
  const right = box(2.6, 0), left = box(-2.6, 0);
  assert.ok(right.seen && right.bounds.x > 0.7 && right.bounds.z >= 1, `${right.bounds.toArray()}`);
  assert.ok(left.seen && left.bounds.z < 0.3 && left.bounds.x <= 0, `${left.bounds.toArray()}`);
});

test('a box around the camera covers the whole picture', () => {
  const { bounds, seen } = box(0, 0);
  assert.ok(seen && bounds.x <= 0 && bounds.y <= 0 && bounds.z >= 1 && bounds.w >= 1, `${bounds.toArray()}`);
});

test('a box behind the camera or out to the side is not on screen', () => {
  for (const [x, z] of [[0, 8], [2.6, 3], [-40, -6], [40, -6]] as const) assert.equal(box(x, z).seen, false, `${x} ${z}`);
});
