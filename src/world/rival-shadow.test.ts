import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { carHull } from '../../sim/world/car-hull.ts';
import { CLOUD_SHADE } from './mirage/cloud-shade.ts';
import { DAY, DUSK } from './mirage/sky.ts';
import { dayShade, FOOT_ALOFT, FOOT_BY_DAY, FOOT_BY_NIGHT, floorShade, footMaterial, footShade, FOOT_SHADOW, footShadow, layFoot, sunShare, tyreShade } from './rival-shadow.ts';

const TYRE_HALF = 0.17;
const HUBS = { front: [-0.853, 0.35, 1.36], rear: [-0.846, 0.362, -1.36] } as const, HULL = carHull('ponente');
const at = (x: number, z: number): number => footShade(x, z, HULL, HUBS), byDay = (x: number, z: number): number => dayShade(floorShade(x, z, HULL), tyreShade(x, z, HUBS), at(x, z));

test('the ground is dark under a rival, darkest at its tyres, and light again an arm away', () => {
  assert.ok(at(0, 0) > 0.75 && at(0, 0) < 0.85 && at(0.85, -1.36) > 0.95);
  assert.ok(at(HULL.halfWidth, 0) > 0.35 && at(HULL.halfWidth, 0) < 0.65);
  assert.ok(at(HULL.halfWidth + 0.02, -1.36) > at(HULL.halfWidth + 0.02, 0) + 0.1);
  assert.ok(at(HULL.halfWidth + 0.4, 0) < 0.16);
});

test('each tyre stands on a small dark print with a crisp end inside the wide shade', () => {
  for (const [x, , z] of [HUBS.front, HUBS.rear]) {
    for (const side of [-1, 1]) {
      const print = at(x * side, z), behind = at(x * side, z - 0.3);
      assert.ok(print > 0.96 && print > behind + 0.12, `${x * side} ${z}: ${print} ${behind}`);
    }
  }
});

test('all four corners of the car stand on their shadow', () => {
  for (const x of [-0.85, 0.85]) for (const z of [HULL.rear + 0.1, HULL.front - 0.25]) assert.ok(at(x, z) > 0.3, `${x} ${z}: ${at(x, z)}`);
});

test('the shadow has no edge: it is gone at its border and never jumps between two texels', () => {
  const [wide, long] = FOOT_SHADOW.size, [across, down] = FOOT_SHADOW.texels, { data } = footShadow(HULL, HUBS).image;
  for (const z of [-2, 0, 2]) assert.ok(at(wide / 2, z) === 0 && at(-wide / 2, z) === 0);
  for (const x of [-1, 0, 1]) assert.ok(at(x, long / 2) === 0 && at(x, -long / 2) === 0);
  assert.ok(data);
  for (const [channel, limit] of [[0, 45], [1, 70], [3, 45]] as const) {
    let most = 0;
    for (let row = 1; row < down; row++) {
      for (let column = 1; column < across; column++) {
        const [here, left, before] = [[row, column], [row, column - 1], [row - 1, column]].map(([r = 0, c = 0]) => data[(r * across + c) * 4 + channel] ?? 0);
        most = Math.max(most, Math.abs((here ?? 0) - (left ?? 0)), Math.abs((here ?? 0) - (before ?? 0)));
      }
    }
    assert.ok(most > 0 && most < limit, `${channel}: ${most}`);
  }
});

test('the first row of the picture is the nose, as the plane on the ground lies', () => {
  const [across, down] = FOOT_SHADOW.texels, { data } = footShadow({ ...HULL, front: 1.4 }, HUBS).image, middle = across / 2;
  assert.ok(data && (data[(10 * across + middle) * 4 + 3] ?? 0) < 20 && (data[((down - 20) * across + middle) * 4 + 3] ?? 0) > 60);
});

test('the shadow lies on the road under all four wheels, so a banked or bending road never cuts a straight line through it', () => {
  const wheels = [{ x: -0.896, z: 1.325 }, { x: 0.896, z: 1.325 }, { x: -0.929, z: -1.325 }, { x: 0.929, z: -1.325 }], plane = new THREE.Object3D(), corner = new THREE.Vector3(), [wide, long] = FOOT_SHADOW.size;
  for (const [level, across, along] of [[0, 0, 0], [0.02, -0.0056, -0.0009], [-0.014, 0.0032, -0.0069], [0.05, 0.04, -0.03], [-1.4, -0.03, 0.12]] as const) {
    layFoot(plane, wheels, wheels.map(({ x, z }) => level + across * x + along * z), 0.004);
    plane.updateMatrix();
    for (const x of [-wide / 2, 0, wide / 2]) for (const z of [-long / 2, 0, long / 2]) {
      corner.set(x, 0, z).applyMatrix4(plane.matrix);
      const over = corner.y - level - across * corner.x - along * corner.z;
      assert.ok(over > 0.003 && over < 0.005, `${over} m over the road at ${x} ${z}, bank ${across}, slope ${along}`);
    }
  }
});

test('the shadow lies flat where the game knows no road heights and stays low when a wheel hangs over an edge', () => {
  const wheels = [{ x: -0.9, z: 1.3 }, { x: 0.9, z: 1.3 }, { x: -0.9, z: -1.3 }, { x: 0.9, z: -1.3 }], plane = new THREE.Object3D();
  layFoot(plane, wheels, [0, 0, 0, -60], 0.004);
  assert.ok(plane.position.y < -50 && Math.abs(plane.rotation.x) < FOOT_SHADOW.steepest && Math.abs(plane.rotation.z) < FOOT_SHADOW.steepest);
  layFoot(plane, wheels, [], 0.004);
  assert.ok(plane.position.y === 0.004 && Math.abs(plane.rotation.x) < 1e-9 && Math.abs(plane.rotation.z) < 1e-9);
});

