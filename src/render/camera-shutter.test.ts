import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CameraShutter, SHUTTER, type Mover, type Rolling } from './camera-shutter.ts';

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

interface Chase {
  readonly trail: number;
  readonly world: number;
  readonly count: number;
  readonly inside: boolean;
  readonly calm: THREE.Vector3;
}

function chase(carSpeed: number, options: { readonly side?: number; readonly ahead?: number; readonly jump?: number; readonly rolling?: Rolling; readonly others?: readonly number[] } = {}): Chase {
  const { side = 2.6, ahead = 6, jump = 0, rolling, others = [] } = options, speed = 60, hz = 60;
  const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter(), road = new THREE.Matrix4(), key = {};
  const mover = (z: number): Mover => ({ key, matrix: new THREE.Matrix4().makeTranslation(side, 0, z), half: SHUTTER.carHalfExtents, centreY: SHUTTER.carCentreY, rolling }), crowd = others.map((metres) => ({ key: {}, metres }));
  const frame = (carZ: number): number => {
    camera.updateMatrixWorld();
    shutter.update(camera, road, 1 / hz, speed, true);
    return shutter.follow(camera, [mover(carZ), ...crowd.map((other) => ({ ...mover(camera.position.z - other.metres), key: other.key }))]);
  };
  camera.position.set(0, 1.5, 0);
  frame(-ahead);
  camera.position.z -= speed / hz;
  const z = -ahead - carSpeed / hz - jump, count = frame(z), slot = others.filter((metres) => metres < ahead).length, clip = new THREE.Vector3(side, 0.8, z).project(camera), [previous, box, bounds, calm] = [shutter.moverPreviousClip[slot], shutter.moverFromClip[slot], shutter.moverBounds[slot], shutter.moverCalm[slot]];
  assert.ok(previous && box && bounds && calm);
  const u = clip.x * 0.5 + 0.5, v = clip.y * 0.5 + 0.5, trail = clip.clone().applyMatrix4(previous).setZ(0).distanceTo(clip.clone().setZ(0)), world = clip.clone().applyMatrix4(shutter.previousClipFromClip).setZ(0).distanceTo(clip.clone().setZ(0));
  assert.ok(clip.clone().applyMatrix4(box).distanceTo(new THREE.Vector3(0, 0.8, 0)) < 1e-6);
  return { trail, world, count, inside: u > bounds.x && u < bounds.z && v > bounds.y && v < bounds.w, calm };
}

test('a car keeping pace with the camera stays sharp while the road beside it streaks', () => {
  const level = chase(60);
  assert.equal(level.count, 1);
  assert.ok(level.inside);
  assert.ok(level.world > 0.05 && level.trail < level.world * 0.02, `${level.trail} of ${level.world}`);
});

test('an oncoming car streaks more than the road, and a car that was just put somewhere else does not', () => {
  const oncoming = chase(-30), placed = chase(60, { jump: SHUTTER.moverCut + 30 });
  assert.ok(oncoming.trail > oncoming.world * 1.2, `${oncoming.trail} of ${oncoming.world}`);
  assert.ok(Math.abs(placed.trail - placed.world) < 1e-9);
});

test('a rival that passes you is calm, an oncoming or a parked car is not, and nothing switches between them', () => {
  assert.ok(chase(60).calm.x === 1 && chase(48).calm.x === 1 && chase(72).calm.x === 1);
  assert.ok(chase(-30).calm.x === 0 && chase(0).calm.x === 0);
  let before = chase(0).calm.x;
  for (let speed = 0.5; speed <= 60; speed += 0.5) {
    const { x } = chase(speed).calm;
    assert.ok(x >= before && x - before < 0.04, `${speed}: ${before} to ${x}`);
    before = x;
  }
});

