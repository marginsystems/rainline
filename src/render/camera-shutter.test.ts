import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import { freshParts, type CraftParts } from '../../sim/mirage/craft.ts';
import { CABIN } from '../camera/cabin-view.ts';
import { CABIN_LIGHT } from '../world/cabin/light.ts';
import { CameraShutter, FOCUS, NEAR_FOCUS_GLSL, nearBlur, SHUTTER, type Mover, type Rolling } from './camera-shutter.ts';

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

test('the tail of the player car blurs while it swings round under the camera, its nose stays sharp, and so does the car on a straight, in a bend and in the seat', () => {
  const swung = (turn: number, back: number, follow = 0, orbit = 0, parts = freshParts()): { readonly share: number; readonly tail: number; readonly nose: number; readonly inside: boolean } => {
    const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter(), vehicle = new THREE.Matrix4(), dt = 1 / 60;
    for (let frame = 0; frame < 40; frame++) {
      const along = -frame * 50 * dt, look = frame * dt * (turn * follow + orbit);
      camera.position.set(Math.sin(look) * back, 2, along + Math.cos(look) * back);
      camera.rotation.set(0, look, 0);
      camera.updateMatrixWorld();
      vehicle.makeRotationY(Math.PI + frame * dt * turn).setPosition(0, 0, along);
      shutter.update(camera, vehicle, dt, 50, true, undefined, parts);
    }
    const trail = (z: number): number => {
      const clip = new THREE.Vector3(0, 0.7, z).applyMatrix4(vehicle).project(camera);
      return Math.abs((clip.clone().applyMatrix4(shutter.swingPreviousClip).x - clip.x) * 0.5 - shutter.swingPivot.x);
    };
    const { x, y, z, w } = shutter.swingBounds, seat = new THREE.Vector3(0, 0.9, 0).applyMatrix4(vehicle).project(camera), u = seat.x * 0.5 + 0.5, v = seat.y * 0.5 + 0.5;
    return { share: shutter.swinging, tail: trail(-2.2), nose: trail(SHUTTER.swing.pivot[2]), inside: u > x && u < z && v > y && v < w };
  };
  const slide = swung(1.4, 5.5);
  assert.ok(slide.share > 0.9 && slide.inside, `${slide.share}`);
  assert.ok(slide.tail > slide.nose * 20 && slide.tail > 0.002, `the tail travels ${slide.tail}, the nose ${slide.nose}`);
  assert.deepEqual([swung(0, 5.5), swung(0.1, 5.5), swung(0.8, 5.5, 1), swung(0, 5.5, 0, 1.2), swung(1.4, 0.4)].map(({ share }) => Number(share.toFixed(3))), [0, 0, 0, 0, 0]);
  const { turning, most, nearest, craft } = SHUTTER.swing;
  assert.ok(Math.abs(swung(1.4, 5.5, 0, 0, { ...freshParts(), tail: 1 }).share - slide.share * craft) < 0.01 && craft < 0.3);
  assert.ok(turning[0] > 0.1 && turning[1] < 1.2 && most < 0.06 && nearest > 2);
});

test('the blur of the player car grows over several frames and starts again after a cut', () => {
  const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter(), vehicle = new THREE.Matrix4(), shares: number[] = [];
  const step = (frame: number, aside = 0): void => {
    camera.position.set(aside, 2, 5.5 - frame * 0.8);
    camera.updateMatrixWorld();
    shutter.update(camera, vehicle.makeRotationY(frame * 0.03).setPosition(aside, 0, -frame * 0.8), 1 / 60, 48, true);
    shares.push(shutter.swinging);
  };
  for (let frame = 0; frame < 30; frame++) step(frame);
  for (let i = 1; i < shares.length; i++) assert.ok((shares[i] ?? 0) - (shares[i - 1] ?? 0) < 0.2, `frame ${i}`);
  assert.ok((shares.at(-1) ?? 0) > 0.9);
  step(30, SHUTTER.cutTravel * 2);
  assert.equal(shares.at(-1), 0);
});

