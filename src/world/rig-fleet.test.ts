import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { BUS_LINES, COMPANIES, RIG_INKS, type RigName } from './rig-dress.ts';
import { createRigFleet, isRig, openRig, RIG_FLEET, RIG_PARTS, rigIdentity, rigPaint, rigPeople, rigShape } from './rig-fleet.ts';
import { PLATES } from './traffic-plates.ts';
import { TRAFFIC_LOOK } from './traffic-view.ts';

const NAMES: readonly RigName[] = ['truck', 'van', 'bus'];
const WORD = '1616862037160';

function namesIn(name: string): string[] {
  const file = readFileSync(`public/${TRAFFIC_LOOK.directory}/${name}.glb`), head = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as { readonly materials: readonly { readonly name: string }[] };
  return head.materials.map((material) => material.name);
}

function sceneOf(name: RigName): THREE.Group {
  const scene = new THREE.Group();
  for (const part of [...Object.keys(RIG_PARTS[name]), WORD]) scene.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 6), new THREE.MeshStandardMaterial({ name: part })));
  return scene;
}

test('every material of the three models has its part, and only the word on the bus is left out', () => {
  for (const name of NAMES) {
    const names = namesIn(name);
    assert.deepEqual(names.filter((part) => !(part in RIG_PARTS[name])), name === 'bus' ? [WORD] : []);
    assert.deepEqual(Object.keys(RIG_PARTS[name]).filter((part) => !names.includes(part)), []);
  }
  assert.ok(NAMES.every(isRig) && !isRig('ambulance') && !isRig('taxi'));
});

test('a model opens as its parts and keeps its whole size', () => {
  const { pieces, bounds } = openRig(sceneOf('bus'), 'bus');
  assert.equal(pieces.length, Object.keys(RIG_PARTS.bus).length);
  assert.deepEqual(bounds.getSize(new THREE.Vector3()).toArray(), [2, 2, 6]);
});

test('paint and fitted parts always carry a plain colour of three parts, glass none', () => {
  const box = new THREE.BoxGeometry(1, 1, 1);
  for (const coat of ['paint', 'fitted'] as const) assert.equal(rigShape(box, coat).getAttribute('color').itemSize, 3);
  assert.ok(rigShape(box, 'fitted').hasAttribute('uv') && !rigShape(box, 'glass').hasAttribute('color'));
});

test('nothing is drawn on an empty road, and the cab is furnished only close by', () => {
  for (const name of NAMES) {
    const fleet = createRigFleet(sceneOf(name), name, 4), matrix = new THREE.Matrix4(), paint = new THREE.Color(0x336699), ride = { speed: 20, braking: false, plate: 5 };
    fleet.begin(0, 0);
    fleet.end();
    for (const { count, visible } of fleet.meshes) assert.ok(count === 0 && !visible);
    fleet.begin(0.1, 0);
    fleet.put(matrix, paint, { ...ride, key: {}, ahead: 20 });
    fleet.put(matrix, paint, { ...ride, key: {}, ahead: 400 });
    fleet.end();
    for (const { name: part, count } of fleet.meshes) assert.equal(count, /people|inside/.test(part) ? 1 : 2, part);
    assert.equal(fleet.glass.length, 1);
  }
});

test('a vehicle keeps its company, eases its brake lamps and turns its wheels', () => {
  const fleet = createRigFleet(sceneOf('truck'), 'truck', 4), key = {}, other = {}, paint = new THREE.Color(0x336699), row = (at: number): number[] => {
    const rigs = fleet.meshes[0]?.geometry.getAttribute('aRig');
    return rigs ? [rigs.getX(at), rigs.getY(at), rigs.getZ(at), rigs.getW(at)] : [];
  };
  const frame = (seconds: number, first: object, second: object): void => {
    fleet.begin(seconds, 0);
    for (const one of [first, second]) fleet.put(new THREE.Matrix4(), paint, { key: one, ahead: 10, speed: 10, braking: one === key, plate: one === key ? 3 : 4 });
    fleet.end();
  };
  frame(0, key, other);
  const [company, plate] = row(0);
  frame(0.02, key, other);
  const [, , brake = 0, turn = 0] = row(0);
  assert.ok(brake > 0.05 && brake < 0.95 && turn > 0);
  frame(0.04, other, key);
  assert.deepEqual(row(1).slice(0, 2), [company, plate]);
  assert.equal(Math.floor(plate ?? 0), 3);
});

test('most trucks carry a company name, some vans do, and every name is seen', () => {
  for (const name of ['truck', 'van'] as const) {
    const given = Array.from({ length: 400 }, (_, count) => rigIdentity(name, count)), named = given.filter(({ company }) => company >= 0);
    assert.ok(Math.abs(named.length / given.length - RIG_FLEET.carried[name]) < 0.03, name);
    assert.equal(new Set(named.map(({ company }) => company)).size, COMPANIES);
    assert.ok(given.every(({ seed }) => seed >= 0 && seed < 1));
  }
  assert.deepEqual([0, 1, 2, 3].map((count) => rigIdentity('bus', count).company), [0, 1, 2, 0]);
  assert.ok(BUS_LINES === 3 && RIG_FLEET.busPlate < PLATES.numbers.length);
});

test('a company paints its own cabs and vans, the rest wear the colour of the road', () => {
  const plain = new THREE.Color(0x112233), into = new THREE.Color();
  assert.equal(rigPaint('truck', 2, plain, into).getHex(), RIG_INKS.cabs[2]);
  assert.equal(rigPaint('van', 2, plain, into).getHex(), RIG_INKS.companies[2][0]);
  assert.equal(rigPaint('van', -1, plain, into).getHex(), 0x112233);
});

test('the bus has a driver and passengers inside its body', () => {
  const box = new THREE.Box3().setFromBufferAttribute(rigPeople('bus').getAttribute('position') as THREE.BufferAttribute);
  assert.ok(box.min.x > -1.2 && box.max.x < 1.2 && box.max.y < 2.3 && box.max.z < 4.8 && box.min.z > -2.6, JSON.stringify(box));
});
