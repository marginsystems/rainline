import assert from 'node:assert/strict';
import test from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack } from '../car.ts';
import { railOffset } from '../relief.ts';
import { buildTrack, frameAlong, locate } from '../track.ts';
import { surfaceHeight } from '../track-surface.ts';
import { MIRAGE_COAST } from './course.ts';
import { createCourseDrive } from './course-drive.ts';
import { createWays, GORE, SKY } from './sky-way.ts';

const STEP = 1 / 120, BODY = { halfWidth: 0.98, halfLength: 2.25 }, main = buildTrack(MIRAGE_COAST), ways = createWays(main), { sky, bridge } = ways;
const frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };

const floorAt = (along: number, lateral: number): number => sky.track.relief?.height(along, lateral, surfaceHeight(sky.track, lateral)) ?? Number.NaN;

test('where the sea ramp joins the coast road the driven floor is the road that is drawn, without a step', () => {
  for (const lateral of [-8, -4, 0, 4, 8]) {
    for (let along: number = SKY.closes; along < SKY.merges + 40; along += 4) {
      frameAlong(sky.track, along, frame);
      const spot = locate(main, frame.x + frame.nx * lateral, frame.z + frame.nz * lateral, Math.round(sky.toMain(along) / main.spacing));
      if (Math.abs(spot.lateral) > 11) continue;
      const road = bridge.track.relief?.height(spot.progress, spot.lateral, surfaceHeight(main, spot.lateral)) ?? Number.NaN;
      assert.ok(Math.abs(floorAt(along, lateral) - road) < 0.09, `${along} ${lateral}: ${floorAt(along, lateral)} instead of ${road}`);
    }
    for (let along: number = SKY.slipFrom; along < SKY.merges; along += 0.25) assert.ok(Math.abs(floorAt(along + 0.25, lateral) - floorAt(along, lateral)) < 0.06, `${along} ${lateral}`);
  }
});

test('the rail beside the bridge runs on from the wall between the ways into the old barrier', () => {
  const { relief } = bridge.track;
  assert.ok(relief);
  const nose = sky.toMain(SKY.nose);
  for (let station = nose - 6; station < GORE.meets + 6; station += 0.5) assert.ok(Math.abs(railOffset(bridge.track, relief, station + 0.5, 1) - railOffset(bridge.track, relief, station, 1)) < 0.3, String(station));
});

test('no car gets into the wall between the two ways, however it is steered', async () => {
  const face = Array.from({ length: 53 }, (_, i) => {
    const { station, at, half } = ways.gore(SKY.parts + GORE.softMetres + i * 0.5);
    frameAlong(main, station, frame);
    return { x: frame.x + frame.nx * at, z: frame.z + frame.nz * at, half };
  });
  for (const steer of [-1, -0.4, 0, 0.4]) for (const lane of [-4, -2, 1, 4]) {
    const course = await createCourseDrive(main, true), car = createCar(main);
    moveAlongTrack(car, main, 1236);
    course.enter(car, 'bridge');
    car.x += lane * Math.cos(car.yaw);
    car.z -= lane * Math.sin(car.yaw);
    car.vx = Math.sin(car.yaw) * 54;
    car.vz = Math.cos(car.yaw) * 54;
    course.reset(car);
    let deepest = Number.NEGATIVE_INFINITY;
    for (let time = 0; time < 5 && course.stationOf(car) < 1340; time += STEP) {
      course.step(car, { ...IDLE_INPUT, throttle: 1, steer }, main, STEP, 0);
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      if (course.stationOf(car) > SKY.parts) for (const side of [BODY.halfWidth, -BODY.halfWidth]) for (let long = -BODY.halfLength; long <= BODY.halfLength; long += 0.5) {
        const x = car.x + fx * long + fz * side, z = car.z + fz * long - fx * side;
        for (const spot of face) deepest = Math.max(deepest, spot.half - Math.hypot(x - spot.x, z - spot.z));
      }
    }
    course.dispose();
    assert.ok(deepest < 0.02, `steering ${steer} from ${lane}: ${deepest} m`);
  }
});