test('the way to the sun is told in the space of each car, and fades with the sun', () => {
  const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter(), sun = new THREE.Vector3(1, 0.5, 0).normalize();
  const vehicle = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 0, -6), key = {}, rival: Mover = { key, matrix: new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(3, 0, -9), half: [1, 0.6, 2.3], centreY: 0.6 };
  camera.updateMatrixWorld();
  shutter.shine(sun, 1);
  shutter.update(camera, vehicle, 1 / 60, 40, true);
  assert.equal(shutter.follow(camera, [rival]), 1);
  assert.ok(Math.abs(shutter.sunward.z - sun.x) < 1e-6 && Math.abs(shutter.sunward.y - sun.y) < 1e-6 && shutter.sunward.w === 1);
  assert.ok(Math.abs((shutter.moverSunward[0]?.z ?? 0) + sun.x) < 1e-6);
  shutter.shine(sun, 0.1);
  assert.ok(shutter.sunward.w > 0 && shutter.sunward.w < 1);
  shutter.shine(undefined, 0);
  assert.equal(shutter.sunward.w, 0);
});

const seenFromSeat = ([x, y, z]: readonly [number, number, number]): { readonly away: number; readonly soft: number } => {
  const { seat, eye, lookAhead, lookDrop } = CABIN, { away: asked, from, to } = FOCUS.eyeLevel, up = y + seat[1] - eye[1], ahead = seat[2] - eye[2] - z, long = Math.hypot(lookAhead, lookDrop);
  const away = Math.max((ahead * lookAhead - up * lookDrop) / long, 0.01), level = eye[1] + up * asked / away;
  return { away, soft: x > 9 ? 0 : nearBlur(away) * (1 - smoothstep(from, to, level)) };
};

test('from the seat the hands and the wheel are soft, the dials, the far dash and everything outside stay sharp', () => {
  const wheel = { at: [0, -0.305, -0.62], up: [0.9135, -0.4067], radius: 0.178 } as const;
  const top = seenFromSeat([0, wheel.at[1] + wheel.up[0] * wheel.radius, wheel.at[2] + wheel.up[1] * wheel.radius]), side = seenFromSeat([wheel.radius, wheel.at[1], wheel.at[2]]);
  for (const { away, soft } of [top, side]) assert.ok(soft >= 1.5 && soft <= 2.5, `the rim at ${away} m is ${soft} px soft`);
  const sleeve = seenFromSeat([-0.2, -0.28, -0.46]), screen = seenFromSeat(CABIN_LIGHT.screen.at), dials = seenFromSeat(CABIN_LIGHT.dial.at);
  assert.ok(sleeve.soft > side.soft && sleeve.soft <= FOCUS.most);
  assert.ok(screen.soft < 1.3 && dials.soft < 0.2, `the screen is ${screen.soft} px soft and the dials ${dials.soft}`);
  assert.equal(seenFromSeat([0.4, -0.22, -1.4]).soft, 0);
  for (const outside of [FOCUS.limit, 1.3, 8, 1600]) assert.equal(nearBlur(outside), 0);
});

test('the frame of the windscreen and the mirror stay sharp although they are closer than the hands', () => {
  const hand = seenFromSeat([0, -0.1, -0.64]);
  for (const place of [[0.3, 0.02, -0.6], [0.5, 0.12, -0.52], [0, 0.18, -0.45]] as const) {
    const { away, soft } = seenFromSeat(place);
    assert.ok(away < hand.away && nearBlur(away) > 2 && soft === 0, `${place} is ${soft} px soft`);
  }
  assert.ok(hand.soft > 1.4);
});

test('the softness comes and goes without a step along the way', () => {
  for (let away = 0.3; away < 1.2; away += 0.002) assert.ok(Math.abs(nearBlur(away) - nearBlur(away + 0.002)) < 0.08 && nearBlur(away) >= nearBlur(away + 0.002));
});

const focusLine = (start: string): string => {
  const found = NEAR_FOCUS_GLSL.split('\n').find((line) => line.trim().startsWith(start));
  assert.ok(found, start);
  return found.trim().slice(start.length).replace(/;$/, '');
};

const maths = 'const { min, max } = Math, clamp = (value, low, high) => min(max(value, low), high);';
const tapWeights = new Function('own', 'blur', 'away', 'reach', 'share', `${maths} const nearer = ${focusLine('float nearer = ')}, inside = ${focusLine('float inside = ')}, over = ${focusLine('float over = ')}; return [inside, over, ${focusLine('whole += ')}];`) as (own: number, blur: number, away: number, reach: number, share: number) => [number, number, number];

