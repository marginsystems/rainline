import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BAKED, collectLit, prepareLight, slotsOf, spreadLight, takesLight } from './baked.ts';

function scene(): THREE.Group {
  const group = new THREE.Group(), wall = takesLight(new THREE.Mesh(new THREE.PlaneGeometry(1, 1)), { key: 'wall' });
  group.add(wall, new THREE.Mesh(new THREE.BoxGeometry()), takesLight(new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 3), { key: 'house' }));
  return group;
}

function packed(slots: number, mark: number = BAKED.mark): ArrayBuffer {
  const buffer = new ArrayBuffer(BAKED.header + slots * BAKED.channels), view = new DataView(buffer);
  view.setUint32(0, mark);
  view.setUint32(4, slots);
  new Uint8Array(buffer, BAKED.header).forEach((_, i, bytes) => { bytes[i] = i % 251; });
  return buffer;
}

test('only marked meshes take light, one slot per point or per instance', () => {
  const lit = collectLit(scene());
  assert.deepEqual(lit.map(({ taker, slots }) => [taker.key, slots]), [['wall', 4], ['house', 3]]);
  const [first] = lit;
  assert.ok(first);
  assert.equal(slotsOf(first.mesh), 4);
});

test('the file fills the meshes in order', () => {
  const lit = collectLit(scene());
  prepareLight(lit);
  assert.ok(spreadLight(lit, packed(7)));
  const [wall, house] = lit;
  assert.ok(wall && house);
  assert.equal(new Uint8Array(wall.mesh.geometry.getAttribute('aBakeDay').array.buffer)[0], 0);
  assert.equal(new Uint8Array(wall.mesh.geometry.getAttribute('aBakeNight').array.buffer)[0], 16);
  assert.equal(new Uint8Array(house.mesh.geometry.getAttribute('aBakeDay').array.buffer)[0], 32);
});

test('a file for another course is refused', () => {
  const lit = collectLit(scene());
  prepareLight(lit);
  assert.ok(!spreadLight(lit, packed(8)));
  assert.ok(!spreadLight(lit, packed(7, 1)));
});
