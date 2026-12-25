import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CarDamage, DAMAGE, facesOf, tilt } from './car-damage.ts';

function body(): { group: THREE.Group; positions: THREE.BufferAttribute; rest: Float32Array } {
  const geometry = new THREE.BoxGeometry(DAMAGE.halfWidth * 2, 1, DAMAGE.halfLength * 2, 8, 4, 16);
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()));
  const positions = geometry.getAttribute('position');
  if (!(positions instanceof THREE.BufferAttribute)) throw new Error('box has no positions');
  return { group, positions, rest: Float32Array.from(positions.array) };
}

const furthest = (positions: THREE.BufferAttribute, rest: Float32Array): number => {
  let far = 0;
  for (let i = 0; i < rest.length; i++) far = Math.max(far, Math.abs((positions.array[i] ?? 0) - (rest[i] ?? 0)));
  return far;
};

test('the contact point sits on the edge of the car in the hit direction', () => {
  assert.deepEqual(CarDamage.contact(1, 0), { x: DAMAGE.halfWidth, z: 0 });
  const nose = CarDamage.contact(0, 1);
  assert.ok(Math.abs(nose.z - DAMAGE.halfLength) < 1e-9 && Math.abs(nose.x) < 1e-3);
});

test('a hit dents the panels near the contact and leaves the far side alone', () => {
  const { group, positions, rest } = body();
  const damage = new CarDamage(group);
  damage.hit(1, 0, 12);
  let near = 0, far = 0;
  for (let i = 0; i < positions.count; i++) {
    const moved = Math.abs((positions.array[i * 3] ?? 0) - (rest[i * 3] ?? 0));
    if ((rest[i * 3] ?? 0) > 0.5) near = Math.max(near, moved);
    if ((rest[i * 3] ?? 0) < -0.5) far = Math.max(far, moved);
  }
  assert.ok(near > 0.03, `near side moved ${near}`);
  assert.equal(far, 0);
});

test('repeated hits never dent deeper than the limit, and a repair springs the body back', () => {
  const { group, positions, rest } = body();
  const damage = new CarDamage(group);
  for (let i = 0; i < 20; i++) damage.hit(0, 1, 30);
  assert.ok(furthest(positions, rest) <= DAMAGE.maxDent + 1e-6);
  damage.repair();
  damage.update(1 / 60);
  assert.ok(furthest(positions, rest) > 0);
  for (let i = 0; i < 120; i++) damage.update(1 / 60);
  assert.equal(furthest(positions, rest), 0);
});

function polished(): { group: THREE.Group; geometry: THREE.BufferGeometry; normals: THREE.BufferAttribute; rest: Float32Array } {
  const geometry = new THREE.BoxGeometry(DAMAGE.halfWidth * 2, 1, DAMAGE.halfLength * 2, 8, 4, 16), normals = geometry.getAttribute('normal'), group = new THREE.Group();
  if (!(normals instanceof THREE.BufferAttribute)) throw new Error('box has no normals');
  for (let i = 0; i < normals.count; i++) normals.setXYZ(i, ...new THREE.Vector3().fromBufferAttribute(normals, i).add(new THREE.Vector3(0.2, 0.3, 0.1)).normalize().toArray());
  group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()));
  return { group, geometry, normals, rest: Float32Array.from(normals.array) };
}

test('the polish of the body survives a hit: what does not bend keeps its modelled direction, and a repair brings every one back', () => {
  const { group, geometry, normals, rest } = polished(), damage = new CarDamage(group), positions = geometry.getAttribute('position');
  damage.hit(0, -1, 6);
  let bent = 0;
  for (let i = 0; i < normals.count; i++) {
    const now = new THREE.Vector3().fromBufferAttribute(normals, i), before = new THREE.Vector3().fromArray(rest, i * 3), turned = now.angleTo(before);
    assert.ok(Math.abs(now.length() - 1) < 1e-5);
    if (positions.getZ(i) > 0) assert.ok(turned < 1e-3, `${turned}`);
    bent = Math.max(bent, turned);
  }
  assert.ok(bent > 0.02, `${bent}`);
  damage.repair();
  for (let i = 0; i < 200; i++) damage.update(1 / 60);
  assert.deepEqual(Float32Array.from(normals.array), rest);
});

test('a dent turns the light as far as the metal bends, and a point no face touches keeps the direction it was modelled with', () => {
  const lean = 0.3, flat = [0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 5, 5], raised = [0, 0, 0, Math.cos(lean), 0, Math.sin(lean), 0, 1, 0, 5, 5, 5], corners = [0, 1, 2], own = [0, 0, 1, 0, 0, 1, 0.6, 0, 0.8, 0, 1, 0], into = new Float32Array(12);
  tilt(into, own, facesOf(flat, corners), facesOf(raised, corners));
  const at = (i: number): THREE.Vector3 => new THREE.Vector3().fromArray(into, i * 3);
  for (const i of [0, 1, 2]) assert.ok(Math.abs(at(i).angleTo(new THREE.Vector3().fromArray(own, i * 3)) - lean) < 1e-5, String(i));
  assert.deepEqual(at(3).toArray(), [0, 1, 0]);
  assert.ok([...facesOf(flat, corners)].every(Number.isFinite));
});