function softEdge(near: number, far: number, blur: number, at: number): number {
  const colour = (pixel: number): number => (pixel < 0 ? near : far), soft = (x: number): number => (x < 0 ? blur : 0), light = (value: number): number => 1 / (1 + value);
  const tapped = (x: number): number => {
    const left = Math.floor(x - 0.5), part = x - 0.5 - left;
    return colour(left) * (1 - part) + colour(left + 1) * part;
  };
  const own = soft(at), ring = FOCUS.most * FOCUS.ring, reach = Math.max(own, soft(at + ring), soft(at - ring)), share = reach * reach * Math.PI / FOCUS.taps;
  if (reach <= FOCUS.least) return tapped(at);
  let mine = tapped(at) * light(tapped(at)), mineLight = light(tapped(at)), before = 0, beforeLight = 0, kept = 1, covered = 0, whole = 0;
  for (let i = 0; i < FOCUS.taps; i++) {
    const away = Math.sqrt((i + 0.5) / FOCUS.taps) * reach, x = at + Math.cos(i * FOCUS.turn) * away, tap = tapped(x), [inside, over, all] = tapWeights(own, soft(x), away, reach, share);
    mine += tap * light(tap) * inside;
    mineLight += light(tap) * inside;
    before += tap * light(tap) * over;
    beforeLight += light(tap) * over;
    kept += inside;
    covered += over;
    whole += all;
  }
  const front = Math.min(covered / whole, 1), back = (1 - front) / kept, ahead = front / Math.max(covered, 0.0001);
  return (mine * back + before * ahead) / (mineLight * back + beforeLight * ahead);
}

test('a soft edge runs evenly from one side to the other, with no dark or bright line, however bright the road behind it is', () => {
  assert.ok(focusLine('vec4 both = ').includes('mine * ((1.0 - front) / kept) + before * (front / max(covered, 0.0001))'));
  for (const [near, far] of [[0.05, 1], [0.6, 0.03], [0.05, 16]] as const) for (const blur of [1.5, 2.4, 4]) {
    const row = Array.from({ length: 16 }, (_, i) => softEdge(near, far, blur, i - 7.5)), way = Math.sign(far - near);
    row.forEach((value, i) => assert.ok((value - (row[i - 1] ?? value)) * way >= -1e-9 && value >= Math.min(near, far) - 1e-9 && value <= Math.max(near, far) + 1e-9, `${near} on ${far}, ${blur} px: ${row.map((each) => each.toFixed(3))}`));
    assert.ok(Math.abs((row[0] ?? 0) - near) < 1e-9 && Math.abs((row.at(-1) ?? 0) - far) < 1e-9);
    assert.ok((row[7] ?? 0) !== near && (row[8] ?? 0) !== far, 'both sides of the edge are soft');
  }
});

test('the near focus asks for depth and light only where something near can reach the pixel', () => {
  const order = ['if(scale <= 0.0) return colour;', 'float own = nearBlur(spot)', `if(reach <= ${FOCUS.least.toFixed(6)}) return colour;`, `i < ${FOCUS.taps}`, 'if(!even) blur = nearBlur(at) * scale;'].map((part) => NEAR_FOCUS_GLSL.indexOf(part));
  assert.ok(order.every((at, index) => at > (order[index - 1] ?? 0)), `${order}`);
  assert.equal(NEAR_FOCUS_GLSL.split('lensTap(').length, 2);
});

const TIP = [4.45, 0.6, -0.6] as const, BEYOND = [5.49, 0.6, -0.6] as const, FLYING: CraftParts = { wheels: 1, tail: 1, wings: 1, jet: 1, hull: 0 }, BANKED = 0.7;

