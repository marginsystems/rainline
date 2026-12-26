import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { buildHeaving, type HeavingSpec } from './heaving.ts';

const spec = (z: number): HeavingSpec => ({ pivot: [0, 0, z], across: [1, 0, 0], drop: 10, lock: 100 + z });

test('what is up is drawn in one go, what moves is drawn alone and lower, the rest is not there', () => {
  const boxes = [0, 5, 10].map((z) => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, z)), { meshes, update } = buildHeaving([0, 5, 10].map(spec), [{ name: 'slab', material: new THREE.MeshBasicMaterial(), parts: boxes }]);
  const [still, ...movers] = meshes, box = 36;
  assert.ok(still && movers.length === 3);
  update(() => 0);
  assert.ok(meshes.every(({ visible }) => !visible));
  update((i) => [1, 0.4, 0][i] ?? 0);
  assert.deepEqual([still.visible, still.geometry.drawRange.count], [true, box]);
  assert.deepEqual(movers.map(({ visible }) => visible), [false, true, false]);
  const seat = new THREE.Vector3(0, 0, 5).applyMatrix4(movers[1]?.matrix ?? new THREE.Matrix4());
  assert.ok(seat.y < -2 && seat.y > -10 && Math.abs(seat.z - 5) < 1e-9, `${seat.toArray()}`);
  update(() => 1);
  assert.deepEqual([still.geometry.drawRange.count, movers.some(({ visible }) => visible)], [box * 3, false]);
  assert.deepEqual([...new Set(still.geometry.getAttribute('aLock').array)], [100, 105, 110]);
});

test('what moves can carry something along, what stands or waits cannot', () => {
  const { update, carry } = buildHeaving([0, 5, 10].map(spec), [{ name: 'slab', material: new THREE.MeshBasicMaterial(), parts: [0, 5, 10].map((z) => new THREE.BoxGeometry().translate(0, 0, z)) }]), spot = new THREE.Vector3(0, 0, 5);
  update((i) => [1, 0.4, 0][i] ?? 0);
  assert.deepEqual([carry(0, spot), carry(2, spot), carry(7, spot), spot.y], [false, false, false, 0]);
  assert.ok(carry(1, spot) && spot.y < -2);
});

test('a part that is missing in one section leaves its place empty', () => {
  const { meshes, update } = buildHeaving([0, 5].map(spec), [{ name: 'rail', material: new THREE.MeshBasicMaterial(), parts: [null, new THREE.BoxGeometry()] }, { name: 'none', material: new THREE.MeshBasicMaterial(), parts: [null, null] }]);
  assert.equal(meshes.length, 2);
  update((i) => 1 - i);
  assert.equal(meshes[0]?.geometry.drawRange.count, 0);
});

test('a layer that only lasts a while leaves section by section, the first ones first', () => {
  const boxes = (): THREE.BufferGeometry[] => [0, 5, 10].map((z) => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, z)), { meshes, update } = buildHeaving([0, 5, 10].map(spec), [{ name: 'water', material: new THREE.MeshBasicMaterial(), parts: boxes(), lasts: 20 }, { name: 'slab', material: new THREE.MeshBasicMaterial(), parts: boxes() }]), box = 36;
  const water = meshes.find(({ name }) => name === 'water'), slab = meshes.find(({ name }) => name === 'slab');
  assert.ok(water && slab);
  update(() => 1, 119);
  assert.deepEqual([water.geometry.drawRange.start, water.geometry.drawRange.count], [0, box * 3]);
  update(() => 1, 126);
  assert.deepEqual([water.geometry.drawRange.start, water.geometry.drawRange.count], [box * 2, box]);
  update(() => 1, 131);
  assert.deepEqual([water.visible, slab.visible, slab.geometry.drawRange.count], [false, true, box * 3]);
});
