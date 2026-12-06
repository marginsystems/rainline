import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { coastalBatch } from './coastal-life.ts';

test('coastal batches start empty but visible to the boot shader compile', () => {
  const mesh = coastalBatch('Offshore cabin boats', new THREE.BoxGeometry(), 4, new THREE.MeshStandardMaterial(), true);
  assert.equal(mesh.count, 0);
  assert.ok(mesh.visible);
  assert.equal(mesh.name, 'Offshore cabin boats');
});

test('coloured batches carry their colour buffer from the start, so the compiled program already has it', () => {
  const coloured = coastalBatch('Western gulls', new THREE.BoxGeometry(), 3, new THREE.MeshStandardMaterial(), true);
  const plain = coastalBatch('Gull left wings', new THREE.BoxGeometry(), 3, new THREE.MeshStandardMaterial(), false);
  assert.ok(coloured.instanceColor);
  assert.equal(coloured.instanceColor.count, 3);
  assert.deepEqual(Array.from(coloured.instanceColor.array), new Array(9).fill(1));
  assert.equal(plain.instanceColor, null);
});