test('a car takes the trail of the road before it leaves the cars that are followed', () => {
  const near = chase(75, { ahead: SHUTTER.moverReach * (1 - SHUTTER.moverEase) - 1 }), leaving = chase(75, { ahead: SHUTTER.moverReach - 0.4 });
  assert.ok(near.trail < near.world * 0.6 && Math.abs(leaving.trail - leaving.world) < leaving.world * 0.01, `${near.trail} of ${near.world}, ${leaving.trail} of ${leaving.world}`);
  const row = Array.from({ length: SHUTTER.movers }, (_, i) => 6 + i * 4), last = row[SHUTTER.movers - 1] ?? 0, squeezed = chase(75, { ahead: last - 0.3, others: row });
  assert.equal(squeezed.count, SHUTTER.movers);
  assert.ok(Math.abs(squeezed.trail - squeezed.world) < squeezed.world * 0.02, `${squeezed.trail} of ${squeezed.world}`);
});

test('the wheels of a rival leave a short arc in the way they turn, and only while the picture is blurred', () => {
  const rolling: Rolling = { wheels: new THREE.Vector4(1.36, 0.35, -1.36, 0.36), rates: new THREE.Vector2(170, 20) }, { calm } = chase(60, { rolling });
  assert.equal(calm.y, SHUTTER.spinMost);
  assert.ok(Math.abs(calm.z - 20 * SHUTTER.exposureSeconds * SHUTTER.spinShare) < 1e-9);
  assert.deepEqual([chase(60).calm.y, chase(60).calm.z], [0, 0]);
  const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter();
  camera.updateMatrixWorld();
  shutter.update(camera, new THREE.Matrix4(), 1 / 60, 60, true);
  shutter.follow(camera, [{ key: {}, matrix: new THREE.Matrix4().makeTranslation(1, 0, -9), half: SHUTTER.carHalfExtents, centreY: SHUTTER.carCentreY, rolling }]);
  assert.deepEqual([shutter.moverCalm[0]?.y, shutter.moverCalm[0]?.z], [0, 0]);
  assert.deepEqual(shutter.moverWheels[0]?.toArray(), rolling.wheels.toArray());
});

function bend(share: number): { trail: number; world: number } {
  const radius = 60, speed = 30, hz = 60, camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter(), key = {};
  const place = (object: THREE.Object3D, angle: number, height: number, turn: number): void => {
    object.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    object.rotation.y = turn - angle;
    object.updateMatrixWorld();
  };
  const rival = new THREE.Object3D(), step = speed / hz / radius;
  for (const frame of [0, 1]) {
    place(camera, frame * step, 1.5, Math.PI);
    place(rival, 0.25 + frame * step * share, 0, 0);
    shutter.update(camera, new THREE.Matrix4(), 1 / hz, speed, true);
    shutter.follow(camera, [{ key, matrix: rival.matrixWorld.clone(), half: SHUTTER.carHalfExtents, centreY: SHUTTER.carCentreY }]);
  }
  const clip = new THREE.Vector3(0, 0.8, 0).applyMatrix4(rival.matrixWorld).project(camera), [previous] = shutter.moverPreviousClip, flat = clip.clone().setZ(0);
  assert.ok(previous && Math.abs(clip.x) < 1 && clip.z < 1);
  return { trail: clip.clone().applyMatrix4(previous).setZ(0).distanceTo(flat), world: clip.clone().applyMatrix4(shutter.previousClipFromClip).setZ(0).distanceTo(flat) };
}

test('a rival followed round a bend stays sharp, and a car parked there streaks exactly like the road', () => {
  const followed = bend(1), parked = bend(0);
  assert.ok(followed.trail < followed.world * 0.1, `${followed.trail} of ${followed.world}`);
  assert.ok(parked.world > 0.002 && Math.abs(parked.trail - parked.world) < 1e-9, `${parked.trail} of ${parked.world}`);
});

test('only the nearest cars are followed, and one around the camera covers the whole picture', () => {
  const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter();
  camera.position.y = SHUTTER.carCentreY;
  camera.updateMatrixWorld();
  shutter.update(camera, new THREE.Matrix4(), 1 / 60, 40, true);
  const at = (z: number): Mover => ({ key: { z }, matrix: new THREE.Matrix4().makeTranslation(0, 0, z), half: SHUTTER.carHalfExtents, centreY: SHUTTER.carCentreY });
  assert.equal(shutter.follow(camera, [-SHUTTER.moverReach - 1, -60, -50, -40, -30, -20, -10, 0].map(at)), SHUTTER.movers);
  const [around] = shutter.moverBounds;
  assert.ok(around && around.x <= 0 && around.y <= 0 && around.z >= 1 && around.w >= 1);
  for (const bounds of shutter.moverBounds.slice(1)) assert.ok(bounds.x > 0 && bounds.z < 1 && bounds.x < bounds.z && bounds.y < bounds.w);
  assert.equal(shutter.follow(camera, []), 0);
});

