import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCar } from '../../sim/car.ts';
import { buildTrack, MIDNIGHT_LOOP } from '../../sim/track.ts';
import { ChaseCamera, type ChaseView } from './chase-camera.ts';
import { FINISH_SHOT, FinishShot } from './finish-shot.ts';
import { roofUnder } from './lens-room.ts';
import type { ShotPose } from './opening-shot.ts';

const CORNERS = [-2.36, 2.3].flatMap((z) => [-1.02, 1.02].flatMap((x) => [0.05, 1.16].map((y) => [x, y, z] as const)));
const track = buildTrack(MIDNIGHT_LOOP), DT = 1 / 60, SPEED = 52, TURN = 0.18;
const pose = (x: number, y: number, z: number, fov: number): ShotPose => ({ position: new THREE.Vector3(x, y, z), target: new THREE.Vector3(0, 0.88, 3.4), fov });

function drive(view: ChaseView, aspect: number, seconds: number, turn = TURN) {
  const car = createCar(track), rig = new ChaseCamera(), camera = new THREE.PerspectiveCamera(54, aspect, 0.1, 1000);
  Object.assign(car, { x: 0, z: 0, yaw: 0, speed: SPEED, forwardSpeed: SPEED, vx: 0, vz: SPEED });
  rig.floats = true;
  rig.chooseView(view);
  rig.setMode('chase', car);
  const seen: { readonly at: THREE.Vector3; readonly way: THREE.Vector3; readonly fov: number; readonly share: number }[] = [];
  const step = (): void => {
    car.yaw += turn * DT;
    Object.assign(car, { vx: Math.sin(car.yaw) * SPEED, vz: Math.cos(car.yaw) * SPEED, yawRate: turn });
    car.x += car.vx * DT;
    car.z += car.vz * DT;
    rig.update(camera, car, car.x, car.z, car.yaw, DT);
    camera.updateMatrixWorld();
    const dx = camera.position.x - car.x, dz = camera.position.z - car.z, sin = Math.sin(car.yaw), cos = Math.cos(car.yaw);
    seen.push({ at: new THREE.Vector3(dz * sin - dx * cos, camera.position.y, dx * sin + dz * cos), way: camera.getWorldDirection(new THREE.Vector3()), fov: camera.fov, share: rig.aside });
  };
  for (let i = 0; i < 240; i++) step();
  const from = seen.length;
  rig.setMode('finish', car);
  for (let i = 0; i < seconds / DT; i++) step();
  return { seen, from, rig, car, camera, step };
}

test('from every view the camera leaves in one smooth move, clear of the car, and ends low in front of it', () => {
  for (const view of ['chase', 'far', 'hood'] as const) for (const aspect of [16 / 9, 0.46]) {
    const { seen, from } = drive(view, aspect, 6), size = aspect < 1 ? FINISH_SHOT.upright : FINISH_SHOT.wide, last = seen.at(-1);
    let pace = 0, turned = 0;
    for (let i = from - 2; i < seen.length; i++) {
      const now = seen[i], before = seen[i - 1];
      if (!now || !before) continue;
      const stride = now.at.distanceTo(before.at), turn = now.way.angleTo(before.way);
      assert.ok(stride < 0.26 && Math.abs(stride - pace) < 0.02, `${view} ${aspect} moves ${stride} after ${pace} at ${i - from}`);
      assert.ok(turn < 0.09 && Math.abs(turn - turned) < 0.016, `${view} ${aspect} turns ${turn} after ${turned} at ${i - from}`);
      assert.ok(Math.abs(now.fov - before.fov) < 0.4);
      if (view !== 'hood' || now.share > 0.2) assert.ok(Math.abs(now.at.x) > 1.4 || Math.abs(now.at.z) > 2.9, `${view} ${aspect} runs into the car at ${now.at.toArray()}`);
      pace = stride;
      turned = turn;
    }
    assert.ok(last && last.share === 1 && last.at.x > 1 && last.at.z > 3 && last.at.y < size.height + 0.6 && last.at.y > 0.5, `${last?.at.toArray()}`);
    assert.ok(Math.abs(Math.hypot(last.at.x, last.at.z) - size.radius) < 0.9);
  }
});

test('the whole car stays in the picture for as long as the camera sways, clear of the results beside or below it', () => {
  for (const [aspect, left, lowest] of [[21 / 9, -0.4, -0.65], [16 / 9, -0.4, -0.65], [1.6, -0.45, -0.65], [4 / 3, -0.5, -0.45], [3 / 4, -0.8, -0.1], [0.46, -1, 0]] as const) {
    const { camera, car, step } = drive('far', aspect, 5, 0), corner = new THREE.Vector3();
    for (let i = 0; i < 60 * 70; i++) {
      step();
      for (const [x, y, z] of CORNERS) {
        const at = corner.set(car.x + x, y, car.z + z).project(camera);
        assert.ok(at.x > left && at.x < 1 && at.y > lowest && at.y < 0.6, `${aspect}: ${at.x} ${at.y} after ${i / 60} s`);
      }
    }
  }
});

