import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import { carHull } from '../../sim/world/car-hull.ts';
import { FOOT_BY_DAY, footMaterial, footShade, FOOT_SHADOW, footShadow } from './rival-shadow.ts';

const HUBS = { front: [-0.853, 0.35, 1.36], rear: [-0.846, 0.362, -1.36] } as const, HULL = carHull('ponente');
const at = (x: number, z: number): number => footShade(x, z, HULL, HUBS);

test('the ground is dark under a rival, darkest at its tyres, and light again an arm away', () => {
  assert.ok(at(0, 0) > 0.95 && at(0.85, -1.36) > 0.95);
  assert.ok(at(HULL.halfWidth, 0) > 0.4 && at(HULL.halfWidth, 0) < 0.65);
  assert.ok(at(HULL.halfWidth + 0.02, -1.36) > at(HULL.halfWidth + 0.02, 0) + 0.1);
  assert.ok(at(HULL.halfWidth + 0.4, 0) < 0.16);
});

test('all four corners of the car stand on their shadow', () => {
  for (const x of [-0.85, 0.85]) for (const z of [HULL.rear + 0.1, HULL.front - 0.25]) assert.ok(at(x, z) > 0.3, `${x} ${z}: ${at(x, z)}`);
});

test('the shadow has no edge: it is gone at its border and never jumps between two texels', () => {
  const [wide, long] = FOOT_SHADOW.size, [across, down] = FOOT_SHADOW.texels, { data } = footShadow(HULL, HUBS).image;
  for (const z of [-2, 0, 2]) assert.ok(at(wide / 2, z) === 0 && at(-wide / 2, z) === 0);
  for (const x of [-1, 0, 1]) assert.ok(at(x, long / 2) === 0 && at(x, -long / 2) === 0);
  assert.ok(data);
  let most = 0;
  for (let row = 1; row < down; row++) {
    for (let column = 1; column < across; column++) {
      const [here, left, before] = [[row, column], [row, column - 1], [row - 1, column]].map(([r = 0, c = 0]) => data[(r * across + c) * 4 + 3] ?? 0);
      most = Math.max(most, Math.abs((here ?? 0) - (left ?? 0)), Math.abs((here ?? 0) - (before ?? 0)));
    }
  }
  assert.ok(most > 0 && most < 45, `${most}`);
});

test('the first row of the picture is the nose, as the plane on the ground lies', () => {
  const [across, down] = FOOT_SHADOW.texels, { data } = footShadow({ ...HULL, front: 1.4 }, HUBS).image, middle = across / 2;
  assert.ok(data && (data[(10 * across + middle) * 4 + 3] ?? 0) < 20 && (data[((down - 20) * across + middle) * 4 + 3] ?? 0) > 60);
});

test('by day the contact is dark but never pitch black under the car and keeps close to its sills', () => {
  const byDay = (shade: number): number => smoothstep(...FOOT_BY_DAY.curve, shade * 0.88);
  const [middle, sill, beside, far] = [0, HULL.halfWidth - 0.1, HULL.halfWidth + 0.1, HULL.halfWidth + 0.4].map((x) => byDay(at(x, 0)));
  assert.ok(middle !== undefined && middle > 0.8 && middle < 0.95, `${middle}`);
  assert.ok(sill !== undefined && sill > 0.5 && sill < middle, `${sill}`);
  assert.ok(beside !== undefined && beside < at(HULL.halfWidth + 0.1, 0) * 0.88 / 2, `${beside}`);
  assert.equal(far, 0);
});

test('the shadow keeps its shape at speed by day and is untouched at night', () => {
  const { material, setDay } = footMaterial(new THREE.Texture(), 0.88);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.ok(shader.fragmentShader.includes(`diffuseColor.a = mix(diffuseColor.a, smoothstep(${FOOT_BY_DAY.curve.join(', ')}, diffuseColor.a), uFootDay)`));
  setDay(0);
  assert.equal(material.blending, THREE.NormalBlending);
  assert.deepEqual(shader.uniforms, { uFootDay: { value: 0 } });
  setDay(0.4);
  assert.deepEqual([material.blending, material.blendAlpha, material.blendDstAlpha], [THREE.CustomBlending, 0.4, THREE.OneFactor]);
  assert.deepEqual(shader.uniforms, { uFootDay: { value: 0.4 } });
});
