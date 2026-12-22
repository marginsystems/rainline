import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CameraShutter, SHUTTER } from './camera-shutter.ts';

test('integrated camera travel produces a larger trail for a near post and consistent exposure across frame rates', () => {
  const road = new THREE.Matrix4();
  function exposure(hz: number, depth: number): number {
    const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600);
    const shutter = new CameraShutter(), point = new THREE.Vector3(0.9, 0, -depth);
    camera.updateMatrixWorld();
    assert.equal(shutter.update(camera, road, 1 / hz, 24, true), 0);
    camera.position.x = 24 / hz;
    camera.updateMatrixWorld();
    const scale = shutter.update(camera, road, 1 / hz, 24, true);
    const clip = point.clone().project(camera);
    assert.ok(clip.clone().applyMatrix4(shutter.vehicleFromClip).distanceTo(point) < 1e-8);
    return (clip.clone().applyMatrix4(shutter.previousClipFromClip).x - clip.x) * scale;
  }
  assert.ok(exposure(60, 5) > exposure(60, 50) * 9);
  assert.ok(Math.abs(exposure(30, 5) - exposure(120, 5)) < 1e-8);
});

test('the first frame, cuts, tier changes, pauses and parking clear the shutter history', () => {
  const camera = new THREE.PerspectiveCamera(), shutter = new CameraShutter(), model = new THREE.Matrix4();
  const step = (speed = 18, dt = 1 / 60, enabled = true): number => {
    camera.updateMatrixWorld();
    return shutter.update(camera, model, dt, speed, enabled);
  };
  assert.equal(step(), 0);
  assert.ok(step() > 0);
  camera.position.x += SHUTTER.cutTravel;
  assert.equal(step(), 0);
  camera.rotateY(Math.PI);
  assert.equal(step(), 0);
  assert.equal(step(0), 0);
  assert.equal(step(), 0);
  assert.equal(step(18, 1), 0);
  assert.equal(step(18, 1 / 60, false), 0);
  assert.equal(step(), 0);
  assert.ok(step() > 0);
  shutter.reset();
  assert.equal(step(), 0);
});

test('the car can still be found on screen on tiers without a shutter', () => {
  const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter();
  const vehicle = new THREE.Matrix4().makeTranslation(3, 0, -8), roof = new THREE.Vector3(0.4, 1.1, -0.5);
  camera.updateMatrixWorld();
  assert.equal(shutter.update(camera, vehicle, 1 / 60, 40, false), 0);
  const clip = roof.clone().applyMatrix4(vehicle).project(camera);
  assert.ok(clip.applyMatrix4(shutter.vehicleFromClip).distanceTo(roof) < 1e-6);
});
