import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { buzz, Driver, DRIVER } from './driver.ts';

const STEP = 1 / 60, CENTRE = [0, -0.305, -0.62] as const;

function cabin(): THREE.Group {
  const scene = new THREE.Group();
  for (const name of ['Wheel', 'PaddleUp', 'PaddleDown', 'HandRight', 'HandLeft', 'ArmRight', 'ArmLeft']) {
    const part = new THREE.Object3D();
    part.name = name;
    if (name.startsWith('Arm')) part.position.set(name === 'ArmRight' ? 0.154 : -0.154, -0.229, -0.553);
    else {
      part.position.set(...CENTRE);
      part.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.4189);
    }
    scene.add(part);
  }
  return scene;
}

const part = (scene: THREE.Object3D, name: string): THREE.Object3D => scene.getObjectByName(name) ?? new THREE.Object3D();
const STILL = { steer: 0, speedKmh: 0, gear: 0, jolt: 0 };

test('at rest everything stays where the model puts it', () => {
  const scene = cabin(), before = scene.children.map(({ position, quaternion }) => [position.clone(), quaternion.clone()] as const), driver = new Driver(scene);
  driver.update(STILL, STEP);
  scene.children.forEach(({ position, quaternion }, i) => {
    const [place, turn] = before[i] ?? [position, quaternion];
    assert.ok(position.distanceTo(place) < 1e-9 && quaternion.angleTo(turn) < 1e-6, scene.children[i]?.name);
  });
});

test('a left turn lifts the right hand and lowers the left, and the arms follow the wrists', () => {
  const scene = cabin(), driver = new Driver(scene), right = part(scene, 'ArmRight'), left = part(scene, 'ArmLeft'), last = [right.position.clone(), left.position.clone()];
  for (let i = 0; i < 40; i++) {
    driver.update({ ...STILL, steer: 1, speedKmh: 200 }, STEP);
    [right, left].forEach((arm, k) => {
      const from = last[k];
      if (!from) return;
      assert.ok(arm.position.distanceTo(from) < 0.05);
      from.copy(arm.position);
    });
  }
  assert.ok(right.position.y > -0.17 && left.position.y < -0.27);
});

test('a gear up pulls the right paddle toward the driver and lets it go again', () => {
  const scene = cabin(), driver = new Driver(scene), up = part(scene, 'PaddleUp'), down = part(scene, 'PaddleDown');
  let most = 0, other = 0;
  const wheel = part(scene, 'Wheel');
  for (let i = 0; i < 60; i++) {
    driver.update({ ...STILL, gear: 1 }, STEP);
    most = Math.max(most, up.quaternion.angleTo(wheel.quaternion));
    other = Math.max(other, down.quaternion.angleTo(wheel.quaternion));
  }
  assert.ok(most > DRIVER.paddle.swing * 0.5 && most < DRIVER.paddle.swing * 1.2, `${most}`);
  assert.ok(other < 1e-6);
  assert.ok(up.quaternion.angleTo(wheel.quaternion) < 0.004);
  const tip = new THREE.Vector3(0.12, 0, 0).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -DRIVER.paddle.swing));
  assert.ok(tip.z > 0);
});

test('the wheel hums at speed and is still when parked', () => {
  assert.ok(Math.abs(buzz(1.3, 20)) < 1e-12);
  let most = 0;
  for (let time = 0; time < 2; time += 0.01) most = Math.max(most, Math.abs(buzz(time, 280)));
  assert.ok(most > 0.0008 && most <= DRIVER.shake.share);
});
