import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { buildLifting, type LiftStep } from './lifting.ts';

const made = (): THREE.BufferGeometry => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0, 1, 1, 0, 0, 1, 4, 1, 1, 4], 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  return geometry;
};
const full = [2, 2, 4, 4], sunk = [0, 1, 0, 1], along = [0, 0, 0.5, 0.5].map((climb) => ({ tx: 0, tz: 1, fall: 0, climb }));
const still = (into: LiftStep): void => { Object.assign(into, { share: 1, swing: 0, out: 1, tilt: 0, lean: 0 }); };

test('each block is carried up by its own share, and its walls come out of it', () => {
  const geometry = made(), { update } = buildLifting(geometry, [2, 2], { full, sunk, along }, 3), position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  assert.deepEqual([0, 1, 2, 3].map((k) => position.getY(k)), [3, 3, 5, 5]);
  assert.ok(update((block, into) => Object.assign(into, block === 0 ? { share: 0.5, swing: 0.25, out: 0.5 } : { share: 0, swing: 0, out: 1 })));
  assert.deepEqual([0, 1, 2, 3].map((k) => position.getY(k)), [2.25, 1.75, 1, 1]);
  assert.ok(Math.abs(normal.getY(2) - 1) < 1e-6);
  update((_, into) => still(into));
  const slope = -normal.getZ(2) / normal.getY(2);
  assert.ok(Math.abs(slope - 0.5) < 1e-6 && Math.abs(Math.hypot(normal.getX(2), normal.getY(2), normal.getZ(2)) - 1) < 1e-6, `${slope}`);
});

test('a tilted block turns about its middle, and its surface turns with it', () => {
  const geometry = made(), { update } = buildLifting(geometry, [4], { full: [0, 0, 0, 0], arm: [-2, -2, 2, 2], side: [0, 1, 0, 1], along }, 3), position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  assert.deepEqual([0, 1, 2, 3].map((k) => position.getY(k)), [1, 1, 1, 1]);
  assert.ok(update((_, into) => { still(into); into.tilt = 0.25; }));
  assert.deepEqual([0, 1, 2, 3].map((k) => position.getY(k)), [0.5, 0.5, 1.5, 1.5]);
  assert.ok(Math.abs(-normal.getZ(0) / normal.getY(0) - 0.25) < 1e-6);
  assert.ok(update((_, into) => { still(into); into.lean = 0.5; }));
  assert.deepEqual([0, 1, 2, 3].map((k) => position.getY(k)), [1, 1.5, 1, 1.5]);
  assert.ok(Math.abs(-normal.getX(0) / normal.getY(0) - 0.5) < 1e-6 && Math.abs(normal.getZ(0)) < 1e-6);
});

test('only the blocks that moved are sent to the graphics card again', () => {
  const geometry = made(), { update } = buildLifting(geometry, [2, 2], { full }, 3), position = geometry.getAttribute('position');
  assert.ok(position instanceof THREE.BufferAttribute);
  const before = position.version;
  assert.equal(update((_, into) => still(into)), false);
  assert.equal(position.version, before);
  assert.ok(update((block, into) => { still(into); if (block === 1) into.share = 0.5; }));
  assert.deepEqual(position.updateRanges, [{ start: 6, count: 6 }]);
  assert.equal(position.version, before + 1);
  assert.ok(update((block, into) => { still(into); into.share = block === 1 ? 0.5 : 0.75; }));
  assert.deepEqual(position.updateRanges, [{ start: 6, count: 6 }, { start: 0, count: 6 }], 'a block that settled out of sight still waits for the next drawing');
});

test('the bounding ball leaves room for the highest swing, and a wrong count is refused', () => {
  const geometry = made();
  buildLifting(geometry, [2, 2], { full }, 3);
  assert.ok((geometry.boundingSphere?.radius ?? 0) > 5);
  assert.throws(() => buildLifting(made(), [2, 1], { full }, 3), RangeError);
});
