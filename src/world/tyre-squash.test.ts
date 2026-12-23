import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { coatVertex } from './car-coat.ts';
import { createTyreLoads, giveTyre, pressTyre, softTyre, softWheel, TYRE, tyreShapeOf, tyreSink, tyreVertex, type TyreLoad, type TyreLoads } from './tyre-squash.ts';

const FRAME = 1 / 60;
const CALM: TyreLoad = { longAccel: 0, latAccel: 0, sideways: 0, push: 0, grounded: true, height: 0, landing: 0 };
const SHAPE = { rim: 0.299, tread: 0.362, half: 0.18 };

function settled(load: Partial<TyreLoad>): TyreLoads {
  const loads = createTyreLoads();
  for (let tick = 0; tick < 90; tick++) loads.step({ ...CALM, ...load }, FRAME);
  return loads;
}

function drop(fall: number, landing = 0): number[] {
  const loads = createTyreLoads(), seen: number[] = [];
  for (let tick = 40; tick > 0; tick--) loads.step({ ...CALM, grounded: false, height: tick * fall * FRAME }, FRAME);
  assert.ok(loads.share(true, 1) < 0.0005);
  for (let tick = 0; tick < 60; tick++) {
    loads.step({ ...CALM, landing }, FRAME);
    seen.push(loads.share(false, 1));
  }
  return seen;
}

test('a standing car rests on slightly flat tyres and driving moves a few percent between them', () => {
  assert.equal(settled({}).share(true, 1), TYRE.rest);
  const power = settled({ longAccel: 12 }), braking = settled({ longAccel: -17 }), bend = settled({ latAccel: 14 });
  assert.ok(power.share(false, 1) > TYRE.rest && power.share(true, 1) < TYRE.rest);
  assert.ok(braking.share(true, 1) > TYRE.rest && braking.share(false, 1) < TYRE.rest);
  assert.ok(bend.share(true, -1) > TYRE.rest && bend.share(true, 1) < TYRE.rest);
  assert.ok(settled({ longAccel: 12, push: 1 }).share(false, 1) > power.share(false, 1));
  for (const loads of [power, braking, bend, settled({ longAccel: 40, latAccel: -60, push: 1.2 })]) for (const front of [true, false]) for (const side of [-1, 1]) {
    const share = loads.share(front, side);
    assert.ok(share >= TYRE.least && share < 0.055, `${share}`);
  }
});

test('a landing squashes the tyres for a moment, harder from higher, and never past the limit', () => {
  const peaks = [2, 5, 8, 30].map((fall) => Math.max(...drop(fall)));
  for (let i = 1; i < peaks.length; i++) assert.ok((peaks[i] ?? 0) > (peaks[i - 1] ?? 1));
  assert.ok((peaks[2] ?? 0) > 0.08 && (peaks[3] ?? 1) <= TYRE.most);
  const hard = drop(8), top = hard.indexOf(Math.max(...hard));
  assert.ok(top >= 1 && top <= 4);
  assert.ok(Math.abs((hard.at(-1) ?? 0) - TYRE.rest) < 0.001);
});

test('a touchdown between two frames is felt once, however often the simulation repeats it', () => {
  const loads = createTyreLoads(), felt: number[] = [];
  for (const landing of [0, 3, 3, 3, 0, 0, 4]) {
    loads.step({ ...CALM, landing }, FRAME);
    felt.push(loads.landed);
  }
  assert.deepEqual(felt, [0, 3, 0, 0, 0, 0, 4]);
  loads.step({ ...CALM, landing: 5 }, 0);
  assert.equal(loads.landed, 0);
});

test('changes of load arrive over several frames', () => {
  const loads = createTyreLoads();
  let last = loads.share(false, -1);
  for (const load of [{ longAccel: 15, push: 1 }, { longAccel: -20 }, { latAccel: 25 }, { latAccel: -25 }]) for (let tick = 0; tick < 40; tick++) {
    loads.step({ ...CALM, ...load }, FRAME);
    const share = loads.share(false, -1);
    assert.ok(Math.abs(share - last) < 0.006, `${share - last}`);
    last = share;
  }
  loads.reset();
  assert.equal(loads.share(false, -1), TYRE.rest);
});

test('the road drags the patch towards the inside of the bend and against a slide, also on a wheel turned round', () => {
  assert.ok(settled({ latAccel: 15 }).drag > 0.004 && settled({ latAccel: -15 }).drag < -0.004);
  assert.ok(settled({ sideways: 5 }).drag < -0.002);
  const pivot = new THREE.Object3D(), spin = new THREE.Object3D(), skin = softTyre(new THREE.MeshStandardMaterial(), SHAPE);
  pressTyre(skin, pivot, spin, 0.012, 0.006);
  assert.ok(skin.uTyreGive.value.y > 0.005);
  pivot.rotation.y = Math.PI;
  pressTyre(skin, pivot, spin, 0.012, 0.006);
  assert.ok(skin.uTyreGive.value.y < -0.005);
  pressTyre(skin, pivot, spin, 0, 0.006);
  assert.ok(Math.abs(skin.uTyreGive.value.y) < 1e-9 && skin.uTyreGive.value.x === 0);
});