test('the view keeps swaying slowly, never fast, for as long as the results stay open', () => {
  const { seen, from } = drive('far', 16 / 9, 40, 0), late = seen.slice(from + 60 * 5);
  let widest = 0, fastest = 0;
  late.forEach((now, i) => {
    const before = late[i - 1];
    if (before) fastest = Math.max(fastest, now.at.distanceTo(before.at) / DT);
    widest = Math.max(widest, now.at.distanceTo(late[0]?.at ?? now.at));
  });
  assert.ok(widest > 1 && fastest < 0.9, `${widest} m, ${fastest} m/s`);
});

test('the start again after the finish leaves nothing of the shot behind', () => {
  const { rig, car, camera } = drive('far', 16 / 9, 2);
  rig.setMode('orbit', car);
  assert.equal(rig.aside, 0);
  rig.setMode('chase', car);
  rig.snapAfterRespawn(car);
  rig.update(camera, car, car.x, car.z, car.yaw, DT);
  assert.ok((camera.position.x - car.x) * Math.sin(car.yaw) + (camera.position.z - car.z) * Math.cos(car.yaw) < -4);
});

test('a car that crosses the line along the wall is passed overhead, never through its body', () => {
  for (const room of [1.2, 2.4, 4]) {
    const { rig, car, camera, step } = drive('far', 16 / 9, 0, 0), wall = car.x - room;
    rig.setMode('orbit', car);
    rig.setMode('chase', car);
    rig.snapAfterRespawn(car);
    rig.confine = (position) => {
      const over = wall - position.x;
      if (over > 0) position.x = wall;
      return Math.max(0, over);
    };
    for (let i = 0; i < 60; i++) step();
    rig.setMode('finish', car);
    let last = camera.position.y;
    for (let i = 0; i < 60 * 8; i++) {
      step();
      const across = Math.abs(camera.position.x - car.x), along = Math.abs(camera.position.z - car.z);
      assert.ok(across > 1.5 || along > 2.9 || camera.position.y > 2, `${room}: ${across} ${along} ${camera.position.y}`);
      assert.ok(Math.abs(camera.position.y - last) < 0.09, `${room}: ${camera.position.y} after ${last}`);
      last = camera.position.y;
    }
  }
});

test('the way over a car and over a truck is high enough and smooth', () => {
  for (const [height, halfLength, most] of [[1.5, 2.3, 0.08], [3.4, 4.2, 0.17]] as const) {
    const shot = new FinishShot(), out = pose(0, 0, 0, 0);
    shot.play(0);
    let last = 0, quickest = 0;
    for (let i = 0; i < 60 * 12; i++) {
      shot.step(pose(0, 2.5, -7, 56), 0, 0, 0, 16 / 9, DT, out);
      const along = (i - 360) * DT, gap = 60 - along * 22, roof = { distance: gap, lateral: -4.4, speed: 18, halfWidth: 0.95, halfLength, height };
      const lift = shot.liftOver(1, roofUnder({ distance: 0, lateral: -4, speed: 40 }, [roof], 2600), DT);
      if (Math.abs(gap) < halfLength) assert.ok(1 + lift > height + FINISH_SHOT.clear, `${1 + lift} over ${height}`);
      quickest = Math.max(quickest, Math.abs(lift - last));
      last = lift;
    }
    assert.ok(quickest > 0.01 && quickest < most, `${quickest} a frame over ${height}`);
    assert.ok(last < 0.01, `${last}`);
  }
});

test('the camera rises over ground that climbs towards it and comes down again without a jump', () => {
  const shot = new FinishShot(), out = pose(0, 0, 0, 0);
  shot.play(0);
  let height = 1, before = 1;
  for (let i = 0; i < 60 * 12; i++) {
    shot.step(pose(0, 2.5, -7, 56), 0, 0, 0, 16 / 9, DT, out);
    const ground = i > 300 && i < 420 ? Math.min(1.6, (i - 300) / 40) : 0;
    height = 1 + shot.liftOver(1, ground, DT);
    if (i > 300 && i < 420) assert.ok(height > ground + FINISH_SHOT.clear - 1e-6);
    assert.ok(Math.abs(height - before) < 0.09, `${height} after ${before} at ${i}`);
    before = height;
  }
  assert.ok(height < 1.001);
});
