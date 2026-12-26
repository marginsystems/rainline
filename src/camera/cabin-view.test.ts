import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CABIN, CABIN_FEEL, cabinPath, cabinShows, CabinView, eyesOver, headUp } from './cabin-view.ts';

const STILL = { longAccel: 0, latAccel: 0, yawRate: 0, climb: 0 };
const behind = new THREE.Vector3(0, 2.4, -7), ahead = new THREE.Vector3(0, 1, 4);

test('the fly-in starts at the outside camera and ends in the seat', () => {
  const out = new THREE.Vector3();
  assert.deepEqual(cabinPath(0, behind, out).toArray(), behind.toArray());
  cabinPath(1, behind, out).toArray().forEach((value, i) => assert.ok(Math.abs(value - (CABIN.eye[i] ?? 0)) < 1e-9));
});

test('the eye is a hand ahead of the point the cabin is built around', () => {
  const eye = new THREE.Vector3(...CABIN.eye), seat = new THREE.Vector3(...CABIN.seat);
  assert.ok(eye.z > seat.z && eye.distanceTo(seat) < 0.12, `${eye.distanceTo(seat)} m`);
});

test('the fly-in goes round the side of the car, never through the roof', () => {
  const out = new THREE.Vector3();
  let widest = 0;
  for (let share = 0; share <= 1; share += 0.02) {
    cabinPath(share, behind, out);
    widest = Math.max(widest, out.x);
    if (Math.abs(out.z) < 1 && Math.abs(out.x) < 0.7) assert.ok(out.y < 1.2, `${share} at ${out.y}`);
  }
  assert.ok(widest > 1);
});

test('the view moves without a jump and settles in the seat', () => {
  const view = new CabinView(), car = new THREE.Object3D(), last = behind.clone();
  car.updateMatrixWorld(true);
  for (let i = 0; i < 90; i++) {
    view.step(true, 1 / 60);
    const { position } = view.update(car, STILL, behind, ahead, false, 1 / 60);
    assert.ok(position.distanceTo(last) < 0.5, `frame ${i} moved ${position.distanceTo(last)}`);
    last.copy(position);
  }
  assert.ok(view.settled);
  assert.ok(last.distanceTo(new THREE.Vector3(...CABIN.eye)) < 1e-6);
});

test('braking and landing push the head, within limits', () => {
  const view = new CabinView(), car = new THREE.Object3D();
  car.updateMatrixWorld(true);
  view.step(true, 10);
  let pose = view.pose;
  for (let i = 0; i < 60; i++) pose = view.update(car, { longAccel: -400, latAccel: 400, yawRate: 0, climb: -400 }, behind, ahead, false, 1 / 60);
  assert.ok(pose.position.z > CABIN.eye[2]);
  assert.ok(pose.position.x > CABIN.eye[0]);
  assert.ok(pose.position.distanceTo(new THREE.Vector3(...CABIN.eye)) <= CABIN.maxShift * Math.sqrt(3) + 1e-6);
});

test('the cabin gets the same push as the head, as a share of the most it can move', () => {
  const view = new CabinView(), car = new THREE.Object3D();
  car.updateMatrixWorld(true);
  view.sit();
  for (let i = 0; i < 120; i++) view.update(car, { longAccel: -400, latAccel: 6, yawRate: 0, climb: 0, jolt: 0.02 }, behind, ahead, false, 1 / 60);
  assert.ok(Math.abs(CABIN_FEEL.surge - 1) < 1e-6 && CABIN_FEEL.sway > 0.2 && CABIN_FEEL.sway < 0.6);
  assert.equal(CABIN_FEEL.jolt, 0.02);
  assert.equal(CABIN_FEEL.road, 1);
});

test('the head tilts into a bend, never far enough to feel sick', () => {
  const view = new CabinView(), car = new THREE.Object3D();
  car.updateMatrixWorld(true);
  view.sit();
  let pose = view.pose;
  for (let i = 0; i < 120; i++) pose = view.update(car, { longAccel: 0, latAccel: 60, yawRate: 0, climb: 0 }, behind, ahead, false, 1 / 60);
  assert.ok(pose.up.x > 0.01 && pose.up.x < 0.02);
});

test('in a banked flight the head tilts 60 percent as far as the seat', () => {
  const car = new THREE.Object3D(), up = new THREE.Vector3();
  for (const bank of [-0.72, -0.2, 0, 0.4, 0.72]) {
    car.rotation.set(0, 0, bank, 'YXZ');
    car.updateMatrixWorld();
    headUp(bank, up).transformDirection(car.matrixWorld);
    assert.ok(Math.abs(Math.atan2(-up.x, up.y) - bank * 0.6) < 1e-9, `${bank}`);
  }
});

test('the eyes stay on the horizon a little, but never look over the edge of the roof', () => {
  const view = new CabinView(), car = new THREE.Object3D(), way = new THREE.Vector3(), turned = new THREE.Quaternion();
  const over = (nose: number): number => {
    car.rotation.x = nose;
    car.updateMatrixWorld(true);
    view.sit();
    let pose = view.pose;
    for (let i = 0; i < 120; i++) pose = view.update(car, STILL, behind, ahead, false, 1 / 60);
    way.subVectors(pose.target, pose.position).applyQuaternion(car.getWorldQuaternion(turned).invert());
    return Math.atan2(way.y, way.z);
  };
  const level = over(0);
  assert.ok(over(0.05) - level > 0.015 && over(0.05) - level < 0.025);
  for (const nose of [0.2, 0.5]) assert.ok(over(nose) - level < CABIN.maxTip + 0.005, `${nose}`);
  assert.ok(over(-0.2) - level < -CABIN.maxTip);
  assert.ok(eyesOver(-0.09, 1) > -CABIN.maxTip && eyesOver(-0.09, 0) === -0.09 && Math.abs(eyesOver(0.001, 0) - eyesOver(-0.001, 0)) < 0.0021);
});

test('the body hides only once the eye is inside it', () => {
  assert.deepEqual(cabinShows(5, true), { body: true, cabin: false });
  assert.deepEqual(cabinShows(1.5, true), { body: true, cabin: false });
  assert.deepEqual(cabinShows(0.9, true), { body: true, cabin: true });
  assert.deepEqual(cabinShows(0.2, true), { body: false, cabin: true });
});

test('the hood camera keeps the car body although it sits near the driver', () => {
  assert.deepEqual(cabinShows(0.2, false), { body: true, cabin: false });
});