test('a companion far ahead keeps a slot of its own beside the nearest cars', () => {
  const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter(), far = SHUTTER.moverReach + 40;
  const at = (metres: number): Mover => ({ key: {}, matrix: new THREE.Matrix4().makeTranslation(0, 0, -metres), half: SHUTTER.carHalfExtents, centreY: SHUTTER.carCentreY });
  const cars = Array.from({ length: SHUTTER.movers + 2 }, (_, i) => at(6 + i * 4)), companion = at(far), roof = new THREE.Vector3(0, 0.8, -far);
  camera.updateMatrixWorld();
  shutter.update(camera, new THREE.Matrix4(), 1 / 60, 40, true);
  assert.equal(shutter.follow(camera, cars), SHUTTER.movers);
  assert.equal(shutter.follow(camera, [companion]), 0);
  assert.equal(shutter.follow(camera, [], [companion]), 1);
  assert.equal(shutter.follow(camera, cars, [companion]), SHUTTER.movers);
  const own = shutter.moverFromClip[SHUTTER.movers - 1];
  assert.ok(own && roof.project(camera).applyMatrix4(own).distanceTo(new THREE.Vector3(0, 0.8, 0)) < 1e-4);
});

test('the outline of a car follows the tread of each wheel, also when the wheels hang in the air', () => {
  const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter(), road = new THREE.Matrix4(), underside = SHUTTER.carCentreY - SHUTTER.carHalfExtents[1], ahead = 9;
  const hanging = new THREE.Vector4(-0.05, -0.06, -0.075, -0.07);
  camera.position.y = 1.4;
  camera.updateMatrixWorld();
  shutter.update(camera, road, 1 / 60, 40, true);
  assert.deepEqual(shutter.treads.toArray(), [underside, underside, underside, underside]);
  shutter.update(camera, road, 1 / 60, 40, true, hanging);
  assert.deepEqual(shutter.treads.toArray(), hanging.toArray());
  const lowest = (treads?: THREE.Vector4): number => {
    assert.equal(shutter.follow(camera, [{ key: {}, matrix: new THREE.Matrix4().makeTranslation(0, 0, -ahead), half: SHUTTER.carHalfExtents, centreY: SHUTTER.carCentreY, treads }]), 1);
    return shutter.moverBounds[0]?.y ?? Number.NaN;
  };
  const foot = new THREE.Vector3(0, hanging.z, SHUTTER.carHalfExtents[2] - ahead).project(camera).y * 0.5 + 0.5;
  assert.ok(lowest(hanging) <= foot);
  assert.deepEqual(shutter.moverTreads[0]?.toArray(), hanging.toArray());
  assert.ok(lowest() > foot);
  assert.deepEqual(shutter.moverTreads[0]?.toArray(), [underside, underside, underside, underside]);
});

test('a car behind the camera takes no slot, and the ones in view keep their own motion', () => {
  const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter(), clip = new THREE.Vector3();
  camera.updateMatrixWorld();
  shutter.update(camera, new THREE.Matrix4(), 1 / 60, 40, true);
  const at = (z: number): Mover => ({ key: { z }, matrix: new THREE.Matrix4().makeTranslation(1, 0, z), half: SHUTTER.carHalfExtents, centreY: SHUTTER.carCentreY });
  assert.equal(shutter.follow(camera, [at(6), at(-12)]), 1);
  const [fromClip] = shutter.moverFromClip;
  assert.ok(fromClip && clip.set(1, 0.8, -12).project(camera).applyMatrix4(fromClip).distanceTo(new THREE.Vector3(0, 0.8, 0)) < 1e-6);
});
