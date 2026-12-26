import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack } from '../sim/car.ts';
import { MIRAGE_COAST } from '../sim/mirage/course.ts';
import { createCourseDrive } from '../sim/mirage/course-drive.ts';
import { createJumpMeter, fillsBoost } from '../sim/mirage/jump-meter.ts';
import { SKY, type WayName } from '../sim/mirage/sky-way.ts';
import { buildTrack } from '../sim/track.ts';
import { createLapDriver } from '../src/lap-driver.ts';

const STEP = 1 / 120, START = { station: 1110, speed: 38, boost: 0.6 }, STRAIGHT = { sky: SKY.parts + 8, bridge: 1330, steer: 0.6 }, EVEN = 1, track = buildTrack(MIRAGE_COAST);

async function raceTo(finish: number, wish: WayName, pace: number, nitro: boolean): Promise<number> {
  const course = await createCourseDrive(track, true), car = createCar(track), drive = createLapDriver(() => course.circuit, pace, () => IDLE_INPUT, () => [], false, wish, course.ways?.sky.track), meter = createJumpMeter();
  moveAlongTrack(car, track, START.station);
  course.enter(car, 'bridge');
  Object.assign(car, { vx: Math.sin(car.yaw) * START.speed, vz: Math.cos(car.yaw) * START.speed, boost: START.boost });
  course.reset(car);
  let seconds = 0, taken: WayName = 'bridge';
  for (let time = 0; time < 60 && course.stationOf(car) < finish; time += STEP) {
    const input = drive(car, STEP), straight = course.stationOf(car) > STRAIGHT[course.way.name] && Math.abs(car.steer) < STRAIGHT.steer;
    course.step(car, { ...input, boost: nitro && straight && input.brake === 0 }, track, STEP, 0);
    if (fillsBoost(meter(course.ride.flight !== null, course.ride.rescued, car.distance))) car.boost = 1;
    if (course.stationOf(car) > SKY.parts) seconds += STEP;
    if (course.way.name === 'sky') taken = 'sky';
  }
  course.dispose();
  assert.equal(taken, wish);
  return seconds;
}

test('neither way is a shortcut: the same driver reaches the line at about the same time over the bridge and through the air', async () => {
  for (const [pace, nitro] of [[1, false], [1.2, false], [1.2, true]] as const) {
    const finish = track.length - 10, bridge = await raceTo(finish, 'bridge', pace, nitro), sky = await raceTo(finish, 'sky', pace, nitro);
    assert.ok(Math.abs(bridge - sky) < EVEN, `pace ${pace}${nitro ? ' with nitro' : ''}: ${bridge.toFixed(2)} s over the bridge, ${sky.toFixed(2)} s through the air`);
  }
});
