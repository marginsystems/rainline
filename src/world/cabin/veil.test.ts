import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CABIN, cabinShows, CabinView } from '../../camera/cabin-view.ts';
import { veilShade } from './veil.ts';

test('the body only swaps for the cabin while the picture is dark', () => {
  const edge = CABIN.bodyHiddenWithin;
  for (const away of [-0.05, -0.001, 0.001, 0.05]) assert.equal(veilShade(edge + away, true), 1);
  assert.equal(veilShade(0, true), 0);
  assert.equal(veilShade(2, true), 0);
  assert.equal(veilShade(edge, false), 0);
});

test('getting in and out darkens and clears over several frames', () => {
  const view = new CabinView(), car = new THREE.Object3D(), eye = new THREE.Vector3(...CABIN.eye), still = { longAccel: 0, latAccel: 0, yawRate: 0, climb: 0 };
  car.updateMatrixWorld(true);
  for (const inside of [true, false]) {
    let last = 0, body = inside, swaps = 0, dark = 0;
    for (let i = 0; i < 80; i++) {
      view.step(inside, 1 / 60);
      const far = view.update(car, still, new THREE.Vector3(0, 2.4, -7), new THREE.Vector3(0, 1, 4), false, 1 / 60).position.distanceTo(eye), boarding = view.active, shade = veilShade(far, boarding), shows = cabinShows(far, boarding);
      assert.ok(Math.abs(shade - last) < 0.55, `${inside} frame ${i}: ${last} to ${shade}`);
      if (shows.body !== body) {
        swaps++;
        assert.ok(shade > 0.98 && last > 0.6, `${inside} swap at ${last} to ${shade}`);
      }
      if (shade > 0.9) dark++;
      body = shows.body;
      last = shade;
    }
    assert.equal(swaps, 1);
    assert.ok(dark < 14, `${dark} dark frames`);
  }
});
