import assert from 'node:assert/strict';
import test from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack, type CarInput } from '../car.ts';
import { createKeyboardDriver } from '../circuit-driver.ts';
import { wrapAngle } from '../math.ts';
import { buildTrack, type Track } from '../track.ts';
import { MIRAGE_COAST } from './course.ts';
import { createCourseDrive } from './course-drive.ts';
import { SKY } from './sky-way.ts';

const STEP = 1 / 120, track = buildTrack(MIRAGE_COAST);
let sum = 0;
const steadyRandom = (): number => (sum = (sum * 16807 + 11) % 2147483647) / 2147483647;

export async function run(from: number, speed: number, side: number, until: number, drive: (track: Track) => (car: ReturnType<typeof createCar>, dt: number) => CarInput) {
  const course = await createCourseDrive(track, true), car = createCar(track), rows: { time: number; way: string; along: number; station: number; lateral: number; y: number; speed: number; kind: string; distance: number; pitch: number; roll: number; x: number; z: number; yaw: number }[] = [];
  moveAlongTrack(car, track, from);
  course.enter(car, 'bridge');
  car.x += side * Math.cos(car.yaw);
  car.z -= side * Math.sin(car.yaw);
  car.vx = Math.sin(car.yaw) * speed;
  car.vz = Math.cos(car.yaw) * speed;
  course.reset(car);
  const drivers = new Map<Track, ReturnType<typeof drive>>();
  for (let time = 0; time < 60 && course.stationOf(car) < until; time += STEP) {
    const pilot = drivers.get(course.circuit) ?? drive(course.circuit);
    drivers.set(course.circuit, pilot);
    course.step(car, pilot(car, STEP), track, STEP, 0);
    rows.push({ time, way: course.way.name, along: car.progress, station: course.stationOf(car), lateral: car.lateral, y: course.ride.bodyY, speed: car.speed, kind: course.ride.craft?.kind ?? 'car', distance: car.distance, pitch: course.ride.craft?.pitch ?? 0, roll: course.ride.craft?.roll ?? 0, x: car.x, z: car.z, yaw: car.yaw });
  }
  course.dispose();
  return rows;
}

const pilot = (circuit: Track) => createKeyboardDriver(circuit, { reactionSeconds: 0.1, pace: 1, drifts: false, tapSeconds: 0.1, tapPastMetres: 0, random: steadyRandom });

test('a car that keeps left at the fork flies, sails and is back on its wheels on the main road', async () => {
  const rows = await run(1150, 52, 3, 2300, pilot), kinds = rows.map(({ kind }) => kind).filter((kind, i, all) => kind !== all[i - 1]);
  assert.deepEqual(kinds, ['car', 'plane', 'boat', 'car']);
  assert.deepEqual(rows.map(({ way }) => way).filter((way, i, all) => way !== all[i - 1]), ['bridge', 'sky', 'bridge']);
  assert.equal(rows.at(-1)?.way, 'bridge');
  for (const [i, row] of rows.entries()) {
    const last = rows[i - 1];
    if (!last) continue;
    assert.ok(row.distance >= last.distance - 0.01 && row.distance - last.distance < 1.4, `${row.along}: ${row.distance - last.distance}`);
    assert.ok(Math.hypot(row.x - last.x, row.z - last.z) < 1.2 && Math.abs(row.y - last.y) < 0.5, `${row.along}`);
  }
  const height = Math.max(...rows.filter(({ kind }) => kind === 'plane').map(({ y }) => y));
  assert.ok(height > 20 && height < 34, String(height));
});

test('coming down on the water in a slide turns the nose without a jerk', async () => {
  for (const steer of [-0.7, 0.7]) {
    const course = await createCourseDrive(track, true), car = createCar(track);
    moveAlongTrack(car, track, course.ways?.sky.toMain(SKY.splashes - 90) ?? 0);
    course.enter(car, 'sky');
    Object.assign(car, { vx: Math.sin(car.yaw) * 70, vz: Math.cos(car.yaw) * 70, speed: 70, forwardSpeed: 70 });
    course.reset(car);
    let kind = 'plane', sharpest = 0;
    for (let time = 0; time < 3; time += STEP) {
      const before = car.yaw;
      course.step(car, { ...IDLE_INPUT, throttle: 1, steer }, track, STEP, 0);
      if (time > 0.2) sharpest = Math.max(sharpest, Math.abs(wrapAngle(car.yaw - before)) / STEP);
      kind = course.ride.craft?.kind ?? 'car';
    }
    course.dispose();
    assert.equal(kind, 'boat');
    assert.ok(sharpest < 1.4, `${steer}: ${sharpest} rad/s`);
  }
});

test('a car that keeps right at the fork stays on the bridge', async () => {
  const rows = await run(1240, 52, -8, 1500, () => () => ({ ...IDLE_INPUT, throttle: 1 }));
  assert.ok(rows.every(({ way, kind }) => way === 'bridge' && kind === 'car'));
  assert.ok(SKY.nose > SKY.parts);
});