test('by day the contact is dark but never pitch black under the car, keeps close to its sills and fades softly into the road', () => {
  const [middle, sill, beside, far] = [0, HULL.halfWidth - 0.1, HULL.halfWidth + 0.1, HULL.halfWidth + 0.5].map((x) => byDay(x, 0));
  assert.ok(middle !== undefined && middle > 0.72 && middle < 0.9, `${middle}`);
  assert.ok(sill !== undefined && sill > 0.55 && sill < middle + 0.01, `${sill}`);
  assert.ok(beside !== undefined && beside > 0.12 && beside < sill * 0.45, `${beside}`);
  assert.ok(far !== undefined && far < 0.04, `${far}`);
  assert.ok(at(0, 0) * 0.88 * FOOT_BY_NIGHT > 0.8, 'at night the ground under the car stays dark');
});

test('by day every tyre stands on its own dark contact that can be seen beside the tyre and is gone a hand further out', () => {
  for (const [x, , z] of [HUBS.front, HUBS.rear]) {
    const wall = Math.abs(x) + TYRE_HALF, [under, edge, close, away] = [Math.abs(x), wall, wall + 0.05, wall + 0.18].map((place) => tyreShade(place, z, HUBS));
    assert.ok(under === 1 && edge !== undefined && edge > 0.7 && close !== undefined && close > 0.3 && close < edge * 0.6 && away === 0, `${edge} ${close} ${away}`);
    assert.ok(tyreShade(x, z + 0.12, HUBS) > 0.5 && tyreShade(x, z + 0.32, HUBS) === 0 && dayShade(1, 1, 1) < 1);
    assert.ok(byDay(x, z) > byDay(0, 0) + 0.08, 'the tyres can be told from the shade under the car');
  }
});

test('the shadow keeps its shape at speed by day and only at day', () => {
  const { material, setDay, setSun, setDown } = footMaterial(new THREE.Texture(), 0.88);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.ok(shader.fragmentShader.includes(`diffuseColor.a = mix(min(diffuseColor.a * ${FOOT_BY_NIGHT} * mix(${FOOT_ALOFT.pale}, 1.0, uFootDown) * footWithin, opacity), (1.0 - `) && shader.fragmentShader.includes(' * opacity / 0.88, uFootDay);'));
  assert.ok(shader.fragmentShader.includes(`diffuseColor.rgb = vec3(${FOOT_BY_DAY.bounce.join(', ')}) * uFootDay * footLit;`) && Math.min(...FOOT_BY_DAY.bounce) > 0.005 && Math.max(...FOOT_BY_DAY.bounce) < 0.05, 'a little light finds its way under the car by day');
  assert.ok(shader.fragmentShader.includes(`texture2D( map, vMapUv, (1.0 - uFootDown) * ${FOOT_ALOFT.blur} )`) && !shader.fragmentShader.includes('#include <map_fragment>'), 'the higher the car, the softer the shadow it leaves on the road');
  assert.ok(FOOT_ALOFT.blur > 3 && FOOT_ALOFT.blur < Math.log2(FOOT_SHADOW.texels[0]) && FOOT_ALOFT.pale > 0.2 && FOOT_ALOFT.pale < 0.7 && FOOT_ALOFT.border < 0.5);
  setDay(0);
  assert.equal(material.blending, THREE.NormalBlending);
  assert.deepEqual(shader.uniforms, { uFootDay: { value: 0 }, uFootSun: { value: 1 }, uFootDown: { value: 1 } });
  setDay(0.4);
  assert.deepEqual([material.blending, material.blendAlpha, material.blendDstAlpha], [THREE.CustomBlending, 0.4, THREE.OneFactor]);
  setDown(0.3);
  setSun(0.6);
  assert.deepEqual(shader.uniforms, { uFootDay: { value: 0.4 }, uFootSun: { value: 0.6 }, uFootDown: { value: 0.3 } });
});

test('under a cloud the contact grows paler with the sun, without a step, and stays darkest at the tyres', () => {
  const scene = new THREE.Scene(), holder = new THREE.Group(), car = new THREE.Group(), sun = new THREE.DirectionalLight(0xffffff, FOOT_BY_DAY.sun[1]);
  scene.add(holder.add(car));
  assert.equal(sunShare(car), 1, 'a scene without a sun keeps the usual contact');
  scene.add(sun);
  assert.equal(sunShare(car), 1);
  let last = 1;
  for (let intensity: number = FOOT_BY_DAY.sun[1]; intensity > FOOT_BY_DAY.sun[0] - 0.1; intensity -= 0.05) {
    sun.intensity = intensity;
    const now = sunShare(car);
    assert.ok(now <= last && last - now < 0.03, `${last} to ${now} at ${intensity}`);
    last = now;
  }
  const { clouded, floor, tyre, sun: [shade, open] } = FOOT_BY_DAY, stronger = 1.5;
  assert.ok(last === 0 && clouded > 0.6 && clouded < 0.95 && tyre.shade * clouded > floor.shade * clouded + 0.1);
  assert.ok(Math.min(DAY.sunIntensity, DUSK.sunIntensity) >= open, 'the open sun of the coast counts as full sun');
  assert.ok(stronger * DAY.sunIntensity * CLOUD_SHADE.left < shade + (open - shade) * 0.2, 'the middle of a cloud counts as shade, also under a sun half as strong again');
});
