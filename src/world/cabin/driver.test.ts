import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { buzz, Driver, DRIVER, nudge } from './driver.ts';
import { TOUCH } from './touch.ts';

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

for (const speedKmh of [0, 200]) test(`the sleeve and the glove meet at the wrist however far the wheel is turned at ${speedKmh} km/h, and no wrist breaks`, () => {
  const scene = cabin(), rest = { right: part(scene, 'ArmRight').position.clone(), left: part(scene, 'ArmLeft').position.clone() }, driver = new Driver(scene);
  let most = 0;
  for (let i = 0; i < 420; i++) {
    driver.update({ ...STILL, speedKmh, steer: Math.sin(i / 30) }, STEP);
    for (const side of ['right', 'left'] as const) {
      const name = side === 'right' ? 'Right' : 'Left', hand = part(scene, `Hand${name}`), arm = part(scene, `Arm${name}`), { uBend, uWrist } = driver.hands[side], { x, y, z, w } = uBend.value;
      const [out, down, back] = DRIVER.elbow, along = new THREE.Vector3(side === 'right' ? out : -out, down, back).sub(rest[side]).normalize();
      const inHand = along.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.4189)).applyAxisAngle(new THREE.Vector3(x, y, z), w).applyQuaternion(hand.quaternion);
      assert.ok(inHand.distanceTo(along.clone().applyQuaternion(arm.quaternion)) < 1e-4, `${side} at ${i}`);
      assert.ok(uWrist.value.clone().applyQuaternion(hand.quaternion).add(hand.position).distanceTo(arm.position) < 1e-9);
      most = Math.max(most, w);
    }
  }
  assert.ok(most > 0.1 && most < 0.62, `the wrist bends by ${most}`);
});

test('a hand opens to slide and closes again without a jump', () => {
  const scene = cabin(), driver = new Driver(scene);
  let last = 0, open = 0;
  for (let i = 0; i < 240; i++) {
    driver.update({ ...STILL, steer: Math.min(i / 40, 1) }, STEP);
    const { value } = driver.hands.right.uOpen;
    assert.ok(Math.abs(value - last) < 0.4, `${i}: ${last} to ${value}`);
    last = value;
    open = Math.max(open, value);
  }
  assert.ok(open > 0.8 && last < 0.5, `${open} ${last}`);
});

test('at speed the hands hold the wheel loosely and each in its own way, in a fast turn both close', () => {
  const scene = cabin(), driver = new Driver(scene), [right, left] = driver.palms, { uOpen } = driver.hands.right;
  assert.ok(right && left);
  for (let i = 0; i < 600; i++) driver.update({ ...STILL, speedKmh: 150 }, STEP);
  assert.ok(left.y - right.y > 0.01 && left.y - right.y < 0.05, `${left.y - right.y}`);
  assert.ok(uOpen.value > driver.hands.left.uOpen.value && uOpen.value < 0.35, `${uOpen.value}`);
  const rim = new THREE.Vector3(...CENTRE), held = right.distanceTo(rim), relaxed = uOpen.value;
  assert.ok(Math.abs(held - Math.hypot(...TOUCH.palm)) < 0.004 && Math.abs(left.distanceTo(rim) - Math.hypot(...TOUCH.palm)) < 0.004);
  for (let i = 0, last = relaxed; i < 12; i++, last = uOpen.value) {
    driver.update({ ...STILL, speedKmh: 150, steer: 1 }, STEP);
    assert.ok(Math.abs(uOpen.value - last) < 0.05, `${last} to ${uOpen.value}`);
  }
  assert.ok(uOpen.value < relaxed * 0.8, `${relaxed} to ${uOpen.value}`);
});

test('on a straight road the hands correct a little all the time, in millimetres and never in a jump', () => {
  const scene = cabin(), driver = new Driver(scene), [palm] = driver.palms, last = new THREE.Vector3(), heights: number[] = [];
  assert.ok(palm);
  for (let i = 0; i < 1200; i++) {
    driver.update({ ...STILL, speedKmh: Math.min(i / 2, 150) }, STEP);
    if (i > 0) assert.ok(palm.distanceTo(last) < 0.0015, `${palm.distanceTo(last)} m at ${i}`);
    last.copy(palm);
    if (i > 600) heights.push(palm.y);
  }
  const moved = Math.max(...heights) - Math.min(...heights);
  assert.ok(moved > 0.0015 && moved < 0.006, `${moved}`);
  assert.ok(Math.abs(nudge(1.3, DRIVER.nudge.fromKmh)) < 1e-12);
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

test('the shade of the hands goes where the hands go', () => {
  const scene = cabin(), driver = new Driver(scene), [right, left] = driver.palms, last = driver.palms.map((palm) => palm.clone());
  assert.ok(right && left);
  driver.update(STILL, STEP);
  assert.ok(Math.abs(right.x + left.x) < 1e-9 && Math.abs(right.y - left.y) < 1e-9 && Math.abs(right.distanceTo(new THREE.Vector3(...CENTRE)) - Math.hypot(...TOUCH.palm)) < 1e-9);
  for (let i = 0; i < 40; i++) {
    driver.palms.forEach((palm, k) => { last[k]?.copy(palm); });
    driver.update({ ...STILL, steer: 1, speedKmh: 200 }, STEP);
    driver.palms.forEach((palm, k) => { assert.ok(i === 0 || palm.distanceTo(last[k] ?? palm) < 0.05); });
  }
  assert.ok(right.y > left.y + 0.1);
});

test('the wheel hums at speed and is still when parked', () => {
  assert.ok(Math.abs(buzz(1.3, 20)) < 1e-12);
  let most = 0;
  for (let time = 0; time < 2; time += 0.01) most = Math.max(most, Math.abs(buzz(time, 280)));
  assert.ok(most > 0.0008 && most <= DRIVER.shake.share);
});
