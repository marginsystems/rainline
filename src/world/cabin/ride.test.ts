import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { RIDE, ridePose, rideWith } from './ride.ts';

const CALM = { surge: 0, sway: 0, sink: 0, jolt: 0, road: 1 }, eye = new THREE.Vector3(0.34, 1.075, -0.12);

test('a parked cabin is still', () => {
  assert.deepEqual(ridePose(CALM, 3, 0), { dive: 0, roll: 0, rise: 0 });
});

test('the nose dives under braking and the car leans out of a bend', () => {
  const root = new THREE.Object3D(), nose = new THREE.Vector3(0.34, 1.075, 2), leftSill = new THREE.Vector3(1.2, 1.075, -0.12);
  rideWith(root, eye, ridePose({ ...CALM, surge: 1, sway: 1 }, 0, 0));
  root.updateMatrixWorld(true);
  assert.ok(nose.clone().applyMatrix4(root.matrixWorld).y < nose.y);
  assert.ok(leftSill.clone().applyMatrix4(root.matrixWorld).y > leftSill.y);
  assert.ok(eye.clone().applyMatrix4(root.matrixWorld).distanceTo(eye) < 1e-9);
});

test('at full speed the dash trembles by about a pixel, and far less without a road under the wheels', () => {
  const trembles = (road: number): number => {
    let most = 0;
    for (let time = 0; time < 1; time += 0.004) most = Math.max(most, Math.abs(ridePose({ ...CALM, road }, time, 300).rise));
    return most;
  };
  assert.ok(trembles(1) > 0.0003 && trembles(1) <= RIDE.buzz.metres);
  assert.ok(Math.abs(trembles(0) - trembles(1) * RIDE.buzz.aloft) < 1e-9);
});
