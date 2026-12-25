import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { RIVALS } from '../../sim/mirage/rivals.ts';
import { carHull } from '../../sim/world/car-hull.ts';
import { DAY, DUSK, NIGHT } from '../world/mirage/sky.ts';
import { fleetCar } from '../world/rival-fleet.ts';
import { castClose, CLOSE_SHADOW, CLOSE_VIEW, closeView, lendCloseViews, lookClose, WIDE_SHARE } from './close-shadow.ts';
import { createShadowLight } from './sky.ts';

const SIZE = 4096, WIDE = { mapSize: SIZE, halfExtent: 150, distance: 520 } as const;
const sunAt = (direction: readonly [number, number, number]): THREE.OrthographicCamera => {
  const sun = createShadowLight(new THREE.Scene(), { direction, colour: 0xffffff, intensity: 1, halfExtent: 74, wide: WIDE, distance: 240 });
  sun.setMapSize(SIZE);
  sun.follow(40, -90, 6);
  sun.light.updateMatrixWorld(true);
  sun.light.target.updateMatrixWorld(true);
  sun.light.shadow.updateMatrices(sun.light);
  return sun.light.shadow.camera;
};
const carAt = (yaw: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(yaw).setPosition(43, 6.2, -84);

test('a car is drawn into its tile exactly where the road looks for its shadow', () => {
  const sun = sunAt(DAY.sun), car = carAt(0.7), look = lookClose(car, sun, 2, new THREE.Matrix4()), [middleX = 0, middleY = 0, nearer = 0, taller = 0] = closeView(2), drawn = new THREE.Vector3(), seen = new THREE.Vector3();
  for (const [x, y, z] of [[0, 0.55, 0], [1, 0, 2.2], [-1, 1.1, -2.2], [0.4, 0.8, -1]] as const) {
    drawn.set(x, y, z).applyMatrix4(car).applyMatrix4(look).applyMatrix4(sun.projectionMatrix);
    seen.set(x, y, z).applyMatrix4(car).applyMatrix4(sun.matrixWorldInverse).applyMatrix4(sun.projectionMatrix).multiplyScalar(0.5).addScalar(0.5);
    assert.ok(Math.abs((seen.x - middleX) * nearer - drawn.x / 2) < 1e-4 && Math.abs((seen.y - middleY) * taller - drawn.y / 2) < 1e-4, `${x} ${y} ${z}`);
    assert.ok(Math.abs(seen.z - (drawn.z * 0.5 + 0.5)) < 1e-6, 'as deep as in the wide view');
  }
});

test('the whole shadow of every car fits its tile, whichever way it drives and wherever the sun stands', () => {
  const cars = ['strada', ...RIVALS.grid.map((_, seat) => fleetCar(seat).id)].map((id) => carHull(id)), corner = new THREE.Vector3();
  assert.equal(cars.length, CLOSE_SHADOW.views);
  for (const { sun: way } of [DAY, DUSK, NIGHT]) {
    const sun = sunAt(way);
    for (let turn = 0; turn < 360; turn += 5) {
      const car = carAt(THREE.MathUtils.degToRad(turn)), look = lookClose(car, sun, 0, new THREE.Matrix4());
      for (const { pieces, tall } of cars) for (const { xs, zs, count } of pieces) for (let i = 0; i < count; i++) for (const y of [0, tall]) {
        corner.set(xs[i] ?? 0, y, zs[i] ?? 0).applyMatrix4(car).applyMatrix4(look).applyMatrix4(sun.projectionMatrix);
        assert.ok(Math.max(Math.abs(corner.x), Math.abs(corner.y)) < CLOSE_SHADOW.edge * 2, `${way.join()} turned ${turn}: ${corner.x.toFixed(2)} ${corner.y.toFixed(2)}`);
      }
    }
  }
});

test('the shadow of a car is several times sharper than the wide view', () => {
  const wide = WIDE.halfExtent * 2 / SIZE, [across, along] = CLOSE_SHADOW.reach;
  assert.ok(across * 2 / (SIZE / CLOSE_SHADOW.views) < wide / 8 && along * 2 / (SIZE * CLOSE_SHADOW.strip) < wide / 6);
});

test('a car draws into its own tile and leaves the wide view as it was', () => {
  const sun = sunAt(DAY.sun), car = new THREE.Object3D(), mesh = new THREE.Mesh(), seen: number[][] = [], group = new THREE.Group() as never;
  const renderer = { getRenderTarget: () => ({ width: SIZE }), state: { viewport: (at: THREE.Vector4) => { seen.push(at.toArray()); } } } as unknown as THREE.WebGLRenderer;
  car.matrixWorld.copy(carAt(0.3));
  mesh.matrixWorld.copy(car.matrixWorld);
  castClose(mesh, car, 3);
  mesh.onBeforeShadow(renderer, new THREE.Scene(), sun, sun, mesh.geometry, mesh.material as THREE.Material, group);
  mesh.onAfterShadow(renderer, new THREE.Scene(), sun, sun, mesh.geometry, mesh.material as THREE.Material, group);
  assert.deepEqual(seen, [[SIZE * 0.75, SIZE * WIDE_SHARE, SIZE / 4, SIZE * CLOSE_SHADOW.strip], [0, 0, SIZE, SIZE * WIDE_SHARE]]);
  assert.ok(new THREE.Vector3(0, CLOSE_SHADOW.middle, 0).applyMatrix4(mesh.modelViewMatrix).setZ(0).length() < 1e-3);
});

test('every surface that takes sunlight reads the same four views', () => {
  lendCloseViews();
  const copies = ['standard', 'physical', 'lambert'].map((name) => THREE.UniformsUtils.clone(THREE.ShaderLib[name]?.uniforms ?? {})[CLOSE_VIEW]?.value);
  assert.ok(copies.every((copy) => copy instanceof Float32Array && copy === copies[0] && copy.length === CLOSE_SHADOW.views * 4));
});
