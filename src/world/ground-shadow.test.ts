import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { bareModel } from '../../test/bare-model.ts';
import { createGroundShadows, footOf, groundFragment, groundPlane, GROUND_SHADOW, groundShadeAt, groundShadowMaterial, groundShadowSheet, groundVertex, type Foot } from './ground-shadow.ts';
import { TRAFFIC_LOOK } from './traffic-view.ts';

const { parked, rim } = GROUND_SHADOW;
const NAMES = ['lido', 'lido-cross', 'corte', 'corte-estate'] as const;

const footIn = async (name: string): Promise<Foot> => footOf(await bareModel(`public/${TRAFFIC_LOOK.directory}/${name}.glb`));

function lorry(): THREE.Group {
  const scene = new THREE.Group(), block = (wide: number, high: number, long: number, x: number, y: number, z: number): void => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(wide, high, long, 4, 4, 8));
    mesh.position.set(x, y, z);
    scene.add(mesh);
  };
  block(2.2, 2, 6, 0, 1.4, 0.2);
  block(2.8, 0.3, 0.1, 0, 1.6, 2.6);
  for (const x of [-0.9, 0.9]) for (const z of [-1.5, 1.8]) block(0.24, 0.7, 0.7, x, 0.35, z);
  return scene;
}

test('the ground is dark under the car, half dark at the sill and clear at the rim', () => {
  const [wide, long] = parked.half;
  assert.ok(groundShadeAt(0, 0, parked) > 0.88);
  for (const shade of [groundShadeAt(wide, 0, parked), groundShadeAt(0, long, parked)]) assert.ok(shade > 0.4 && shade < 0.5, String(shade));
  for (const [x, z] of [[wide + rim, 0], [0, long + rim], [wide + rim, long + rim]] as const) assert.equal(groundShadeAt(x, z, parked), 0);
});

test('the tyres stand on the darkest spots', () => {
  const [aside, front, rear] = parked.tyre;
  for (const z of [front, rear]) for (const x of [aside, -aside]) assert.ok(groundShadeAt(x, z, parked) > groundShadeAt(x, (front + rear) / 2, parked) + 0.05);
});

test('the sun takes most of the shade away beside the car, and less of it under a tyre', () => {
  const [aside, front] = parked.tyre;
  assert.ok(groundShadeAt(0.6, 0.2, parked, 1) < groundShadeAt(0.6, 0.2, parked) * 0.3);
  assert.ok(groundShadeAt(aside, front, parked, 1) > 0.5);
});

test('the shade only ever fades outwards', () => {
  let before = 1;
  for (let step = 0; step <= 60; step++) {
    const shade = groundShadeAt((parked.half[0] + rim) * step / 60, 0.2, parked);
    assert.ok(shade <= before + 1e-9);
    before = shade;
  }
});

test('the picture for parked cars is black with the shade in its alpha', () => {
  const [wide, high] = GROUND_SHADOW.sheet, data = groundShadowSheet(), alpha = (x: number, y: number): number => data[(y * wide + x) * 4 + 3] ?? 0;
  assert.equal(data.length, wide * high * 4);
  assert.ok(data.every((value, i) => i % 4 === 3 || value === 0));
  assert.ok(alpha(0, 0) < 3 && alpha(wide / 2, high / 2) > 220);
  const size = new THREE.Box3().setFromBufferAttribute(groundPlane(parked).getAttribute('position') as THREE.BufferAttribute).getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.x - (parked.half[0] + rim) * 2) < 1e-6 && Math.abs(size.z - (parked.half[1] + rim) * 2) < 1e-6);
});

test('a vehicle is measured on the ground, without its mirrors', () => {
  const { half, middle, tyre, gap } = footOf(lorry());
  [half[0] - 1.1, half[1] - 3, middle - 0.2, tyre[0] - 0.9, tyre[1] - 1.8, tyre[2] + 1.5, gap - 0.4].forEach((off, i) => assert.ok(Math.abs(off) < 0.02, `${i} ${off}`));
});

test('every street car stands on its four tyres', async () => {
  for (const name of NAMES) {
    const { half: [wide, long], tyre: [aside, front, rear], gap } = await footIn(name);
    assert.ok(wide > 0.85 && wide < 1 && long > 2 && long < 2.5, `${name} ${wide} ${long}`);
    assert.ok(aside > wide * 0.65 && aside < wide && front > 1.2 && rear < -1.2, `${name} ${aside} ${front} ${rear}`);
    assert.ok(gap >= GROUND_SHADOW.measure.gap[0] && gap < 0.25, `${name} ${gap}`);
  }
});

test('the shader has all its numbers and refuses a source without its hooks', () => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.shadow;
  for (const text of [groundVertex(vertexShader), groundFragment(fragmentShader)]) assert.doesNotMatch(text, /NaN|undefined|Infinity/);
  assert.throws(() => groundFragment('#include <common>'));
  assert.ok(groundShadowMaterial({ value: 1 }).transparent);
});

test('one draw call holds the shade of all vehicles and none on an empty road', () => {
  const shadows = createGroundShadows(3), matrix = new THREE.Matrix4(), at = new THREE.Vector3();
  shadows.begin();
  for (let i = 0; i < 5; i++) shadows.put(new THREE.Vector3(i, 2, 0), new THREE.Quaternion(), parked);
  shadows.end();
  assert.equal(shadows.mesh.count, 3);
  shadows.mesh.getMatrixAt(2, matrix);
  assert.deepEqual(at.setFromMatrixPosition(matrix).toArray().map((value) => Math.round(value * 1000) / 1000), [2, 2 + GROUND_SHADOW.height, 0]);
  shadows.begin();
  shadows.end();
  assert.equal(shadows.mesh.count, 0);
});
