import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { packModel } from '../../tools/parcels.ts';
import { readModel } from './models.ts';

const loose = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;

function meshes(scene: THREE.Object3D): THREE.Mesh[] {
  const found: THREE.Mesh[] = [];
  scene.traverse((child) => { if (child instanceof THREE.Mesh) found.push(child); });
  return found;
}

test('a packed model loads as the same meshes, in plain arrays the car code can write to', async () => {
  for (const name of ['models/cockpit', 'circuit/axle', 'models/traffic/compact']) {
    const file = readFileSync(`public/${name}.glb`), [plain, packed] = await Promise.all([readModel(loose(file), ''), readModel(loose(await packModel(file)), '')]);
    const before = meshes(plain.scene), after = meshes(packed.scene);
    assert.ok(before.length > 0);
    assert.deepEqual(after.map((mesh) => mesh.name), before.map((mesh) => mesh.name));
    before.forEach((mesh, i) => {
      const other = after[i];
      assert.ok(other);
      assert.deepEqual(Object.keys(other.geometry.attributes).toSorted(), Object.keys(mesh.geometry.attributes).toSorted(), mesh.name);
      assert.equal(other.geometry.index?.count, mesh.geometry.index?.count);
      const place = other.geometry.getAttribute('position'), was = mesh.geometry.getAttribute('position');
      assert.ok(place instanceof THREE.BufferAttribute && !(place instanceof THREE.InterleavedBufferAttribute) && place.array instanceof Float32Array);
      assert.equal(place.count, was.count);
      for (let v = 0; v < place.count; v++) assert.ok(Math.hypot(place.getX(v) - was.getX(v), place.getY(v) - was.getY(v), place.getZ(v) - was.getZ(v)) < 0.0002, mesh.name);
    });
  }
});
