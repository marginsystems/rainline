import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCar } from '../../sim/car.ts';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { createCraft } from '../../sim/mirage/craft.ts';
import { createWays, SKY } from '../../sim/mirage/sky-way.ts';
import { buildTrack, MIDNIGHT_LOOP, sampleAt } from '../../sim/track.ts';
import type { Route } from '../road-route.ts';
import { CHASE, ChaseCamera } from './chase-camera.ts';

const track = buildTrack(MIDNIGHT_LOOP);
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

test('the camera glides closer and lower while the car slides, and out again when it grips', () => {
  const car = createCar(track), { nearer, lower, wider } = CHASE.driftClose;
  Object.assign(car, { x: 0, z: 0, yaw: 0, vx: 0, vz: 30, speed: 30, forwardSpeed: 30 });
  const { rig, camera } = settledCamera(car), look = (): readonly [number, number, number] => [Math.hypot(camera.position.x, camera.position.z), camera.position.y, camera.fov];
  const run = (frames: number): number => {
    let most = 0;
    for (let i = 0; i < frames; i++) {
      const [before] = look();
      rig.update(camera, car, 0, 0, 0, DT);
      most = Math.max(most, Math.abs(look()[0] - before));
    }
    return most;
  };
  run(120);
  const [far, high, narrow] = look();
  Object.assign(car, { drifting: true, slip: 0.6 });
  const step = run(150), [near, low, wide] = look();
  assert.ok(Math.abs(far - near - nearer) < 0.02 && Math.abs(high - low - lower) < 0.02 && Math.abs(wide - narrow - wider) < 0.05, `${far - near} nearer, ${high - low} lower, ${wide - narrow} wider`);
  assert.ok(step < 0.06, `${step} m in one frame`);
  Object.assign(car, { drifting: false, slip: 0 });
  run(200);
  assert.ok(Math.abs(look()[0] - far) < 0.02 && Math.abs(look()[1] - high) < 0.02);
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

test('upshifting and nitrous ignition inject a momentary FOV and distance punch', () => {
  const car = createCar(track);
  car.speed = 34;
  car.forwardSpeed = 34;
  car.vz = 34;
  car.gear = 2;
  car.longAccel = 5;
  const { rig, camera } = settledCamera(car);
  const steadyFov = camera.fov;
  const steadyDist = Math.hypot(camera.position.x - car.x, camera.position.z - car.z);

  car.gear = 3;
  for (let i = 0; i < 3; i++) rig.update(camera, car, car.x, car.z, car.yaw, DT);
  assert.ok(camera.fov > steadyFov + 0.15, `expected upshift FOV punch: ${camera.fov} vs ${steadyFov}`);
  const shiftDist = Math.hypot(camera.position.x - car.x, camera.position.z - car.z);
  assert.ok(shiftDist > steadyDist + 0.02, `expected upshift distance punch: ${shiftDist} vs ${steadyDist}`);

  car.boosting = true;
  for (let i = 0; i < 4; i++) rig.update(camera, car, car.x, car.z, car.yaw, DT);
  const boostSurgeFov = camera.fov;
  assert.ok(boostSurgeFov > steadyFov + 1.5, `expected nitrous surge FOV: ${boostSurgeFov} vs ${steadyFov}`);
});

test('high-speed cornering shifts the chase camera slightly toward the outside of the turn', () => {
  const straightCar = createCar(track);
  straightCar.x = 0;
  straightCar.z = 0;
  straightCar.yaw = 0;
  straightCar.speed = 36;
  straightCar.forwardSpeed = 36;
  straightCar.vz = 36;
  const straight = settledCamera(straightCar);

  const leftCar = createCar(track);
  leftCar.x = 0;
  leftCar.z = 0;
  leftCar.yaw = 0;
  leftCar.speed = 36;
  leftCar.forwardSpeed = 36;
  leftCar.vz = 36;
  leftCar.latAccel = 14;
  const leftTurn = settledCamera(leftCar);

  assert.ok(leftTurn.camera.position.x < straight.camera.position.x - 0.15, `expected outside-right camera offset: ${leftTurn.camera.position.x} vs ${straight.camera.position.x}`);
});

test('switching directly to chase before the first update snaps behind the car instead of blending from origin', () => {
  const car = createCar(track);
  car.x = 120;
  car.z = -80;
  car.yaw = 0;
  const rig = new ChaseCamera();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  rig.setMode('chase', car);
  rig.update(camera, car, car.x, car.z, car.yaw, DT);
  const expected = CHASE.distance + CHASE.farExtraDistance;
  const offset = Math.hypot(camera.position.x - car.x, camera.position.z - car.z);
  assert.ok(Math.abs(offset - expected) < 0.25, `expected immediate chase offset ${expected}, got ${offset}`);
  assert.ok(camera.position.y > CHASE.height, `expected elevated chase camera, got y=${camera.position.y}`);
});

test('nitro ignition shakes once per press, including a quick second press', () => {
  const car = createCar(track);
  const { rig, camera } = settledCamera(car);
  const pulses: number[] = [];
  const shake = rig.shake.bind(rig);
  rig.shake = (amount) => { pulses.push(amount); shake(amount); };
  for (const boosting of [false, true, true, true, false, true]) {
    car.boosting = boosting;
    rig.update(camera, car, car.x, car.z, car.yaw, DT);
  }
  assert.deepEqual(pulses, [CHASE.boostShake, CHASE.boostShake]);
});

test('turn anticipation leads the aim without swinging the rig or tugging while reversing', () => {
  const car = createCar(track);
  car.yaw = 0;
  car.speed = 20;
  car.forwardSpeed = 20;
  car.vz = 20;
  const straight = settledCamera(car);
  car.yawRate = 2;
  const right = settledCamera(car);
  car.yawRate = -2;
  const left = settledCamera(car);
  const direction = ({ camera }: typeof straight): number => camera.getWorldDirection(new THREE.Vector3()).x;
  assert.deepEqual(right.camera.position, straight.camera.position);
  assert.deepEqual(left.camera.position, straight.camera.position);
  assert.ok(direction(right) > 0.065 && direction(right) < 0.11);
  assert.ok(Math.abs(direction(right) + direction(left)) < 1e-8);
  car.forwardSpeed = -8;
  car.vz = -8;
  assert.ok(Math.abs(direction(settledCamera(car))) < 1e-8);
});

test('respawning during the orbit blend frames the new spawn immediately', () => {
  const car = createCar(track);
  const rig = new ChaseCamera();
  const camera = new THREE.PerspectiveCamera();
  rig.update(camera, car, car.x, car.z, car.yaw, DT);
  rig.setMode('chase', car);
  rig.shake(1);
  car.x += 200;
  car.z -= 140;
  car.yaw = Math.PI / 2;
  rig.snapAfterRespawn(car);
  rig.update(camera, car, car.x, car.z, car.yaw, DT);
  assert.ok(Math.abs(car.x - camera.position.x - CHASE.distance - CHASE.farExtraDistance) < 1e-8);
  assert.ok(Math.abs(car.z - camera.position.z) < 1e-8);
});

const coast = buildTrack(MIRAGE_COAST);

function onCoast(station: number, speed = 40): ReturnType<typeof createCar> {
  const point = sampleAt(coast, Math.round(station / coast.spacing));
  return Object.assign(createCar(coast), {
    x: point.x, z: point.z, yaw: Math.atan2(point.tx, point.tz),
    progress: point.s, speed, forwardSpeed: speed, vx: point.tx * speed, vz: point.tz * speed,
  });
}

function anticipation(car: ReturnType<typeof createCar>, aspect = 16 / 9, view: 'chase' | 'far' | 'hood' = 'chase', grounded = true, course = coast, route: Route | null = null): number {
  const plain = settledCamera(car), guided = settledCamera(car);
  guided.rig.course = course;
  const aim = ({ rig, camera }: typeof guided): THREE.Vector3 => {
    rig.chooseView(view);
    rig.ride = { grounded };
    rig.route = route;
    camera.aspect = aspect;
    for (let frame = 0; frame < 120; frame++) rig.update(camera, car, car.x, car.z, car.yaw, DT);
    return camera.getWorldDirection(new THREE.Vector3());
  };
  const offset = aim(plain).cross(aim(guided)).y;
  assert.deepEqual(plain.camera.position, guided.camera.position);
  assert.equal(plain.camera.fov, guided.camera.fov);
  return offset;
}

test('both chase views show the approaching corner before steering and stay quiet on the bridge', () => {
  for (const view of ['chase', 'far'] as const) {
    const approach = anticipation(onCoast(95), 16 / 9, view), opposite = anticipation(onCoast(390), 16 / 9, view);
    assert.ok(approach < -0.014 && opposite > 0.017, String([approach, opposite]));
    assert.ok(Math.abs(anticipation(onCoast(1500), 16 / 9, view)) < 0.0001);
  }
  const full = anticipation(onCoast(890)), narrow = anticipation(onCoast(890), 0.5);
  assert.ok(full < -0.06 && full > -0.08 && Math.abs(narrow / full - 0.5) < 0.01);
});

test('a slide, reverse, wrong direction, flight and hood view leave the player in control of aim', () => {
  const car = onCoast(890);
  assert.equal(anticipation(car, 1, 'hood'), 0);
  assert.equal(anticipation(car, 1, 'chase', false), 0);
  assert.equal(anticipation(onCoast(890, 8)), 0);
  assert.equal(anticipation({ ...car, drifting: true, slip: 0.7 }), 0);
  assert.equal(anticipation({ ...car, forwardSpeed: -40 }), 0);
  assert.equal(anticipation({ ...car, yaw: car.yaw + Math.PI, vx: -car.vx, vz: -car.vz }), 0);
});

test('the way over the sea shows its own bends, and with wings or a hull out the aim stays with the pilot', () => {
  const { sky } = createWays(coast), along = SKY.parts + 6, point = sampleAt(sky.track, Math.round(along / sky.track.spacing)), craft = createCraft();
  const car = Object.assign(createCar(sky.track), { x: point.x, z: point.z, yaw: Math.atan2(point.tx, point.tz), progress: point.s, speed: 40, forwardSpeed: 40, vx: point.tx * 40, vz: point.tz * 40 });
  const route: Route = { way: 'sky', along, station: along, index: Math.round(along / sky.track.spacing), lateral: 0, height: 0, craft, ahead: 0, split: 0 };
  assert.ok(anticipation(car, 16 / 9, 'chase', true, sky.track, route) > 0.017);
  craft.lead = 1;
  assert.equal(anticipation(car, 16 / 9, 'chase', true, sky.track, route), 0);
});

test('looking aside or behind overrides the bend, and steering keeps the existing combined limit', () => {
  const car = onCoast(890);
  for (const behind of [false, true]) {
    const plain = settledCamera(car), guided = settledCamera(car);
    guided.rig.course = coast;
    for (const { rig, camera } of [plain, guided]) {
      for (let i = 0; i < 60; i++) rig.update(camera, car, car.x, car.z, car.yaw, DT);
      if (behind) rig.lookBack(true);
      else rig.turn(150, 0);
      rig.update(camera, car, car.x, car.z, car.yaw, DT);
    }
    assert.ok(guided.camera.quaternion.equals(plain.camera.quaternion));
  }
  assert.equal(anticipation({ ...car, yawRate: -2 }), 0);
});

test('bend aim eases in at the same rate across frame rates and clears on respawn', () => {
  const sweep = (hz: number): number => {
    const car = onCoast(890), { rig, camera } = settledCamera(car);
    rig.course = coast;
    const initial = camera.getWorldDirection(new THREE.Vector3());
    let previous = 0;
    for (let i = 0; i < hz / 2; i++) {
      rig.update(camera, car, car.x, car.z, car.yaw, 1 / hz);
      const offset = initial.clone().cross(camera.getWorldDirection(new THREE.Vector3())).y;
      assert.ok(offset < previous && previous - offset < 0.011);
      previous = offset;
    }
    const straight = onCoast(1500);
    rig.snapAfterRespawn(straight);
    rig.update(camera, straight, straight.x, straight.z, straight.yaw, DT);
    const direction = camera.getWorldDirection(new THREE.Vector3());
    assert.ok(Math.abs(direction.x * Math.cos(straight.yaw) - direction.z * Math.sin(straight.yaw)) < 0.0001);
    return previous;
  };
  assert.ok(Math.abs(sweep(30) - sweep(120)) < 0.0001);
});

test('far chase stays behind the coupe and eases into acceleration without cutting views', () => {
  const car = createCar(track);
  car.yaw = 0;
  const { camera, rig } = settledCamera(car);
  assert.ok(car.z - camera.position.z >= 7);
  const initial = camera.fov;
  car.speed = car.forwardSpeed = car.vz = 50;
  car.longAccel = 10;
  car.boosting = true;
  rig.update(camera, car, car.x, car.z, 0, DT);
  assert.ok(camera.fov > initial && camera.fov < initial + 1.2);
  for (let i = 0; i < 120; i++) {
    rig.update(camera, car, car.x, car.z, 0, DT);
    assert.ok(car.z - camera.position.z > 6.95);
  }
  assert.ok(camera.fov > initial + 7 && camera.fov < initial + 13);
});

test('a course may pick the opening view until the player picks one', () => {
  const car = createCar(track), rig = new ChaseCamera(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const reach = (): number => {
    for (let i = 0; i < 240; i++) rig.update(camera, car, car.x, car.z, car.yaw, DT);
    return Math.hypot(camera.position.x - car.x, camera.position.z - car.z);
  };
  rig.setMode('chase', car);
  const far = reach();
  rig.startView('chase');
  const near = reach();
  assert.ok(far - near > CHASE.farExtraDistance * 0.8, `${far} ${near}`);
  assert.equal(rig.cycleView(), 'far');
  rig.startView('chase');
  assert.ok(Math.abs(reach() - far) < 0.1);
});

test('the cockpit is skipped on V when the car has none', () => {
  const rig = new ChaseCamera();
  assert.equal(rig.cycleView(), 'hood');
  assert.equal(rig.cycleView(), 'chase');
  rig.cabin = new THREE.Object3D();
  rig.cycleView();
  rig.cycleView();
  assert.equal(rig.cycleView(), 'cockpit');
});

test('a cockpit view falls back to the near camera on a course whose car has none', () => {
  const car = createCar(track), { rig, camera } = settledCamera(car);
  rig.cabin = new THREE.Object3D();
  rig.cycleView();
  assert.equal(rig.cycleView(), 'cockpit');
  rig.cabin = null;
  rig.update(camera, car, car.x, car.z, car.yaw, DT);
  assert.equal(rig.cycleView(), 'far');
});

test('only the cockpit view boards the car, the hood view stays outside', () => {
  const car = createCar(track), { rig, camera } = settledCamera(car);
  rig.cabin = new THREE.Object3D();
  assert.equal(rig.cycleView(), 'hood');
  rig.update(camera, car, car.x, car.z, car.yaw, DT);
  assert.equal(rig.boarding, false);
  assert.equal(rig.cycleView(), 'cockpit');
  rig.update(camera, car, car.x, car.z, car.yaw, DT);
  assert.equal(rig.boarding, true);
});

test('a blow builds up over a few frames instead of moving the camera at once', () => {
  const car = createCar(track), pair = [settledCamera(car), settledCamera(car)] as const, [shaken, still] = pair;
  shaken.rig.shake(1);
  const apart = Array.from({ length: 20 }, () => {
    for (const { rig, camera } of pair) rig.update(camera, car, car.x, car.z, car.yaw, DT);
    return shaken.camera.position.distanceTo(still.camera.position);
  }), most = Math.max(...apart);
  assert.ok(most > 0.1 && (apart[0] ?? 1) < most / 3, `${apart.map((metres) => metres.toFixed(3))}`);
});

test('a hard landing on the water swings the eyes of the driver and never throws them in one frame', () => {
  const { sky } = createWays(coast), along = SKY.splashes + 6, index = Math.round(along / sky.track.spacing), point = sampleAt(sky.track, index);
  const car = Object.assign(createCar(sky.track), { x: point.x, z: point.z, yaw: Math.atan2(point.tx, point.tz), progress: point.s, speed: 50, forwardSpeed: 50, vx: point.tx * 50, vz: point.tz * 50 });
  for (const lands of [90, 93, 97]) {
    const craft = Object.assign(createCraft(), { kind: 'boat', lead: 1, afloat: 1 }), rig = new ChaseCamera(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), cabin = new THREE.Object3D(), last = new THREE.Vector3(), eye = new THREE.Vector3(), steps: number[] = [];
    cabin.position.set(car.x, 0, car.z);
    cabin.rotation.y = car.yaw;
    cabin.updateMatrixWorld();
    rig.cabin = cabin;
    rig.ride = { grounded: false };
    rig.route = { way: 'sky', along, station: along, index, lateral: 0, height: 0, craft, ahead: 0, split: 0 };
    rig.film('view=cockpit');
    rig.setMode('chase', car);
    for (let i = 0; i < lands + 40; i++) {
      if (i === lands) craft.splash = 10;
      rig.update(camera, car, car.x, car.z, car.yaw, DT);
      cabin.worldToLocal(eye.copy(camera.position));
      if (i >= lands) steps.push(eye.distanceTo(last));
      last.copy(eye);
    }
    const most = Math.max(...steps);
    assert.ok(most > 0.008 && most < 0.02 && (steps[0] ?? 1) < 0.014, `${steps.slice(0, 12).map((metres) => (metres * 1000).toFixed(1))} mm`);
  }
});

test('shakes come back with the camera as it leaves the finish view, not in one frame', () => {
  const car = createCar(track), pair = [settledCamera(car), settledCamera(car)] as const, [shaken, still] = pair;
  const apart = (): number => {
    for (const { rig, camera } of pair) rig.update(camera, car, car.x, car.z, car.yaw, DT);
    return shaken.camera.position.distanceTo(still.camera.position);
  };
  for (const { rig } of pair) rig.setMode('finish', car);
  for (let i = 0; i < 300; i++) apart();
  for (const { rig } of pair) rig.setMode('chase', car);
  shaken.rig.shake(1);
  const first = apart();
  for (let i = 0; i < CHASE.blendSeconds / DT; i++) apart();
  shaken.rig.shake(1);
  const later = apart();
  assert.ok(first > 0 && first < later * 0.1, `${first} ${later}`);
});