test('the rim stays round, the grooves keep their depth and the side wall swells at the road', () => {
  const pivot = new THREE.Object3D(), spin = new THREE.Object3D(), skin = softTyre(new THREE.MeshStandardMaterial(), SHAPE), sink = 0.014;
  pressTyre(skin, pivot, spin, sink, 0);
  for (let turn = 0; turn < 12; turn++) {
    const angle = turn * Math.PI / 6, bead = new THREE.Vector3(0.18, Math.cos(angle) * SHAPE.rim, Math.sin(angle) * SHAPE.rim), before = bead.clone();
    giveTyre(bead, skin);
    assert.ok(bead.distanceTo(before) < 1e-9);
  }
  const rib = new THREE.Vector3(0.05, -SHAPE.tread, 0), groove = new THREE.Vector3(0.034, 0.006 - SHAPE.tread, 0), wall = new THREE.Vector3(0.18, -0.324, 0), top = new THREE.Vector3(0.18, 0.324, 0);
  for (const point of [rib, groove, wall, top]) giveTyre(point, skin);
  assert.ok(Math.abs(rib.y + SHAPE.tread - sink) < 1e-6);
  assert.ok(groove.y - rib.y > 0.005);
  assert.ok(wall.x > 0.185 && wall.x < 0.2);
  assert.ok(Math.abs(top.x - 0.18) < 1e-9);
});

test('a burst tyre keeps the rim off the road', () => {
  assert.equal(tyreSink(SHAPE, TYRE.rest, 0), TYRE.rest * SHAPE.tread);
  assert.ok(tyreSink(SHAPE, TYRE.most, 0.087) < SHAPE.tread - SHAPE.rim - 0.01);
});

test('the four exported tread meshes meet the road through a whole turn, on slopes, steered, loaded and flat', () => {
  const file = readFileSync(new URL('../../public/models/strada.glb', import.meta.url)), end = file.readUInt32LE(12) + 20;
  const doc: {
    nodes: { name: string; translation?: number[]; children?: number[]; mesh?: number }[];
    meshes: { primitives: { material: number; attributes: { POSITION: number } }[] }[];
    materials: { name: string }[];
    accessors: { bufferView: number; byteOffset?: number; count: number }[];
    bufferViews: { byteOffset?: number }[];
  } = JSON.parse(file.toString('utf8', 20, end));
  let wheels = 0;
  for (const { name, translation = [], children = [] } of doc.nodes.filter((node) => /^Wheel[FR][LR]$/.test(node.name))) {
    const hub = new THREE.Group(), spin = new THREE.Group();
    hub.add(spin);
    hub.position.fromArray(translation);
    const radius = hub.position.y, turning = children.map((child) => doc.nodes[child]).find((node) => node?.name.endsWith('_Spin'));
    for (const index of turning?.children ?? []) {
      const primitive = doc.meshes[doc.nodes[index]?.mesh ?? -1]?.primitives[0], accessor = doc.accessors[primitive?.attributes.POSITION ?? -1];
      if (!primitive || !accessor || doc.materials[primitive.material]?.name !== TYRE.material) continue;
      const start = file.byteOffset + end + 8 + (doc.bufferViews[accessor.bufferView]?.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
      const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(file.buffer, start, accessor.count * 3), 3));
      const tyre = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ name: TYRE.material })), shared = tyre.material;
      spin.add(tyre);
      const skin = softWheel(hub), tread = shape.getAttribute('position'), point = new THREE.Vector3();
      assert.ok(skin && tyre.material !== shared);
      assert.deepEqual(skin.shape, tyreShapeOf(shape));
      assert.ok(Math.abs(skin.shape.tread - radius) < 0.001, name);
      for (const share of [TYRE.rest, 0.05, TYRE.most]) for (const flat of [0, 0.035]) for (const slope of [-0.055, 0, 0.055]) for (let turn = 0; turn < 13; turn++) {
        const sink = tyreSink(skin.shape, share, flat);
        hub.position.y = radius - sink;
        hub.rotation.set(0, 0.4, flat * 1.7);
        spin.rotation.x = turn * Math.PI * 2 / 13;
        pressTyre(skin, hub, spin, sink, 0.006, slope, 0);
        hub.updateMatrixWorld();
        let lowest = Number.POSITIVE_INFINITY;
        for (let i = 0; i < tread.count; i++) {
          giveTyre(point.fromBufferAttribute(tread, i), skin);
          point.applyMatrix4(tyre.matrixWorld);
          lowest = Math.min(lowest, point.y - (point.x - hub.position.x) * slope);
        }
        assert.ok(lowest > -0.0001 && lowest < 0.001, `${name} ${share} ${flat} ${slope} ${lowest}`);
      }
      wheels++;
    }
  }
  assert.equal(wheels, 4);
});

test('the shader hooks leave room for the car coat and fail loudly when three changes', () => {
  const source = THREE.ShaderLib.physical.vertexShader, dressed = coatVertex(tyreVertex(source));
  assert.ok(dressed.indexOf('vec3 tyrePlace') < dressed.indexOf('transformed = tyrePlace;'));
  assert.ok(dressed.includes('vRest = aRest;'));
  assert.throws(() => tyreVertex(source.replace('#include <begin_vertex>', '')));
  const one = new THREE.MeshStandardMaterial(), two = new THREE.MeshStandardMaterial();
  softTyre(one, SHAPE);
  softTyre(two, SHAPE);
  assert.equal(one.customProgramCacheKey(), two.customProgramCacheKey());
  assert.ok(one.customProgramCacheKey().endsWith('|tyre'));
});
