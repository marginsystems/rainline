import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BAKED, borrowsLight, collectLit, lendLight, prepareLight, readSignature, signatureOf, slotsOf, spreadLight, takesLight } from './baked.ts';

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

test('a borrower shows the light of the points it names, dimmed by its share, and needs no slots of its own', () => {
  const root = scene(), lit = collectLit(root), [wall] = lit;
  assert.ok(wall);
  const borrower = borrowsLight(new THREE.Mesh(new THREE.PlaneGeometry(1, 1)), { of: wall.mesh, from: [2, 2, 3, 0], share: [1, 0.5, 1, 1] });
  root.add(borrower);
  assert.equal(collectLit(root).length, lit.length);
  prepareLight(lit);
  lendLight(root);
  const lent = (name: string): number[] => Array.from(new Uint8Array(borrower.geometry.getAttribute(name).array.buffer));
  assert.ok(lent('aBakeDay').slice(8).every((value) => value === 255));
  assert.ok(spreadLight(lit, packed(7)));
  lendLight(root);
  assert.deepEqual(lent('aBakeDay'), [8, 9, 10, 11, 4, 5, 5, 11, 12, 13, 14, 15, 0, 1, 2, 3]);
  assert.deepEqual(lent('aBakeNight').slice(0, 4), [24, 25, 26, 27]);
});

test('a file for another course is refused', () => {
  const lit = collectLit(scene());
  prepareLight(lit);
  assert.ok(!spreadLight(lit, packed(8)));
  assert.ok(!spreadLight(lit, packed(7, 1)));
});

test('the signature moves when one value moves or two change places', () => {
  const [plain] = signatureOf([[1, 2, 3]]), [moved] = signatureOf([[1, 2, 3.01]]), [swapped] = signatureOf([[2, 1, 3]]);
  assert.ok(plain !== moved && plain !== swapped);
  const buffer = packed(1), view = new DataView(buffer);
  for (let i = 0; i < BAKED.signature.values; i++) view.setFloat64(BAKED.signature.at + i * 8, i + 0.5);
  assert.deepEqual(readSignature(buffer), [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5]);
});