function flown(parts: CraftParts | undefined, roll: number): { readonly own: (place: readonly [number, number, number]) => boolean; readonly rival: (place: readonly [number, number, number]) => boolean; readonly shutter: CameraShutter } {
  const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter(), craft = new THREE.Matrix4(), other = new THREE.Matrix4(), key = {};
  for (let frame = 0; frame < 3; frame++) {
    craft.makeRotationFromEuler(new THREE.Euler(0.1, Math.PI, roll, 'YXZ')).setPosition(0, 28, -11 - frame);
    other.makeRotationFromEuler(new THREE.Euler(0.1, Math.PI, -roll, 'YXZ')).setPosition(7, 29, -16 - frame);
    camera.position.set(0, 31, -frame);
    camera.updateMatrixWorld();
    shutter.update(camera, craft, 1 / 60, 60, true, undefined, parts);
    assert.equal(shutter.follow(camera, [{ key, matrix: other, half: SHUTTER.carHalfExtents, centreY: SHUTTER.carCentreY, craft: parts }]), 1);
  }
  const seen = (place: readonly [number, number, number], matrix: THREE.Matrix4): THREE.Vector3 => new THREE.Vector3(...place).applyMatrix4(matrix).project(camera), [wide, tall, long] = SHUTTER.carHalfExtents;
  return {
    shutter,
    own: (place) => {
      const { x, y, z } = seen(place, craft).applyMatrix4(shutter.vehicleFromClip), { low, high, sea } = shutter.craft;
      return Math.abs(x) < wide && Math.abs(y - SHUTTER.carCentreY) < tall && Math.abs(z) < long
        || shutter.craft.state.x > 0 && sea.x * x + sea.y * y + sea.z * z + sea.w >= 0 && low.some((from, i) => Math.abs(x) > from.x && y > from.y && z > from.z && Math.abs(x) < (high[i]?.x ?? 0) && y < (high[i]?.y ?? 0) && z < (high[i]?.z ?? 0));
    },
    rival: (place) => {
      const clip = seen(place, other), u = clip.x * 0.5 + 0.5, v = clip.y * 0.5 + 0.5, [bounds] = shutter.moverBounds, [sizes] = shutter.moverSizes, [fromClip] = shutter.moverFromClip;
      assert.ok(bounds && sizes && fromClip);
      const { x, y, z } = clip.applyMatrix4(fromClip);
      return u > bounds.x && v > bounds.y && u < bounds.z && v < bounds.w && Math.abs(x) < sizes.x && Math.abs(y - sizes.w) < sizes.y && Math.abs(z) < sizes.z;
    },
  };
}

test('the tip of a wing belongs to its craft at any bank, the air a metre beyond it does not, for the player and for a rival', () => {
  for (const roll of [0, BANKED, -BANKED, Math.PI]) for (const side of [-1, 1]) {
    const { own, rival } = flown(FLYING, roll), tip = [TIP[0] * side, TIP[1], TIP[2]] as const, beyond = [BEYOND[0] * side, BEYOND[1], BEYOND[2]] as const;
    assert.deepEqual([own(tip), own(beyond), rival(tip), rival(beyond)], [true, false, true, false], `${roll} ${side}`);
  }
});

test('with everything folded the shutter gives the same numbers as for a car that never flies', () => {
  const plain = flown(undefined, 0).shutter, folded = flown(freshParts(), 0).shutter, unfolded = flown(FLYING, 0);
  for (const name of ['moverSizes', 'moverBounds', 'moverTreads', 'moverPreviousClip', 'moverFromClip'] as const) assert.deepEqual(folded[name], plain[name], name);
  assert.deepEqual([folded.craft.state, folded.craft.least, folded.craft.most, folded.swingBounds], [plain.craft.state, plain.craft.least, plain.craft.most, plain.swingBounds]);
  assert.deepEqual([folded.craft.state.toArray(), folded.moverSizes[0]?.toArray()], [[0, -SHUTTER.carHalfExtents[2], 0, 1], [...SHUTTER.carHalfExtents, SHUTTER.carCentreY]]);
  assert.deepEqual([flown(freshParts(), 0).own(TIP), unfolded.own(TIP)], [false, true]);
});

test('the short blur of a turn reaches from wing tip to wing tip, so no edge runs through a wing in a barrel roll', () => {
  const { shutter } = flown(FLYING, BANKED), folded = flown(freshParts(), BANKED).shutter, wide = ({ x, z }: THREE.Vector4): number => z - x;
  assert.ok(wide(shutter.swingBounds) > wide(folded.swingBounds) * 1.8, `${wide(shutter.swingBounds)} ${wide(folded.swingBounds)}`);
});

test('the wheels of a flying rival are folded away, so nothing on its flanks spins', () => {
  const camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), shutter = new CameraShutter(), rolling: Rolling = { wheels: new THREE.Vector4(1.3, 0.34, -1.3, 0.34), rates: new THREE.Vector2(180, 180) }, key = {};
  const spun = (craft: CraftParts): number => {
    for (let frame = 0; frame < 3; frame++) {
      camera.position.z = -frame;
      camera.updateMatrixWorld();
      shutter.update(camera, new THREE.Matrix4(), 1 / 60, 60, true);
      shutter.follow(camera, [{ key, matrix: new THREE.Matrix4().makeTranslation(2, 0, -12 - frame), half: SHUTTER.carHalfExtents, centreY: SHUTTER.carCentreY, rolling, craft }]);
    }
    return shutter.moverCalm[0]?.y ?? 0;
  };
  assert.ok(spun(freshParts()) > 0.05);
  assert.equal(spun(FLYING), 0);
});
