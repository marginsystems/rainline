import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCar, IDLE_INPUT, moveAlongTrack } from '../../sim/car.ts';
import { createCircuitDrive } from '../../sim/coastline/race.ts';
import { wrapAngle } from '../../sim/math.ts';
import { MIRAGE_COAST, STATION } from '../../sim/mirage/course.ts';
import { buildTrack, sampleAt } from '../../sim/track.ts';
import { cruiseInput } from '../capture-mode.ts';
import { createRidePose } from '../ride-pose.ts';
import { CABIN } from './cabin-view.ts';
import { ChaseCamera, type ChaseView } from './chase-camera.ts';
import { createRoadMoments, MOMENTS, slowTime } from './road-moments.ts';

const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120;

interface Shot {
  readonly station: number;
  readonly grounded: boolean;
  readonly above: number;
  readonly pitch: number;
  readonly roll: number;
  readonly fov: number;
  readonly back: number;
}

async function film(from: number, kmh: number, metres: number, view: ChaseView, frame = 1 / 60): Promise<Shot[]> {
  const drive = await createCircuitDrive(track), car = createCar(track), pose = createRidePose(), root = new THREE.Object3D(), rig = new ChaseCamera(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), shots: Shot[] = [], ahead = new THREE.Vector3();
  moveAlongTrack(car, track, from);
  const speed = kmh / 3.6;
  car.vx = Math.sin(car.yaw) * speed;
  car.vz = Math.cos(car.yaw) * speed;
  car.speed = car.forwardSpeed = speed;
  drive.reset(car);
  pose.reset(drive.ride);
  rig.floats = true;
  rig.ride = drive.ride;
  rig.cabin = root;
  rig.film(`?view=${view}`);
  rig.setMode('chase', car);
  const start = car.distance;
  let owed = 0;
  try {
    while (car.distance - start < metres) {
      const dt = frame * rig.pace;
      for (owed += dt; owed >= STEP; owed -= STEP) {
        const at = sampleAt(track, car.trackIndex);
        pose.settle(drive.ride);
        drive.step(car, car.speed > 5 ? cruiseInput(car.lateral, wrapAngle(car.yaw - Math.atan2(at.tx, at.tz))) : IDLE_INPUT, track, STEP, 0);
      }
      root.position.set(car.x, 0, car.z);
      root.rotation.set(0, car.yaw, 0, 'YXZ');
      pose.pose(root, track, car.trackIndex, drive.ride, car.speed, 1, dt);
      root.updateMatrixWorld(true);
      rig.update(camera, car, car.x, car.z, car.yaw, dt, root.position.y, pose.grade);
      camera.getWorldDirection(ahead);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      shots.push({ station: car.progress, grounded: drive.ride.grounded, above: camera.position.y - root.position.y, pitch: Math.asin(ahead.y), roll: Math.asin(right.y), fov: camera.fov, back: Math.hypot(camera.position.x - car.x, camera.position.z - car.z) });
    }
  } finally {
    drive.dispose();
  }
  return shots.slice(Math.round(0.4 / frame));
}

const degrees = (radians: number): number => radians * 180 / Math.PI;
const worst = (shots: readonly Shot[], read: (shot: Shot) => number): number => shots.slice(1).reduce((most, shot, i) => Math.max(most, Math.abs(read(shot) - read(shots[i] ?? shot))), 0);

test('the bridge jump drops the camera, opens it up, and lands with a dip, with no frame that jumps', async () => {
  const shots = await film(1340, 212, 260, 'chase'), before = shots.filter(({ station }) => station < STATION.rampFrom).at(-1), flight = shots.filter(({ grounded }) => !grounded), down = flight.at(-1)?.station ?? Infinity, landing = shots.filter(({ station }) => station > down);
  assert.ok(before && flight.length > 70 && landing.length > 60);
  assert.ok(Math.min(...flight.map(({ above }) => above)) < before.above - 1.4);
  assert.ok(Math.max(...flight.map(({ fov }) => fov)) > before.fov + 4 && Math.max(...flight.map(({ back }) => back)) > before.back + 0.7);
  assert.ok(Math.min(...flight.map(({ pitch }) => pitch)) > before.pitch - 0.01, 'the nose of the camera tips down in the air');
  assert.ok(Math.min(...landing.map(({ above }) => above)) < before.above - 0.12);
  const last = landing.at(-1);
  assert.ok(last && Math.abs(last.above - before.above) < 0.06 && Math.abs(last.fov - before.fov) < 0.8);
  assert.ok(degrees(worst(shots, ({ pitch }) => pitch)) < 0.6, String(degrees(worst(shots, ({ pitch }) => pitch))));
  assert.ok(worst(shots, ({ above }) => above) < 0.12 && worst(shots, ({ fov }) => fov) < 0.6 && worst(shots, ({ back }) => back) < 0.12);
});

test('the jump stays smooth on a slow machine', async () => {
  for (const frame of [1 / 30, 0.1]) {
    const shots = await film(1340, 212, 330, 'chase', frame), per = frame * 60, last = shots.at(-1);
    assert.ok(degrees(worst(shots, ({ pitch }) => pitch)) < 0.6 * per && worst(shots, ({ above }) => above) < 0.12 * per && worst(shots, ({ fov }) => fov) < 0.6 * per, `${frame} ${degrees(worst(shots, ({ pitch }) => pitch))}`);
    assert.ok(last && last.above > 1.7 && last.above < 2.2);
  }
});

