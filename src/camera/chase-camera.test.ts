import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCar } from '../../sim/car.ts';
import { buildTrack, DUSK_CIRCUIT } from '../../sim/track.ts';
import { CHASE, ChaseCamera } from './chase-camera.ts';

const track = buildTrack(DUSK_CIRCUIT);
const DT = 1 / 60;

function settledCamera(car: ReturnType<typeof createCar>): { rig: ChaseCamera; camera: THREE.PerspectiveCamera } {
  const rig = new ChaseCamera();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  rig.setMode('chase', car);
  for (let i = 0; i < 90; i++) rig.update(camera, car, car.x, car.z, car.yaw, DT);
  return { rig, camera };
}

test('defaults to far chase view at the expected follow distance', () => {
  const car = createCar(track);
  const { camera } = settledCamera(car);
  const offset = Math.hypot(camera.position.x - car.x, camera.position.z - car.z);
  const expected = CHASE.distance + CHASE.farExtraDistance;
  assert.ok(Math.abs(offset - expected) < 0.15, `offset ${offset} vs ${expected}`);
});

test('low-speed and reverse turns swing the chase camera more calmly than high-speed turns', () => {
  const slowCar = createCar(track);
  slowCar.yaw = 0;
  const slow = settledCamera(slowCar);
  slowCar.yaw = 0.6;
  slowCar.speed = 3;
  slowCar.forwardSpeed = -3;
  slowCar.vx = -Math.sin(0.6) * 3;
  slowCar.vz = -Math.cos(0.6) * 3;
  slow.rig.update(slow.camera, slowCar, slowCar.x, slowCar.z, slowCar.yaw, 0.1);
  const slowAngle = Math.atan2(slowCar.x - slow.camera.position.x, slowCar.z - slow.camera.position.z);

  const fastCar = createCar(track);
  fastCar.yaw = 0;
  const fast = settledCamera(fastCar);
  fastCar.yaw = 0.6;
  fastCar.speed = 35;
  fastCar.forwardSpeed = 35;
  fastCar.vx = Math.sin(0.6) * 35;
  fastCar.vz = Math.cos(0.6) * 35;
  fast.rig.update(fast.camera, fastCar, fastCar.x, fastCar.z, fastCar.yaw, 0.1);
  const fastAngle = Math.atan2(fastCar.x - fast.camera.position.x, fastCar.z - fast.camera.position.z);

  assert.ok(Math.abs(slowAngle) < Math.abs(fastAngle) * 0.65, `slow ${slowAngle} vs fast ${fastAngle}`);
});

test('drifting shifts the camera look direction toward the slide direction and confinement lifts the camera', () => {
  const car = createCar(track);
  car.x = 0;
  car.z = 0;
  car.yaw = 0;
  const straight = settledCamera(car);
  const straightDir = new THREE.Vector3();
  straight.camera.getWorldDirection(straightDir);

  const driftCar = createCar(track);
  driftCar.x = 0;
  driftCar.z = 0;
  driftCar.yaw = 0;
  driftCar.drifting = true;
  driftCar.speed = 25;
  driftCar.forwardSpeed = 20;
  driftCar.slip = 0.6;
  driftCar.vx = 15;
  driftCar.vz = 20;
  const drifting = settledCamera(driftCar);
  const driftDir = new THREE.Vector3();
  drifting.camera.getWorldDirection(driftDir);
  assert.ok(driftDir.x > straightDir.x + 0.1, `expected drift look right: ${driftDir.x} vs ${straightDir.x}`);

  const baseY = drifting.camera.position.y;
  drifting.rig.confine = () => 2;
  for (let i = 0; i < 45; i++) drifting.rig.update(drifting.camera, driftCar, driftCar.x, driftCar.z, driftCar.yaw, DT);
  assert.ok(drifting.camera.position.y > baseY + 0.6, `expected lift above ${baseY}, got ${drifting.camera.position.y}`);
});
