import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { wrapAngle } from '../../sim/math.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { bareModel } from '../../test/bare-model.ts';
import { flySky } from '../../test/sky-run.ts';
import { RENDER } from '../render/stage.ts';
import { COWL, createCowl } from '../world/cabin/hull.ts';
import { CRAFT_SCENES, craftPace, craftShot, sceneShare } from './craft-view.ts';

const DEGREES = 180 / Math.PI, LID = { low: 0.5, from: 1.35, wide: 0.95, level: 0.72, front: 1.78, every: 0.25, dark: 0.12 } as const;

interface Worst {
  readonly move: number;
  readonly turn: number;
  readonly zoom: number;
  readonly tilt: number;
  readonly back: number;
  readonly aside: number;
  readonly frames: number;
}

async function worst(view: string, fps: number, more: { rollAt?: number; aspect?: number; thumbs?: boolean } = {}): Promise<Worst> {
  const place = new THREE.Vector3(), last = new THREE.Vector3(), facing = new THREE.Quaternion(), right = new THREE.Vector3(), seen = new THREE.Vector3();
  let move = 0, turn = 0, zoom = 0, tilt = 0, back = 0, aside = 0, fov = 0, yaw = 0, frames = 0;
  await flySky({ view, fps, ...more }, ({ camera, body, route, car }) => {
    place.copy(camera.position).sub(body.position);
    if (++frames > 30) {
      move = Math.max(move, place.distanceTo(last));
      turn = Math.max(turn, (camera.quaternion.angleTo(facing) - Math.abs(wrapAngle(car.yaw - yaw))) * DEGREES);
      zoom = Math.max(zoom, Math.abs(camera.fov - fov));
      if (route.way === 'sky') {
        right.set(1, 0, 0).applyQuaternion(camera.quaternion);
        tilt = Math.max(tilt, Math.abs(Math.asin(right.y)) * DEGREES);
        back = Math.max(back, place.length());
        if (route.along > SKY.climbs) aside = Math.max(aside, Math.abs(seen.set(0, 0.6, 0).applyMatrix4(body.matrixWorld).project(camera).x));
      }
    }
    last.copy(place);
    facing.copy(camera.quaternion);
    fov = camera.fov;
    yaw = car.yaw;
  });
  return { move, turn, zoom, tilt, back, aside, frames };
}

test('behind the craft the camera never jumps between two frames and the horizon stays calm', async () => {
  for (const view of ['chase', 'far']) for (const fps of [60, 30]) {
    const { move, turn, zoom, tilt, back, aside, frames } = await worst(view, fps), slow = 60 / fps, said = `${view} ${fps}: ${JSON.stringify({ move, turn, zoom, tilt, back, aside })}`;
    assert.ok(frames > 300, said);
    assert.ok(move < 0.6 * slow && turn < 2 * slow && zoom < 0.9 * slow, said);
    assert.ok(tilt < 18 && tilt > 5 && back < 17 && aside < 0.5, said);
  }
});

test('from the hood and the seat the picture tilts with the craft without a jump', async () => {
  for (const view of ['hood', 'cockpit']) {
    const { move, turn, tilt } = await worst(view, 60), said = `${view}: ${JSON.stringify({ move, turn, tilt })}`;
    assert.ok(move < 0.35 && turn < 3 && tilt > 20, said);
  }
});

function lidOf(car: THREE.Object3D): THREE.Mesh {
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const, kept: number[] = [];
  car.updateMatrixWorld(true);
  car.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || node.material.name !== 'Paint') return;
    const { attributes: { position }, index } = node.geometry, count = index?.count ?? position.count;
    for (let i = 0; i < count; i += 3) {
      corners.forEach((corner, k) => corner.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(node.matrixWorld));
      if (corners.every(({ x, y, z }) => y > LID.low && z > LID.from && Math.abs(x) < LID.wide)) for (const corner of corners) kept.push(...corner.toArray());
    }
  });
  return new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(kept, 3)), new THREE.MeshBasicMaterial({ name: 'Lid' }));
}

test('over the bonnet the picture ends on the lid or on the dark plate under it, never on the sea behind them', async () => {
  const car = await bareModel('public/models/strada.glb'), lid = lidOf(car), cowl = createCowl(), eye = new THREE.Vector3(), way = new THREE.Vector3(), axis = new THREE.Vector3(), inside = new THREE.Matrix4(), corner = new THREE.Vector2(), cast = new THREE.Raycaster();
  let clock = 0, looks = 0, dark = 0, wide = -1;
  const open: string[] = [], first = (parts: THREE.Object3D[]): THREE.Intersection | undefined => cast.intersectObjects(parts, true).find(({ point }) => point.sub(eye).dot(axis) >= RENDER.near);
  await flySky({ view: 'hood', speed: 60 }, ({ camera, body, route }) => {
    clock += 1 / 60;
    if (clock < LID.every) return;
    clock = 0;
    inside.copy(body.matrixWorld).invert();
    camera.getWorldDirection(axis).transformDirection(inside);
    eye.copy(camera.position).applyMatrix4(inside);
    for (let across = -1; across <= 1; across += 0.25) for (let up = -1; up <= -0.55; up += 0.15) {
      cast.setFromCamera(corner.set(across, up), camera);
      way.copy(cast.ray.direction).transformDirection(inside);
      const reach = (eye.y - LID.level) / Math.max(-way.y, 1e-6), at = eye.z + way.z * reach;
      if (at > LID.front || Math.abs(eye.x + way.x * reach) > COWL.half) continue;
      cast.set(eye, way);
      const seen = first([lid, cowl]) ?? first([car]);
      looks++;
      if (!seen) open.push(`${route.along.toFixed(0)}: ${across} ${up.toFixed(2)}`);
      if (seen?.object === cowl) dark++;
      wide = Math.max(wide, seen?.object === cowl ? up : -1);
    }
  });
  assert.ok(looks > 600, `${looks} looks`);
  assert.deepEqual(open, []);
  assert.ok(dark < looks * LID.dark && wide < -0.8, `${dark} of ${looks} on the plate, up to ${wide}`);
});

