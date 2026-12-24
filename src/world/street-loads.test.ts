import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { TRAFFIC } from '../../sim/traffic.ts';
import { createStreetLoads, driverShape, isStreetModel, LOAD_KINDS, loadOf, loadShape, mattressShape, STREET_LOADS, type StreetModelName } from './street-loads.ts';

const NAMES = Object.keys(STREET_LOADS.roofs) as StreetModelName[];
const boxOf = (geometry: THREE.BufferGeometry): THREE.Box3 => new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);

test('every load stands on the roof, no wider than the car and not too heavy to draw', () => {
  for (const kind of LOAD_KINDS) {
    const shape = loadShape(kind), box = boxOf(shape);
    assert.ok(box.min.y > -0.1 && box.min.y < 0 && box.max.y < 0.6, `${kind} ${JSON.stringify(box)}`);
    assert.ok(Math.max(box.max.x, -box.min.x) < 0.75 && box.max.z - box.min.z < 2.6, kind);
    assert.ok(shape.getAttribute('position').count / 3 < 3500, `${kind} ${shape.getAttribute('position').count / 3}`);
  }
});

test('loads and drivers fit the program of the street cars', () => {
  for (const shape of [...LOAD_KINDS.map(loadShape), ...NAMES.map((name, at) => driverShape(name, at))]) {
    const look = shape.getAttribute('_look');
    assert.deepEqual(['position', 'normal', 'uv', 'color', '_look'].filter((name) => !shape.hasAttribute(name)), []);
    assert.equal(shape.getAttribute('color').itemSize, 4);
    for (let i = 0; i < look.count; i++) assert.ok(look.getW(i) === 0 && look.getZ(i) > 0 && look.getZ(i) <= 1);
  }
});

test('the mattress sags at its rims and has no flat top', () => {
  const { thick } = STREET_LOADS.mattress, box = boxOf(mattressShape());
  assert.ok(box.max.y - box.min.y > thick && box.min.y < -thick / 2);
});

test('about a quarter of the cars carry something, and every kind is seen', () => {
  const given = Array.from({ length: 400 }, (_, count) => loadOf(count)), loaded = given.filter((kind) => kind !== null);
  assert.ok(Math.abs(loaded.length / given.length - STREET_LOADS.share) < 0.03);
  assert.equal(new Set(loaded).size, LOAD_KINDS.length);
});

test('a car keeps its load for good, and only near cars have a driver', () => {
  const loads = createStreetLoads(NAMES, TRAFFIC.count), keys = Array.from({ length: 12 }, () => ({})), matrix = new THREE.Matrix4().makeTranslation(3, 0, 5), seen = (): string => loads.meshes.map(({ name, count }) => `${name} ${count}`).join();
  const frame = (near: boolean): string => {
    loads.begin();
    for (const key of keys) loads.put(key, 'lido', matrix, near);
    loads.end();
    return seen();
  };
  const first = frame(true);
  assert.equal(frame(true), first);
  assert.match(first, /driver-lido 12/);
  assert.match(frame(false), /driver-lido 0/);
  const carried = loads.meshes.filter(({ name }) => name.startsWith('load-'));
  assert.equal(carried.reduce((sum, { count }) => sum + count, 0), keys.filter((_, count) => loadOf(count)).length);
  const at = new THREE.Matrix4(), place = new THREE.Vector3(), one = carried.find(({ count }) => count > 0);
  one?.getMatrixAt(0, at);
  assert.ok(Math.abs(place.setFromMatrixPosition(at).y - STREET_LOADS.roofs.lido[0]) < 1e-6 && Math.abs(place.x - 3) < 1e-6);
  loads.begin();
  loads.end();
  for (const { count, visible } of loads.meshes) assert.ok(count === 0 && !visible);
});

test('only our own street cars carry loads', () => {
  assert.ok(NAMES.every((name) => isStreetModel(name)) && !isStreetModel('taxi') && !isStreetModel('bus'));
});