test('the crests lift lighter than the bridge and never tip the camera over the nose', async () => {
  for (const crest of STATION.crests) {
    const shots = await film(crest - 34, 172, 110, 'chase'), before = shots.filter(({ station }) => station < crest).at(-1);
    assert.ok(before);
    assert.ok(Math.min(...shots.map(({ pitch }) => pitch)) > before.pitch - 0.03, `crest ${crest}`);
    assert.ok(degrees(worst(shots, ({ pitch }) => pitch)) < 0.45);
    assert.ok(Math.max(...shots.map(({ fov }) => fov)) < before.fov + 6);
  }
});

test('the cabin keeps a steadier horizon than the car over the jump', async () => {
  const shots = await film(1340, 212, 260, 'cockpit'), gaze = Math.atan(CABIN.lookDrop / CABIN.lookAhead), pitches = shots.map(({ pitch }) => degrees(pitch + gaze));
  assert.ok(Math.max(...pitches) < 5.3 && Math.min(...pitches) > -2.1, `${Math.max(...pitches)} ${Math.min(...pitches)}`);
  assert.ok(degrees(worst(shots, ({ pitch }) => pitch)) < 0.35);
});

test('a flat straight below the buffet is framed exactly as without the moments', () => {
  const car = createCar(track), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), places = [false, true].map((floats) => {
    const rig = new ChaseCamera();
    rig.floats = floats;
    rig.ride = floats ? { grounded: true } : null;
    car.speed = car.forwardSpeed = 30;
    car.vx = Math.sin(car.yaw) * 30;
    car.vz = Math.cos(car.yaw) * 30;
    rig.setMode('chase', car);
    for (let i = 0; i < 200; i++) rig.update(camera, car, car.x, car.z, car.yaw, 1 / 60);
    return [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.fov];
  });
  assert.deepEqual(places[0], places[1]);
});

test('a camera named in the address is the first view, the cabin already seated, and V still changes it', () => {
  const car = createCar(track), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), root = new THREE.Object3D();
  for (const view of ['chase', 'far', 'hood', 'cockpit'] as const) {
    const rig = new ChaseCamera();
    rig.cabin = root;
    rig.startView('far');
    rig.film(`?capture=cruise&view=${view}`);
    rig.startView('far');
    rig.setMode('chase', car);
    rig.update(camera, car, 0, 0, 0, 1 / 60);
    assert.equal(rig.currentView, view);
    assert.equal(rig.boarding, view === 'cockpit');
    if (view === 'cockpit') assert.ok(camera.position.length() < 1.6, String(camera.position.length()));
    assert.notEqual(rig.cycleView(), view);
    rig.film(`?view=${view}`);
    assert.notEqual(rig.currentView, view);
  }
  const late = new ChaseCamera();
  late.film('?view=cockpit');
  late.setMode('chase', car);
  for (let i = 0; i < 90; i++) late.update(camera, car, 0, 0, 0, 1 / 60);
  assert.equal(late.boarding, false);
  late.cabin = root;
  late.update(camera, car, 0, 0, 0, 1 / 60);
  assert.ok(late.boarding && camera.position.length() < 1.6);
  const plain = new ChaseCamera();
  plain.film('?view=drone');
  assert.equal(plain.currentView, 'far');
});

test('a start from the lobby plays the opening from outside, and a restart in the cabin stays in the seat', () => {
  const car = createCar(track), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), rig = new ChaseCamera(), pads = { getGamepads: () => [] };
  const page = Object.assign(new EventTarget(), { navigator: pads, matchMedia: () => ({ matches: false }) }) as unknown as Window;
  const frames = (count: number): void => { for (let i = 0; i < count; i++) rig.update(camera, car, 0, 0, 0, 1 / 60); };
  rig.floats = true;
  rig.cabin = new THREE.Object3D();
  rig.film('?view=cockpit');
  frames(30);
  rig.setMode('chase', car);
  rig.open(page);
  frames(40);
  assert.equal(rig.boarding, false);
  assert.ok(camera.position.length() > 5);
  frames(300);
  assert.ok(rig.boarding && camera.position.length() < 1.6);
  rig.setMode('orbit', car);
  rig.setMode('chase', car);
  rig.open(page);
  rig.snapAfterRespawn(car);
  frames(1);
  assert.ok(rig.boarding && camera.position.length() < 1.6, String(camera.position.length()));
});

test('time slows only over the gap of the big jump and comes back before the landing', () => {
  assert.equal(slowTime(STATION.rampTo - 2, 58, 1), 1);
  assert.equal(slowTime(1500, 58, 1), 1);
  assert.equal(slowTime(90, 58, 1), 1);
  assert.equal(slowTime(1440, 58, 0), 1);
  assert.equal(slowTime(1440, 20, 1), 1);
  assert.ok(Math.abs(slowTime(1440, 58, 1) - (1 - MOMENTS.slow.most)) < 1e-9);
});

test('the camera leans into a bend and only a little', () => {
  for (const side of [-1, 1]) {
    const moments = createRoadMoments(), car = createCar(track);
    car.speed = 45;
    car.latAccel = 14 * side;
    for (let i = 0; i < 240; i++) moments.step(car, { grounded: true }, 0, 0, i / 60, 1 / 60);
    assert.ok(moments.lean * side > 0.01 && moments.lean * side <= MOMENTS.maxLean);
  }
});