test('a barrel roll turns the craft, not the player', async () => {
  const { tilt, turn } = await worst('chase', 60, { rollAt: SKY.leaps + 170 });
  assert.ok(tilt < 20 && turn < 2.2, `${tilt} ${turn}`);
});

test('an upright screen keeps the craft near the middle of the picture, from the leap to the wheels', async () => {
  for (const [aspect, view] of [[390 / 844, 'chase'], [390 / 844, 'far'], [3 / 4, 'chase']] as const) {
    const { back, move, aside } = await worst(view, 60, { aspect });
    assert.ok(back > 9 && back < 20 && move < 0.7 && aside < 0.3, `${view} ${aspect}: ${back} ${move} ${aside}`);
  }
});

test('on a flat phone the craft stays in the middle, clear of the dial on the left and the buttons on the right', async () => {
  const spot = new THREE.Vector3(), aspect = 366 / 229;
  for (const view of ['chase', 'far']) {
    let aside = 0, lowest = 1, tip = 0;
    await flySky({ view, aspect, thumbs: true }, ({ camera, body, route }) => {
      if (route.along < SKY.leaps - 10 || route.along > SKY.wheels + 40) return;
      const { x, y } = spot.set(0, 0.6, 0).applyMatrix4(body.matrixWorld).project(camera);
      aside = Math.max(aside, Math.abs(x));
      lowest = Math.min(lowest, y);
      if (route.craft && route.craft.parts.wings > 0.9) for (const side of [-4.4, 4.4]) tip = Math.max(tip, Math.abs(spot.set(side, 0.7, -0.4).applyMatrix4(body.matrixWorld).project(camera).x));
    });
    assert.ok(aside < 0.16 && lowest > -0.4 && tip < 0.56, `${view}: ${aside} ${lowest} ${tip}`);
    const { move, turn, zoom } = await worst(view, 60, { aspect, thumbs: true });
    assert.ok(move < 0.6 && turn < 2 && zoom < 0.9, `${view}: ${move} ${turn} ${zoom}`);
  }
});

test('time slows for the wings, the towers and the wheels only, and always eases', () => {
  const paces: number[] = [];
  for (let along = SKY.parts; along < SKY.merges; along++) paces.push(craftPace(along, 58));
  const at = (along: number): number => paces[Math.round(along - SKY.parts)] ?? 1;
  assert.ok(at(SKY.leaps + 22) < 0.6 && at(SKY.wheels) < 0.75 && at(SKY.crosses - 30) < 0.85);
  assert.equal(at(SKY.climbs), 1);
  assert.equal(at(SKY.splashes), 1);
  assert.equal(at(SKY.splashes + 80), 1);
  for (const [i, pace] of paces.entries()) assert.ok(Math.abs(pace - (paces[i - 1] ?? pace)) < 0.08, String(SKY.parts + i));
});

test('every scene of the flight eases in and out and is gone on the road', () => {
  const shot = { distance: 0, height: 0, side: 0, aim: 0, ahead: 0, look: 0, turn: 0, fov: 0 };
  for (const along of [SKY.parts, SKY.merges]) assert.deepEqual(Object.values(craftShot(along, 16 / 9, shot)).map(Math.abs), Object.values(shot).map(() => 0));
  for (const scene of Object.values(CRAFT_SCENES)) for (let along = SKY.parts; along < SKY.merges; along++) assert.ok(Math.abs(sceneShare(along + 1, scene) - sceneShare(along, scene)) < 0.08);
});

test('a reset on the ramp, in the air, in the dive, on the water or on the slipway shows the craft at once', async () => {
  const spot = new THREE.Vector3(), eye = new THREE.Vector3(), before = new THREE.Vector3(), turned = new THREE.Quaternion();
  let since = Infinity, cuts = 0;
  await flySky({ resets: [1380, 1550, SKY.dives + 50, 1900, SKY.closes - 75] }, ({ route, body, camera, cut }) => {
    since = cut ? 0 : since + 1;
    eye.copy(camera.position).sub(body.position);
    if (cut) {
      const { x, y, z } = spot.set(0, 0.6, 0).applyMatrix4(body.matrixWorld).project(camera);
      assert.ok(Math.abs(x) < 0.4 && Math.abs(y) < 0.6 && z < 1, `${route.along}: ${x}, ${y}`);
      cuts++;
    } else if (since < 120) assert.ok(eye.distanceTo(before) < 0.35 && THREE.MathUtils.radToDeg(camera.quaternion.angleTo(turned)) < 2, `${route.along}: ${eye.distanceTo(before)}`);
    before.copy(eye);
    turned.copy(camera.quaternion);
  });
  assert.equal(cuts, 5);
});
