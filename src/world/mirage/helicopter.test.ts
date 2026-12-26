import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { bareModel } from '../../../test/bare-model.ts';
import { mod } from '../../../sim/math.ts';
import { MIRAGE_COAST, roadLift } from '../../../sim/mirage/course.ts';
import { planRaceLine } from '../../../sim/mirage/race-line.ts';
import { worldAt } from '../../../sim/mirage/world.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import type { Mover } from '../../render/camera-shutter.ts';
import { createMirageUniforms } from './finish.ts';
import { createHelicopter, gimbalTo, HELICOPTER, jumps } from './helicopter.ts';
import { HELICOPTER_MODEL } from './helicopter-model.ts';
import type { Landmark, LandmarkSite } from './landmarks.ts';

const FRAME = 1 / 30, EYE = { behind: 4.55, up: 1.72 }, SETTLED = 60;
const track = buildTrack(MIRAGE_COAST), line = planRaceLine(track), model = await bareModel(`public/${HELICOPTER_MODEL.url}`);

interface Scene {
  readonly helicopter: Landmark;
  readonly hull: THREE.Object3D;
  readonly movers: Mover[];
  readonly car: THREE.Vector3;
  drive(station: number, speed: number, dt?: number): void;
}

function scene(): Scene {
  const movers: Mover[] = [], stage = { renderer: { getDrawingBufferSize: (size: THREE.Vector2) => size.set(1920, 1080) }, accompany: (mover: Mover) => { movers.push(mover); } };
  const helicopter = createHelicopter(model, { track, shared: createMirageUniforms(), stage } as unknown as LandmarkSite), [hull] = helicopter.group.children, eye = new THREE.Vector3(), car = new THREE.Vector3();
  assert.ok(hull);
  return {
    helicopter, hull, movers, car,
    drive(station, speed, dt = FRAME) {
      const { x, z, tx, tz } = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), { night, dusk, shelter } = worldAt(station), y = roadLift(station);
      car.set(x, y, z);
      eye.set(x - tx * EYE.behind, y + EYE.up, z - tz * EYE.behind);
      helicopter.update({ dt, lap: 0, station, speed, night, dusk, shelter, yaw: 0, eye, car });
    },
  };
}

const wayOf = (part: THREE.Object3D): THREE.Vector3 => new THREE.Vector3(0, 0, 1).transformDirection(part.matrixWorld);
const toward = (part: THREE.Object3D, spot: THREE.Vector3): THREE.Vector3 => spot.clone().sub(new THREE.Vector3().setFromMatrixPosition(part.matrixWorld)).normalize();
const partOf = (hull: THREE.Object3D, name: string): THREE.Object3D => {
  const part = hull.getObjectByName(name);
  assert.ok(part, name);
  return part;
};

test('round the whole lap its camera follows the car, its lamp holds the light on the road and its sound goes with it', () => {
  const { helicopter, hull, movers, car, drive } = scene(), camera = partOf(hull, 'Camera'), lamp = partOf(hull, 'Lamp'), [from, to] = HELICOPTER.unseen, { voice } = HELICOPTER, [heard] = helicopter.voices ?? [];
  const beam = helicopter.overlays?.find((overlay) => overlay instanceof THREE.Mesh && overlay.material instanceof THREE.ShaderMaterial);
  assert.ok(heard && beam instanceof THREE.Mesh && beam.material instanceof THREE.ShaderMaterial);
  const aim: unknown = beam.material.uniforms['uAim']?.value;
  assert.ok(aim instanceof THREE.Vector3);
  let along = 0, seen = 0, lit = 0;
  for (let i = 0; along < track.length * 1.1; i++) {
    const station = mod(along, track.length), pace = line.speedAt(station) * 1.1, where = `at ${station.toFixed(0)}`;
    drive(station, pace);
    along += pace * FRAME;
    assert.ok(hull.position.toArray().every(Number.isFinite), where);
    assert.ok(heard.place === hull.position && heard.loud >= voice.loud - 1e-9 && heard.loud <= voice.loud * (1 + voice.slap) && heard.rate >= voice.rate - 1e-9, where);
    assert.equal(helicopter.group.visible, station < from || station > to, where);
    if (!helicopter.group.visible) continue;
    seen++;
    if (i > SETTLED && (station < from - 60 || station > to + 60)) assert.ok(wayOf(camera).angleTo(toward(camera, car)) < 0.25, `${where}: the camera looks ${wayOf(camera).angleTo(toward(camera, car)).toFixed(2)} past the car`);
    if (!beam.visible || worldAt(station).night < 0.9) continue;
    lit++;
    assert.ok(wayOf(lamp).angleTo(toward(lamp, aim)) < 0.12, `${where}: the lamp points ${wayOf(lamp).angleTo(toward(lamp, aim)).toFixed(2)} past its light`);
  }
  assert.ok(seen > 900 && lit > 300 && movers.length === seen, `${seen} seen, ${lit} lit, ${movers.length} followed`);
});

test('everything that glows or is see-through hangs on the helicopter', () => {
  const { helicopter } = scene();
  for (const overlay of helicopter.overlays ?? []) {
    let root = overlay;
    while (root.parent) root = root.parent;
    assert.equal(root, helicopter.group);
  }
});

test('a car that is put back on the road finds the helicopter there, and a paused game does not move it', () => {
  const { helicopter, hull, car, drive } = scene();
  for (let i = 0; i < 90; i++) drive(1000 + i * 2, 60);
  drive(2000, 0);
  const away = hull.position.clone();
  assert.ok(away.distanceTo(car) < 110);
  drive(2000, 0, 0);
  assert.ok(away.distanceTo(hull.position) < 0.01 && helicopter.group.visible);
});

test('a step of a fast car is no jump, a reset is', () => {
  assert.ok(!jumps(90 / 60, 1 / 60) && !jumps(-1, 1 / 60) && !jumps(90 / 24, 1 / 24));
  assert.ok(jumps(-40, 1 / 60) && jumps(300, 1 / 24));
});

test('a gimbal turns its glass to the point and stops at its ends', () => {
  const [yaw, pitch] = gimbalTo(1, -1, 1, [-0.3, 1.5]);
  assert.ok(Math.abs(yaw - Math.PI / 4) < 1e-9 && Math.abs(pitch - Math.atan(Math.SQRT1_2)) < 1e-9);
  assert.equal(gimbalTo(0, 5, 1, [-0.3, 1.5])[1], -0.3);
});
